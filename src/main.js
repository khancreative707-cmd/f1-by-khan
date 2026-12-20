import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import {
  makeMaskMat,
  makeFluidAdvectMat,
  makeFluidDivMat,
  makeFluidJacobiMat,
  makeFluidGradMat,
  makeFxMat
} from './shaders.js';
import { MOODS, createEnvManager, createWireRig, createShadowRig, placeCar } from './rig.js';

(async function () {
  document.documentElement.classList.add('js');
  const ioReveal = ('IntersectionObserver' in window) ? new IntersectionObserver((es) => {
    es.forEach((e) => { if (e.isIntersecting) { e.target.classList.remove('pre'); ioReveal.unobserve(e.target); } });
  }, { threshold: 0.12 }) : null;
  document.querySelectorAll('.reveal').forEach((el) => { if (ioReveal) ioReveal.observe(el); else el.classList.remove('pre'); });

  const stage = document.getElementById('stage');
  const canvas = document.getElementById('gl');
  const fallbackEl = document.getElementById('fallback');
  const params = new URLSearchParams(location.search);
  let fixedT = params.has('t') ? parseFloat(params.get('t')) : null;
  const debugMode = params.has('debug');
  let reduce = false;
  try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  if (reduce && fixedT === null) fixedT = 3.3;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas, antialias: false, alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: params.has('shot')
    });
  } catch (e) { fallbackEl.style.display = 'grid'; return; }
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setClearColor(0xffffff, 1);

  /* ---------- helpers ---------- */
  const PI = Math.PI;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const easeIO4 = (x) => (x < 0.5 ? 8 * x * x * x * x : 1 - Math.pow(-2 * x + 2, 4) / 2);
  const hash1 = (n) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
  const nowSec = () => performance.now() / 1000;

  /* ---------- hardware capability tier ---------- */
  let gpuName = '';
  try {
    const glCtx = renderer.getContext();
    const dbg = glCtx && glCtx.getExtension('WEBGL_debug_renderer_info');
    if (dbg) gpuName = String(glCtx.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
  } catch (e) {}
  const isSoftware = /swiftshader|llvmpipe|software/i.test(gpuName);
  const isLowEnd = isSoftware || (navigator.deviceMemory && navigator.deviceMemory <= 4) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);

  /* ---------- CAR CONFIG (URL-overridable) ---------- */
  const CFG = {
    file: params.get('file') || './assets/car-hd.glb',
    length: parseFloat(params.get('len') || '4.1'),
    nose: params.get('nose') || '+z',
    hookX: parseFloat(params.get('hook') || '.065'),
    alignNose: params.get('align') !== '0',
    pivotZ: parseFloat(params.get('pz') || '0'),
    env: parseFloat(params.get('env') || '1.15'),
    camDist: parseFloat(params.get('cam') || '12.6'),
    camY: parseFloat(params.get('camy') || '-.02')
  };
  const L = CFG.length;
  const WIRE_LEN = 7.4;
  const CAM_MIN = 3.2, CAM_MAX = 14.5;
  const IDLE_DELAY = 7.5;

  /* ---------- scene graph ---------- */
  const scene = new THREE.Scene();
  const pivot = new THREE.Group(); pivot.position.y = L / 2;
  const car = new THREE.Group(); car.position.y = -L / 2;
  const rig = new THREE.Group();
  car.add(rig); pivot.add(car); scene.add(pivot);
  const samples = [];

  const envMgr = createEnvManager(renderer);
  const key = new THREE.DirectionalLight(0xfcfdff, 1.45); key.position.set(-4, 7, 10); scene.add(key);
  const fill = new THREE.DirectionalLight(0xeef3f9, 0.52); fill.position.set(6, -2, 6); scene.add(fill);

  const wireCtrl = createWireRig(scene, car, L, CFG.hookX, WIRE_LEN);
  const shadowRig = createShadowRig(renderer, scene, L);

  const defaultCamDist = () => CFG.camDist * ((stage.clientWidth / Math.max(1, stage.clientHeight)) < 0.62 ? 1.18 : 1.0);
  const defaultCamY = () => CFG.camY + ((stage.clientWidth / Math.max(1, stage.clientHeight)) < 0.62 ? -0.22 : 0.0);
  const camera = new THREE.PerspectiveCamera(24, 1.6, 0.05, 100);
  camera.layers.enable(1);
  let targetCamD = clamp(params.has('cam') ? CFG.camDist : defaultCamDist(), CAM_MIN, CAM_MAX), camD = targetCamD;
  let targetCamY = clamp(parseFloat(params.get('pan') || String(defaultCamY())), -1.85, 1.85), camYNow = targetCamY;
  camera.position.set(0, camYNow, camD); camera.lookAt(0, camYNow, 0);

  /* ---------- render targets, obstacle-aware fluid sim, loupe & composite ---------- */
  const hasFloatRT = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  let rtColor = null, rtMask = null, rtLoupe = null;
  let rtFluidA = null, rtFluidB = null, rtDiv = null, rtPA = null, rtPB = null;
  let W = 2, H = 2, K = 1, baseDpr = Math.min(window.devicePixelRatio || 1, isLowEnd ? 1.5 : 2.0), scale = 1;
  const FLUID_BASE_H = isLowEnd ? 128 : 180;
  let FLUID_W = FLUID_BASE_H, FLUID_H = FLUID_BASE_H;
  const JACOBI_ITERS = hasFloatRT ? (isLowEnd ? 2 : 4) : 0;

  function makeRT(w, h, samplesCount) {
    return new THREE.WebGLRenderTarget(w, h, {
      type: hasFloatRT ? THREE.HalfFloatType : THREE.UnsignedByteType,
      format: THREE.RGBAFormat, samples: samplesCount || 0, depthBuffer: true
    });
  }
  function makeFluidRT(w, h) {
    return new THREE.WebGLRenderTarget(w, h, {
      type: hasFloatRT ? THREE.HalfFloatType : THREE.UnsignedByteType,
      format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      depthBuffer: false, stencilBuffer: false,
      wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping
    });
  }
  function allocFluidRTs(fw, fh) {
    [rtFluidA, rtFluidB, rtDiv, rtPA, rtPB].forEach((rt) => { if (rt) rt.dispose(); });
    rtFluidA = makeFluidRT(fw, fh);
    rtFluidB = makeFluidRT(fw, fh);
    if (hasFloatRT) {
      rtDiv = makeFluidRT(fw, fh);
      rtPA = makeFluidRT(fw, fh);
      rtPB = makeFluidRT(fw, fh);
    }
  }
  allocFluidRTs(FLUID_W, FLUID_H);
  let fluidClear = true;

  const maskMat = makeMaskMat(L);
  const loupeMat = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
  const fluidAdvectMat = makeFluidAdvectMat(hasFloatRT, FLUID_W, FLUID_H);
  const fluidDivMat = makeFluidDivMat(FLUID_W, FLUID_H);
  const fluidJacobiMat = makeFluidJacobiMat(FLUID_W, FLUID_H);
  const fluidGradMat = makeFluidGradMat(FLUID_W, FLUID_H);
  const fx = makeFxMat(hasFloatRT, FLUID_W, FLUID_H);

  const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const fsGeo = new THREE.PlaneGeometry(2, 2);
  const quadScene = new THREE.Scene(); quadScene.add(new THREE.Mesh(fsGeo, fx));
  const fluidScene = new THREE.Scene();
  const fluidMesh = new THREE.Mesh(fsGeo, fluidAdvectMat); fluidScene.add(fluidMesh);

  /* ---------- loader & lazy decoders ---------- */
  const loaderEl = document.getElementById('loader');
  const loadTxt = document.getElementById('loadTxt');
  const loadSub = document.getElementById('loadSub');
  const loadStage = document.getElementById('loadStage');
  function syncTrackWidth() { if (loadStage) loaderEl.style.setProperty('--track-w', loadStage.clientWidth + 'px'); }
  syncTrackWidth();
  window.addEventListener('resize', syncTrackWidth);

  function setLoad(p, mbText) {
    p = clamp(p, 0, 1); syncTrackWidth();
    loadTxt.textContent = 'Loading ' + String(Math.round(p * 100)).padStart(2, '0') + '%';
    if (mbText && loadSub) loadSub.textContent = mbText;
    loaderEl.style.setProperty('--p', p);
  }

  async function loadCar() {
    const base = 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/';
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    // Lazy-load heavy Draco / KTX2 decoders only when requested by file name
    if (/ktx2/i.test(CFG.file)) {
      const { KTX2Loader } = await import('three/addons/loaders/KTX2Loader.js');
      const ktx2 = new KTX2Loader(); ktx2.setTranscoderPath(base + 'basis/'); ktx2.detectSupport(renderer); loader.setKTX2Loader(ktx2);
    }
    if (/draco/i.test(CFG.file)) {
      const { DRACOLoader } = await import('three/addons/loaders/DRACOLoader.js');
      const draco = new DRACOLoader(); draco.setDecoderPath(base + 'draco/gltf/'); loader.setDRACOLoader(draco);
    }
    return new Promise((resolve, reject) => {
      loader.load(
        CFG.file,
        (g) => resolve(g.scene),
        (e) => {
          if (e.lengthComputable && e.total > 0) {
            setLoad(e.loaded / e.total, (e.loaded / 1048576).toFixed(1) + ' / ' + (e.total / 1048576).toFixed(1) + ' MB');
          }
        },
        reject
      );
    });
  }

  /* ---------- moods ---------- */
  let currentMood = MOODS[params.get('mood')] ? params.get('mood') : 'studio';
  function applyMood(name) {
    if (!MOODS[name]) name = 'studio';
    currentMood = name;
    document.documentElement.setAttribute('data-mood', name);
    const m = MOODS[name];
    scene.environment = envMgr.getEnv(name);
    key.color.setHex(m.keyColor); key.intensity = m.keyInt;
    fill.color.setHex(m.fillColor); fill.intensity = m.fillInt;
    fx.uniforms.uMood.value = name === 'carbon' ? 1 : (name === 'tunnel' ? 2 : 0);
    fx.uniforms.uBgBase.value.setRGB(m.bgBase[0], m.bgBase[1], m.bgBase[2]);
    fx.uniforms.uBgTop.value.setRGB(m.bgTop[0], m.bgTop[1], m.bgTop[2]);
    fx.uniforms.uSmoke.value.setRGB(m.smoke[0], m.smoke[1], m.smoke[2]);
    fx.uniforms.uHair.value.setRGB(m.hair[0], m.hair[1], m.hair[2]);
    wireCtrl.setMood(m);
    shadowRig.setMood(m);
    document.querySelectorAll('[data-mood-btn]').forEach((b) => {
      const on = b.getAttribute('data-mood-btn') === name;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    if (window.__ready) shadowRig.update(camera, currentAng, pendX, pendZ, dropY, true);
  }

  /* ---------- timeline: pure function of loop time t (0..4 s) ---------- */
  function timeline(t) {
    const S = {};
    S.intro = t < 0.25 ? t / 0.25 : -1;
    const turn = easeIO4(clamp((t - 0.9) / 1.7, 0, 1));
    S.angle = (PI / 2) * (1 - turn) + (t > 2.6 ? -0.055 * (t - 2.6) / 1.4 : 0) + 0.02 * Math.sin(t * 1.6);
    S.sway = 0.026 * Math.sin(t * 2 * PI / 3.4 + 0.6);
    const fl = 0.7 + 0.3 * (hash1(Math.floor(t * 24)) > 0.5 ? 1 : 0);
    S.ga = sm(0.9, 0.95, t) * (1 - sm(1.18, 1.25, t)) * fl;
    S.gb = sm(2.1, 2.15, t) * (1 - sm(2.5, 2.6, t)) * fl;
    const p = (t - 1.25) / 1.65;
    S.scan = (p >= 0 && p <= 1) ? -0.08 + 1.2 * (0.6 * p + 0.4 * p * p * (3 - 2 * p)) : -1;
    S.dots = (t > 1.38 && t < 1.46) ? 1 : 0;
    S.box = sm(0.6, 0.62, t) * (1 - sm(2.88, 2.9, t));
    S.seed = Math.floor(t * 12) * 0.37;
    S.phaseB = t > 2.0;
    return S;
  }

  /* ---------- resize ---------- */
  function resize() {
    const cw = stage.clientWidth, ch = stage.clientHeight;
    if (cw < 2 || ch < 2) return;
    baseDpr = Math.min(window.devicePixelRatio || 1, isLowEnd ? 1.5 : 2.0);
    const dpr = baseDpr * scale;
    W = Math.max(2, Math.round(cw * dpr));
    H = Math.max(2, Math.round(ch * dpr));
    renderer.setPixelRatio(1); renderer.setSize(W, H, false);
    if (rtColor) rtColor.dispose();
    if (rtMask) rtMask.dispose();
    if (rtLoupe) { rtLoupe.dispose(); rtLoupe = null; }
    const msaa = isLowEnd ? 0 : (dpr > 1.25 ? 2 : 4);
    rtColor = makeRT(W, H, msaa);
    rtMask = makeRT(W, H, 0);
    const newFH = FLUID_BASE_H;
    const newFW = Math.max(100, Math.min(380, Math.round(newFH * (W / H))));
    if (Math.abs(newFW - FLUID_W) > 12 || Math.abs(newFH - FLUID_H) > 12) {
      FLUID_W = newFW; FLUID_H = newFH;
      allocFluidRTs(FLUID_W, FLUID_H);
      fluidAdvectMat.uniforms.uRes.value.set(FLUID_W, FLUID_H);
      fluidDivMat.uniforms.uRes.value.set(FLUID_W, FLUID_H);
      fluidJacobiMat.uniforms.uRes.value.set(FLUID_W, FLUID_H);
      fluidGradMat.uniforms.uRes.value.set(FLUID_W, FLUID_H);
      fx.uniforms.uFluidRes.value.set(FLUID_W, FLUID_H);
      fluidClear = true;
    }
    K = H / 900;
    camera.aspect = W / H; camera.updateProjectionMatrix();
    fx.uniforms.uRes.value.set(W, H); fx.uniforms.uK.value = K;
  }
  window.addEventListener('resize', resize);
  if (window.ResizeObserver) new ResizeObserver(resize).observe(stage);

  /* ---------- HUD ---------- */
  const hudBox = document.getElementById('hudBox');
  const hudRead = document.getElementById('hudRead');
  const hudLines = document.getElementById('hudLines');
  const tmpV = new THREE.Vector3(), bb = { x0: 0, y0: 0, x1: 1, y1: 1 };
  let fpsEma = 60, msEma = 16.7, lastFrame = performance.now(), lastHud = '', hudWasHidden = true;

  function computeBB() {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < samples.length; i++) {
      tmpV.copy(samples[i]).applyMatrix4(rig.matrixWorld).project(camera);
      const sx = (tmpV.x * 0.5 + 0.5) * W / K;
      const sy = (1 - (tmpV.y * 0.5 + 0.5)) * H / K;
      if (sx < x0) x0 = sx; if (sx > x1) x1 = sx;
      if (sy < y0) y0 = sy; if (sy > y1) y1 = sy;
    }
    bb.x0 = x0; bb.y0 = y0; bb.x1 = x1; bb.y1 = y1;
  }

  function updateHud(S, angleDeg, boxMix, modeLabel) {
    const sw = W / K, sh = 900, pad = 6;
    const boxOp = S.box * (boxMix === undefined ? 1 : boxMix);
    if (boxOp < 0.005) {
      if (!hudWasHidden) {
        hudBox.style.opacity = '0'; hudRead.style.opacity = '0';
        hudLines.style.opacity = '0'; hudLines.innerHTML = ''; hudWasHidden = true;
      }
      return;
    }
    hudWasHidden = false;
    const l = (bb.x0 - pad) / sw * 100, tp = (bb.y0 - pad) / sh * 100;
    const w = (bb.x1 - bb.x0 + pad * 2) / sw * 100, h = (bb.y1 - bb.y0 + pad * 2) / sh * 100;
    hudBox.style.cssText = `left:${l}%;top:${tp}%;width:${w}%;height:${h}%;opacity:${boxOp}`;
    hudRead.style.left = Math.max(10, l - 1.5) + '%';
    hudRead.style.top = (tp + h * (S.phaseB ? 0.56 : 0.30)) + '%';
    hudRead.style.opacity = boxOp > 0.5 ? 1 : 0;
    const txt = S.phaseB
      ? `${modeLabel}\nFRAME ${msEma.toFixed(1)} MS\nANGLE ${angleDeg} DEG`
      : `${modeLabel}  ${fpsEma.toFixed(0)} FPS\nFRAME ${msEma.toFixed(1)} MS\nSCALE ${scale.toFixed(2)}`;
    if (txt !== lastHud) { hudRead.textContent = txt; lastHud = txt; }
    hudLines.setAttribute('viewBox', '0 0 100 100');
    const a = S.seed * 7, x0 = l, y0 = tp, x1 = l + w;
    hudLines.innerHTML = boxOp > 0.5
      ? `<line x1="${x0}" y1="${y0}" x2="${x0 + w * (0.55 + 0.1 * Math.sin(a))}" y2="${y0 + h * 0.72}"/><line x1="${x1}" y1="${y0 + h * 0.05}" x2="${x0 + w * 0.35}" y2="${tp + h - h * 0.02}"/>`
      : '';
    hudLines.style.opacity = boxOp;
  }

  /* ---------- interaction, real taut cable physics, presets, loupe & drop-in ---------- */
  let targetOffset = 0, offset = 0, vel = 0, dragging = false, lastX = 0, lastY = 0, lastInteract = -99;
  let ptrInside = false, ptrHasPos = false, ptrUvX = -10, ptrUvY = -10, ptrPrevUvX = -10, ptrPrevUvY = -10;
  let ptrVelX = 0, ptrVelY = 0, ptrEnergy = 0, ptrX = -1000, ptrY = -1000, fluidWakeFrames = 0;
  let loopT = 0, loopRate = 1, fxMix = 1, hasInteracted = false, currentAng = 0;
  let pendX = 0, pendXVel = 0, pendZ = 0, pendZVel = 0, cableRing = 0, cableRingVel = 0;
  let loupeToggle = false, loupeKey = false, loupeMix = 0;
  let frameRunning = false, pageVisible = !document.hidden, stageInView = true, contextLost = false, pinchDist = 0;
  let activeView = null;

  // Analytical C∞ damped hoist drop curve
  let dropActive = false, dropElapsed = 0, dropY = 0, dropStart = 5.2, dropCaught = false, dropYaw = 0, chromeShown = true;
  const DROP_W0 = 3.9, DROP_ZETA = 0.90, DROP_DUR = 2.15;
  const DROP_WD = DROP_W0 * Math.sqrt(1 - DROP_ZETA * DROP_ZETA);
  const DROP_DECAY = DROP_ZETA * DROP_W0;
  function dropCurve(t) {
    const env = Math.exp(-DROP_DECAY * t);
    const raw = env * (Math.cos(DROP_WD * t) + (DROP_DECAY / DROP_WD) * Math.sin(DROP_WD * t));
    return raw * (1 - sm(DROP_DUR * 0.78, DROP_DUR, t));
  }
  function computeDropStart() {
    const yTop = CFG.camY + CFG.camDist * Math.tan((camera.fov * PI / 180) * 0.5);
    return Math.max(4.6, yTop + L * 0.5 + 0.45);
  }
  function startDrop() {
    dropStart = computeDropStart();
    dropActive = true; dropElapsed = 0; dropY = dropStart; dropCaught = false; dropYaw = 0.19; chromeShown = false;
    fxMix = 0; loopRate = 0; loopT = 0.5;
    pendX = 0; pendXVel = 0; pendZ = 0; pendZVel = 0; cableRing = 0; cableRingVel = 0;
    stage.classList.add('dropping');
    wireCtrl.setCeilHeight(L / 2 + dropStart + 1.5);
    kickFrame();
  }
  function stepDrop(dt) {
    if (!dropActive) return;
    dropElapsed += Math.min(dt, 0.033);
    const f = dropCurve(Math.min(dropElapsed, DROP_DUR));
    dropY = dropStart * f;
    const fPos = Math.max(0, f);
    dropYaw = 0.19 * Math.pow(fPos, 0.85);
    pendX = Math.sin(dropElapsed * 2.9) * 0.014 * fPos * (1 - Math.exp(-3.0 * dropElapsed));
    pendZ = Math.sin(dropElapsed * 2.1 + 0.4) * 0.005 * fPos;
    if (!chromeShown && fPos < 0.12) { chromeShown = true; stage.classList.remove('dropping'); }
    if (!dropCaught && dropElapsed >= DROP_DUR * 0.55) { dropCaught = true; cableRingVel += 0.08; }
    if (dropElapsed >= DROP_DUR) {
      dropActive = false; dropY = 0; dropYaw = 0;
      if (!chromeShown) { chromeShown = true; stage.classList.remove('dropping'); }
    }
  }

  function kickFrame() {
    if (!frameRunning && window.__ready && pageVisible && stageInView && !contextLost) {
      frameRunning = true; lastFrame = performance.now(); requestAnimationFrame(frame);
    }
  }
  function markInteract() { hasInteracted = true; lastInteract = nowSec(); kickFrame(); }

  function stageUv(e) {
    const r = stage.getBoundingClientRect();
    return {
      u: clamp((e.clientX - r.left) / Math.max(1, r.width), 0, 1),
      v: clamp(1 - (e.clientY - r.top) / Math.max(1, r.height), 0, 1),
      x: (e.clientX - r.left) / Math.max(1, r.width) * (W / K),
      y: (e.clientY - r.top) / Math.max(1, r.height) * 900
    };
  }

  // View presets (smooth spring-damped transitions)
  const VIEW_PRESETS = {
    side: { angle: PI / 2, cam: CFG.camDist, pan: CFG.camY },
    '34': { angle: PI / 4, cam: 12.6, pan: CFG.camY },
    roof: { angle: 0, cam: CFG.camDist, pan: CFG.camY },
    nose: { angle: 0, cam: 5.0, pan: 1.05 }
  };
  function goView(name, skipIdleMark) {
    const baseLoopAng = timeline(loopT).angle;
    if (name === 'reset') {
      activeView = null;
      targetOffset = 0; vel = 0; targetCamD = CFG.camDist; targetCamY = CFG.camY;
      setViewBtn(null);
      if (!skipIdleMark) markInteract();
      return;
    }
    const v = VIEW_PRESETS[name];
    if (!v) return;
    activeView = name;
    targetOffset = v.angle - baseLoopAng;
    vel = 0; targetCamD = v.cam; targetCamY = v.pan;
    if (dropActive) { dropActive = false; dropY = 0; dropYaw = 0; chromeShown = true; stage.classList.remove('dropping'); }
    setViewBtn(name);
    if (!skipIdleMark) markInteract();
  }
  function setViewBtn(name) {
    document.querySelectorAll('[data-view-btn]').forEach((b) => {
      const on = b.getAttribute('data-view-btn') === name;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  // Wire toolbar controls
  document.querySelectorAll('[data-view-btn]').forEach((b) => {
    b.addEventListener('click', () => goView(b.getAttribute('data-view-btn')));
  });
  document.querySelectorAll('[data-mood-btn]').forEach((b) => {
    b.addEventListener('click', () => { applyMood(b.getAttribute('data-mood-btn')); markInteract(); });
  });
  const btnZoomIn = document.getElementById('btnZoomIn');
  const btnZoomOut = document.getElementById('btnZoomOut');
  const btnLoupe = document.getElementById('btnLoupe');
  const btnReplay = document.getElementById('btnReplay');
  if (btnZoomIn) btnZoomIn.addEventListener('click', () => { targetCamD = clamp(targetCamD - 2.0, CAM_MIN, CAM_MAX); markInteract(); });
  if (btnZoomOut) btnZoomOut.addEventListener('click', () => { targetCamD = clamp(targetCamD + 2.0, CAM_MIN, CAM_MAX); if (targetCamD > 10.5) targetCamY = CFG.camY; markInteract(); });
  if (btnLoupe) btnLoupe.addEventListener('click', () => {
    loupeToggle = !loupeToggle;
    btnLoupe.classList.toggle('active', loupeToggle);
    btnLoupe.setAttribute('aria-pressed', String(loupeToggle));
    if (loupeToggle && ptrX < 0) { ptrX = (W / K) * 0.5; ptrY = 450; }
    markInteract();
  });
  if (btnReplay) btnReplay.addEventListener('click', () => {
    activeView = null; setViewBtn(null);
    targetOffset = 0; offset = 0; vel = 0; targetCamD = CFG.camDist; targetCamY = CFG.camY;
    hasInteracted = false; startDrop();
  });

  // Pointer, drag, vertical pan (Shift+drag when zoomed), pinch zoom & keyboard
  stage.addEventListener('pointerenter', (e) => {
    const pt = stageUv(e); ptrInside = true; ptrHasPos = true;
    ptrUvX = ptrPrevUvX = pt.u; ptrUvY = ptrPrevUvY = pt.v; ptrX = pt.x; ptrY = pt.y;
  });
  stage.addEventListener('pointerleave', () => { ptrInside = false; ptrHasPos = false; });
  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.ctrl-bar')) return;
    const pt = stageUv(e); dragging = true; lastX = e.clientX; lastY = e.clientY; vel = 0;
    ptrInside = true; ptrHasPos = true; ptrUvX = ptrPrevUvX = pt.u; ptrUvY = ptrPrevUvY = pt.v; ptrX = pt.x; ptrY = pt.y;
    ptrEnergy = Math.max(ptrEnergy, 0.36);
    if (dropActive) { dropActive = false; dropY = 0; dropYaw = 0; chromeShown = true; stage.classList.remove('dropping'); }
    stage.classList.add('dragging'); try { stage.setPointerCapture(e.pointerId); } catch (_) {}
    markInteract();
  });
  stage.addEventListener('pointermove', (e) => {
    const pt = stageUv(e);
    if (!ptrHasPos) { ptrPrevUvX = pt.u; ptrPrevUvY = pt.v; ptrHasPos = true; }
    const du = pt.u - ptrUvX, dv = pt.v - ptrUvY;
    ptrUvX = pt.u; ptrUvY = pt.v; ptrX = pt.x; ptrY = pt.y;
    ptrVelX = clamp(ptrVelX * 0.45 + du * 18.0, -1, 1);
    ptrVelY = clamp(ptrVelY * 0.45 + dv * 18.0, -1, 1);
    const spd = Math.hypot(du, dv);
    if (spd > 0.0005 && !dropActive) {
      ptrEnergy = Math.min(1, Math.max(ptrEnergy, 0.35 + spd * 14));
      fluidWakeFrames = 140;
      if (!dragging && Math.abs(pt.u - 0.5) < clamp(0.26 * (H / W), 0.10, 0.32)) {
        pendXVel += clamp(du * 0.55, -0.04, 0.04);
        pendZVel += clamp(-dv * 0.20, -0.015, 0.015);
      }
    }
    if (!e.target.closest('.ctrl-bar')) markInteract();
    if (dragging) {
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      if (e.shiftKey || (targetCamD < 8.5 && Math.abs(dy) > Math.abs(dx) * 1.4)) {
        targetCamY = clamp(targetCamY + dy * (targetCamD * 0.00095), -1.85, 1.85);
      } else {
        const dAng = dx * 0.011;
        targetOffset += dAng; vel = vel * 0.35 + dAng * 0.65;
        pendXVel += clamp(dx * 0.0030, -0.09, 0.09);
        pendZVel += clamp(Math.abs(dx) * 0.0005, 0, 0.02);
        cableRingVel += clamp(dx * 0.0014, -0.03, 0.03);
        setViewBtn(null); activeView = null;
      }
    }
  });
  function endDrag() { dragging = false; stage.classList.remove('dragging'); if (hasInteracted) lastInteract = nowSec(); }
  stage.addEventListener('pointerup', endDrag); stage.addEventListener('pointercancel', endDrag);

  // FIXED WHEEL SCROLL: normal wheel scrolls page to Overview/Controls; Ctrl/Meta/Alt+wheel (or trackpad pinch) zooms!
  stage.addEventListener('wheel', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) {
      e.preventDefault();
      targetCamD = clamp(targetCamD + e.deltaY * 0.012, CAM_MIN, CAM_MAX);
      if (targetCamD > 11.2) targetCamY += (CFG.camY - targetCamY) * 0.25;
      markInteract();
    }
  }, { passive: false });

  stage.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      pinchDist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      markInteract();
    }
  }, { passive: true });
  stage.addEventListener('touchmove', (e) => {
    if (e.touches.length === 2 && pinchDist > 0) {
      const nd = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      targetCamD = clamp(targetCamD - (nd - pinchDist) * 0.035, CAM_MIN, CAM_MAX);
      pinchDist = nd; markInteract();
    }
  }, { passive: true });
  stage.addEventListener('touchend', () => { pinchDist = 0; }, { passive: true });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { targetOffset -= 0.22; vel = -0.02; pendXVel -= 0.045; setViewBtn(null); markInteract(); }
    if (e.key === 'ArrowRight') { targetOffset += 0.22; vel = 0.02; pendXVel += 0.045; setViewBtn(null); markInteract(); }
    if (e.key === 'ArrowUp' && targetCamD < 11.5) { e.preventDefault(); targetCamY = clamp(targetCamY + 0.25, -1.85, 1.85); markInteract(); }
    if (e.key === 'ArrowDown' && targetCamD < 11.5) { e.preventDefault(); targetCamY = clamp(targetCamY - 0.25, -1.85, 1.85); markInteract(); }
    if (e.key === '0' || e.key === 'r' || e.key === 'R') { goView('reset'); }
    if (e.key === ' ') {
      if (document.activeElement && document.activeElement.tagName === 'BUTTON') return;
      e.preventDefault(); loupeKey = true;
      if (ptrX < 0) { ptrX = (W / K) * 0.5; ptrY = 450; }
      markInteract();
    }
  });
  window.addEventListener('keyup', (e) => { if (e.key === ' ') loupeKey = false; });

  // Context loss recovery & off-screen/tab pause (0% idle GPU draw when hidden or scrolled past)
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); contextLost = true; frameRunning = false;
    fallbackEl.textContent = 'WebGL context paused. Waiting to restore…';
    fallbackEl.style.display = 'grid';
  });
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false; fallbackEl.style.display = 'none';
    resize(); applyMood(currentMood); kickFrame();
  });
  document.addEventListener('visibilitychange', () => {
    pageVisible = !document.hidden;
    if (pageVisible) kickFrame(); else frameRunning = false;
  });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((es) => {
      stageInView = es[0].isIntersecting;
      if (stageInView) kickFrame(); else frameRunning = false;
    }, { threshold: 0.02 }).observe(stage);
  }

  /* ---------- obstacle-aware fluid step (advect -> divergence -> Jacobi pressure -> gradient subtract) ---------- */
  function stepFluid(dt, obsTex, obsOn) {
    if (!fluidClear && ptrEnergy === 0 && fluidWakeFrames === 0) return;
    const advU = fluidAdvectMat.uniforms;
    if (fluidClear) {
      advU.uInit.value = 1;
      fluidMesh.material = fluidAdvectMat;
      renderer.setRenderTarget(rtFluidA); renderer.render(fluidScene, fsCam);
      renderer.setRenderTarget(rtFluidB); renderer.render(fluidScene, fsCam);
      if (hasFloatRT) {
        renderer.setClearColor(0x000000, 0);
        renderer.setRenderTarget(rtDiv); renderer.clear();
        renderer.setRenderTarget(rtPA); renderer.clear();
        renderer.setRenderTarget(rtPB); renderer.clear();
      }
      renderer.setRenderTarget(null);
      advU.uInit.value = 0; fluidClear = false;
    }
    advU.tPrev.value = rtFluidA.texture;
    advU.tObs.value = obsTex;
    advU.uObsEnabled.value = obsOn ? 1 : 0;
    advU.uDt.value = dt;
    advU.uPrevPtr.value.set(ptrPrevUvX, ptrPrevUvY);
    advU.uPtr.value.set(ptrUvX, ptrUvY);
    advU.uPtrVel.value.set(ptrVelX, ptrVelY);
    advU.uPtrActive.value = ptrEnergy;
    fluidMesh.material = fluidAdvectMat;
    renderer.setRenderTarget(rtFluidB); renderer.render(fluidScene, fsCam);
    let tmp = rtFluidA; rtFluidA = rtFluidB; rtFluidB = tmp;

    // Lightweight incompressible pressure projection so smoke parts genuinely around the wings & sidepods
    if (JACOBI_ITERS > 0 && obsOn) {
      fluidDivMat.uniforms.tVel.value = rtFluidA.texture;
      fluidDivMat.uniforms.tObs.value = obsTex;
      fluidDivMat.uniforms.uObsEnabled.value = 1;
      fluidMesh.material = fluidDivMat;
      renderer.setRenderTarget(rtDiv); renderer.render(fluidScene, fsCam);

      fluidMesh.material = fluidJacobiMat;
      fluidJacobiMat.uniforms.tDiv.value = rtDiv.texture;
      for (let i = 0; i < JACOBI_ITERS; i++) {
        fluidJacobiMat.uniforms.tP.value = rtPA.texture;
        renderer.setRenderTarget(rtPB); renderer.render(fluidScene, fsCam);
        tmp = rtPA; rtPA = rtPB; rtPB = tmp;
      }

      fluidGradMat.uniforms.tVel.value = rtFluidA.texture;
      fluidGradMat.uniforms.tP.value = rtPA.texture;
      fluidGradMat.uniforms.tObs.value = obsTex;
      fluidGradMat.uniforms.uObsEnabled.value = 1;
      fluidMesh.material = fluidGradMat;
      renderer.setRenderTarget(rtFluidB); renderer.render(fluidScene, fsCam);
      tmp = rtFluidA; rtFluidA = rtFluidB; rtFluidB = tmp;
    }

    renderer.setRenderTarget(null);
    ptrPrevUvX = ptrUvX; ptrPrevUvY = ptrUvY;
    const damp = Math.pow(0.84, dt * 60);
    ptrVelX *= damp; ptrVelY *= damp;
    ptrEnergy *= Math.pow(0.82, dt * 60);
    if (ptrEnergy < 0.004) ptrEnergy = 0;
    if (fluidWakeFrames > 0) fluidWakeFrames--;
  }

  /* ---------- render & loop ---------- */
  let slowFrames = 0, fastFrames = 0;
  function renderAt(t, usePhysics, mixVal, forceShadow) {
    const S = timeline(t);
    const fm = mixVal === undefined ? 1 : mixVal;
    const ang = S.angle + offset + cableRing + dropYaw;
    currentAng = ang;
    car.rotation.y = ang;
    if (usePhysics) {
      const bifilarSq = Math.max(0.25, WIRE_LEN * WIRE_LEN - 2 * CFG.hookX * CFG.hookX * (1 - Math.cos(ang)));
      const lift = WIRE_LEN - Math.sqrt(bifilarSq);
      pivot.position.y = L / 2 + lift + dropY;
      pivot.rotation.z = pendX;
      pivot.rotation.x = pendZ;
    } else {
      pivot.position.y = L / 2;
      pivot.rotation.z = S.sway;
      pivot.rotation.x = 0;
    }
    wireCtrl.update(pivot);
    // Real-time dual studio shadow (tracks turn, pendulum swing & drop-in height; skipped if stationary)
    shadowRig.update(camera, ang, usePhysics ? pendX : S.sway, usePhysics ? pendZ : 0, usePhysics ? dropY : 0, !!forceShadow);

    camera.position.set(0, camYNow, camD);
    camera.lookAt(0, camYNow, 0);
    const needMask = (fm > 0.01) && (S.scan > -0.5 || S.ga * fm > 0.001 || S.gb * fm > 0.001 || S.dots * fm > 0.5 || (fm > 0.5 && S.intro >= 0));
    if (S.box * fm > 0.005) computeBB();

    camera.layers.enable(1);
    scene.overrideMaterial = null;
    renderer.setRenderTarget(rtColor); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, camera);

    if (needMask) {
      camera.layers.disable(1);
      scene.overrideMaterial = maskMat;
      renderer.setRenderTarget(rtMask); renderer.clear(); renderer.render(scene, camera);
      scene.overrideMaterial = null; camera.layers.enable(1);
    }

    if (loupeMix > 0.01) {
      if (!rtLoupe) rtLoupe = makeRT(W, H, 0);
      camera.layers.disable(1);
      scene.overrideMaterial = loupeMat;
      renderer.setRenderTarget(rtLoupe); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, camera);
      scene.overrideMaterial = null; camera.layers.enable(1);
    }

    renderer.setRenderTarget(null);
    const u = fx.uniforms;
    u.tColor.value = rtColor.texture;
    u.tMask.value = rtMask.texture;
    u.tFluid.value = rtFluidA.texture;
    u.tLoupe.value = rtLoupe ? rtLoupe.texture : rtColor.texture;
    u.uFxMix.value = fm;
    u.uUseMask.value = needMask ? 1 : 0;
    u.uBB.value.set(bb.x0, bb.y0, bb.x1, bb.y1);
    u.uIntro.value = fm > 0.5 ? S.intro : -1;
    u.uGA.value = S.ga * fm;
    u.uGB.value = S.gb * fm;
    u.uScan.value = fm > 0.02 ? S.scan : -1;
    u.uDots.value = S.dots * fm;
    u.uSeed.value = S.seed;
    u.uLoupe.value.set(ptrX, ptrY, loupeMix);
    renderer.render(quadScene, fsCam);

    const deg = ('000' + (Math.abs(Math.round(ang * 180 / PI)) % 360)).slice(-3);
    const idleSec = nowSec() - lastInteract;
    const modeLabel = dropActive ? 'HOIST' : (hasInteracted && !dragging && idleSec < IDLE_DELAY ? `HOLD ${(IDLE_DELAY - idleSec).toFixed(1)}S` : (dragging ? 'DRAG' : 'AUTO'));
    updateHud(S, deg, fm, modeLabel);
  }

  function frame() {
    if (!pageVisible || !stageInView || contextLost) { frameRunning = false; return; }
    const now = performance.now(), dtm = now - lastFrame; lastFrame = now;
    const dt = clamp(dtm / 1000, 0.001, 0.05);
    if (dtm > 0 && dtm < 200) { msEma += (dtm - msEma) * 0.08; fpsEma = 1000 / msEma; }
    stepDrop(dt);
    const idleSec = nowSec() - lastInteract;
    const isIdle = !hasInteracted || (!dragging && idleSec >= IDLE_DELAY);
    const targetRate = (fixedT === null && isIdle && !dropActive) ? 1 : 0;
    const targetFx = (fixedT !== null || (isIdle && !dropActive)) ? 1 : 0;
    loopRate += (targetRate - loopRate) * (1 - Math.exp(-(targetRate > loopRate ? 1.4 : 6.0) * dt));
    if (loopRate < 0.001) loopRate = 0;
    fxMix += (targetFx - fxMix) * (1 - Math.exp(-(targetFx > fxMix ? 2.2 : 12.0) * dt));
    if (fxMix < 0.005) fxMix = 0;
    if (fxMix > 0.995) fxMix = 1;
    if (fixedT === null) loopT = (loopT + dt * loopRate) % 4;
    if (!dragging) {
      targetOffset += vel * (dt * 60);
      vel *= Math.pow(0.92, dt * 60);
      if (Math.abs(vel) < 0.00005) vel = 0;
      if (isIdle && hasInteracted) {
        targetOffset *= Math.exp(-1.1 * dt);
        targetCamD += (CFG.camDist - targetCamD) * (1 - Math.exp(-0.9 * dt));
        targetCamY += (CFG.camY - targetCamY) * (1 - Math.exp(-0.9 * dt));
        if (activeView) { activeView = null; setViewBtn(null); }
      }
    }
    offset += (targetOffset - offset) * (1 - Math.exp(-(dragging ? 20 : 12) * dt));
    camD += (targetCamD - camD) * (1 - Math.exp(-10 * dt));
    camYNow += (targetCamY - camYNow) * (1 - Math.exp(-10 * dt));
    if (Math.abs(targetOffset) < 0.0005 && Math.abs(offset) < 0.0005 && isIdle) { targetOffset = 0; offset = 0; }
    if (!dropActive) {
      const gravK = 9.81 / 2.85, airDamp = Math.exp(-1.95 * dt);
      const ambientSwayX = Math.sin(nowSec() * 0.88) * 0.0075 + Math.sin(nowSec() * 1.63 + 0.8) * 0.003;
      const ambientSwayZ = Math.cos(nowSec() * 0.64 + 1.2) * 0.0035;
      const eqX = (0.25 + 0.75 * loopRate) * ambientSwayX;
      const eqZ = (0.25 + 0.75 * loopRate) * ambientSwayZ;
      pendXVel += -gravK * (pendX - eqX) * dt;
      pendZVel += -gravK * 1.35 * (pendZ - eqZ) * dt;
      pendXVel *= airDamp; pendZVel *= airDamp;
      pendX = clamp(pendX + pendXVel * dt, -0.10, 0.10);
      pendZ = clamp(pendZ + pendZVel * dt, -0.05, 0.05);
    }
    cableRingVel += -26.0 * cableRing * dt;
    cableRingVel *= Math.exp(-7.5 * dt);
    cableRing = clamp(cableRing + cableRingVel * dt, -0.025, 0.025);

    const targetLoupe = (loupeToggle || loupeKey) ? 1 : 0;
    loupeMix += (targetLoupe - loupeMix) * (1 - Math.exp(-14 * dt));
    if (loupeMix < 0.004) loupeMix = 0;

    if (!dropActive) stepFluid(dt, rtColor.texture, true);
    const t = fixedT !== null ? fixedT : loopT;
    renderAt(t, fixedT === null, fxMix, false);

    if (msEma > 38 && scale > 0.72) { slowFrames++; fastFrames = 0; if (slowFrames > 60) { scale = Math.max(0.72, scale - 0.12); slowFrames = 0; resize(); } }
    else if (msEma < 20 && scale < 1.0) { fastFrames++; slowFrames = 0; if (fastFrames > 60) { scale = Math.min(1.0, scale + 0.06); fastFrames = 0; resize(); } }
    else { slowFrames = 0; fastFrames = 0; }

    const keepGoing = fixedT === null || dragging || dropActive || loupeMix > 0.004 || Math.abs(offset) > 0.001 || Math.abs(targetOffset) > 0.001 || Math.abs(camD - targetCamD) > 0.005 || Math.abs(camYNow - targetCamY) > 0.005 || ptrEnergy > 0.004 || fluidWakeFrames > 0 || Math.abs(vel) > 0.0001;
    if (keepGoing) requestAnimationFrame(frame); else frameRunning = false;
  }

  /* ---------- public hooks (QA + optional ?debug) ---------- */
  window.__setT = (t) => { fixedT = t; offset = 0; targetOffset = 0; vel = 0; renderAt(t, false, 1, true); };
  if (debugMode) {
    window.__debugState = () => ({
      file: CFG.file, mood: currentMood, isLowEnd, msaa: rtColor ? rtColor.samples : 0,
      loopT, loopRate, fxMix, dropActive, dropY, dropElapsed, offset, targetOffset,
      camD, camY: camYNow, scale, pendX, pendZ, loupeMix, idleSec: nowSec() - lastInteract,
      hasInteracted, hasFloatRT, jacobiIters: JACOBI_ITERS, ptrEnergy
    });
  }

  /* ---------- boot ---------- */
  resize();
  applyMood(currentMood);
  try {
    const root = await loadCar();
    placeCar(root, rig, samples, renderer, CFG, isLowEnd);
    loadTxt.textContent = 'Preparing studio…';
    if (loadSub) loadSub.textContent = 'Warming shaders';
    loaderEl.style.setProperty('--p', 1);
    wireCtrl.update(pivot);
    shadowRig.update(camera, 0, 0, 0, 0, true);
    if (renderer.compile) renderer.compile(scene, camera);
    stepFluid(1 / 60, rtColor.texture, false);
    // Apply deep-link URL view / angle overrides
    if (params.has('view')) {
      goView(params.get('view'), true);
      offset = targetOffset; camD = targetCamD; camYNow = targetCamY;
      hasInteracted = true; lastInteract = nowSec();
    } else if (params.has('angle')) {
      const targetA = parseFloat(params.get('angle')) * PI / 180;
      targetOffset = offset = targetA - timeline(0.5).angle;
      hasInteracted = true; lastInteract = nowSec();
    }
    const playDrop = (fixedT === null && !params.has('view') && !params.has('angle')) || params.has('drop');
    // Full on-screen warm-up frame while loader is opaque so descent frame 1 has zero GPU hitch
    renderAt(0.5, false, 0, true);
    await new Promise((res) => requestAnimationFrame(res));
    if (playDrop) startDrop();
    renderAt(playDrop ? 0.5 : (fixedT !== null ? fixedT : 0.5), playDrop, playDrop ? 0 : 1, true);
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
    loaderEl.classList.add('done');
    setTimeout(() => { loaderEl.style.display = 'none'; }, fixedT !== null ? 0 : 450);
    window.__ready = true;
  } catch (err) {
    console.error(err);
    loaderEl.classList.add('done');
    fallbackEl.style.display = 'grid';
    return;
  }

  if (fixedT !== null && !params.has('drop')) {
    renderAt(fixedT, false, 1, true);
    requestAnimationFrame(() => renderAt(fixedT, false, 1, true));
  } else {
    frameRunning = true; lastFrame = performance.now(); requestAnimationFrame(frame);
  }
})();
