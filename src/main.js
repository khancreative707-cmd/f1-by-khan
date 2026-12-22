import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js';
import { MANIFEST, CFG_DEFAULTS, COPY, BEATS, FINISHES, HOTSPOTS, AURA } from './config.js';
import {
  makeMaskMat,
  makeShadowSilMat,
  makeBlurMat,
  makeAuraMat,
  makeEmberMat,
  makeFluidAdvectMat,
  makeFluidDivMat,
  makeFluidJacobiMat,
  makeFluidGradMat,
  makeFxMat
} from './shaders.js';
import { MOODS, createEnvManager, createWireRig, createShadowRig, createWeaveTextures, placeCar, disposeModel } from './rig.js';

/* Overhead drop-in entrance timing table (ms / rad) — retune every beat here */
const ENTRANCE = {
  dropDurSec: 1.75,    // smooth wall-clock damped drop from completely above the viewport
  dropW0: 4.5,         // natural frequency (zero harsh bounce, velvety hydraulic settle)
  dropZeta: 0.88,      // damping ratio
  dropYawRad: 0.16,    // subtle ~9 deg arrival yaw settle
  swayAmpRad: 0.028,   // gentle ~1.6 deg cable sway during descent
  heroRevealMs: 520,   // hero display line mask-up reveal while descending
  dockDelayMs: 820,    // dock arrives cleanly as car eases toward center
  boxDrawMs: 1280,     // subtle tracking-box pulse once car locks into place
  hintDelayMs: 1950    // first-visit hint line after landing
};

(async function () {
  document.documentElement.classList.add('js');
  const ioReveal = ('IntersectionObserver' in window) ? new IntersectionObserver((es) => {
    es.forEach((e) => { if (e.isIntersecting) { e.target.classList.remove('pre'); ioReveal.unobserve(e.target); } });
  }, { threshold: 0.12 }) : null;
  document.querySelectorAll('.reveal').forEach((el) => { if (ioReveal) ioReveal.observe(el); else el.classList.remove('pre'); });

  // Proof section: populate measured metrics exclusively from proof.json, wire optional contact block, one-shot orange scan sweep
  const proofSec = document.getElementById('proof');
  const proofStrip = document.getElementById('proofStrip');
  const proofMeta = document.getElementById('proofMeta');
  const proofContact = document.getElementById('proofContact');
  const proofCta = document.getElementById('proofCta');
  const proofReply = document.getElementById('proofReply');
  if (proofSec && 'IntersectionObserver' in window) {
    const ioScan = new IntersectionObserver((es) => {
      es.forEach((e) => { if (e.isIntersecting) { proofSec.classList.add('scanned'); ioScan.disconnect(); } });
    }, { threshold: 0.18 });
    ioScan.observe(proofSec);
  }
  if (proofContact && CFG_DEFAULTS.CONTACT_EMAIL) {
    const subj = encodeURIComponent('3D web showcase inquiry');
    proofCta.href = `mailto:${CFG_DEFAULTS.CONTACT_EMAIL}?subject=${subj}`;
    proofContact.hidden = false;
    if (proofReply && CFG_DEFAULTS.REPLY_PROMISE) {
      proofReply.textContent = CFG_DEFAULTS.REPLY_PROMISE;
      proofReply.hidden = false;
    }
  }
  if (proofStrip && proofMeta) {
    const fmtMB = (b) => (typeof b === 'number' && b > 0) ? `${(b / (1024 * 1024)).toFixed(b >= 10 * 1024 * 1024 ? 1 : 2)}\u00a0MB` : '—';
    const fmtMs = (ms) => (typeof ms === 'number' && ms >= 0) ? (ms >= 1000 ? `${(ms / 1000).toFixed(2)}\u00a0s` : `${Math.round(ms)}\u00a0ms`) : '—';
    fetch('./proof.json', { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d || !d.sizes || !d.timings) return;
        const cards = [
          {
            k: 'Model size',
            v: `${fmtMB(d.sizes.originalBytes)} → ${fmtMB(d.sizes.fullDesktopBytes)}`,
            sub: `Proxy ${fmtMB(d.sizes.proxyBytes)} · Mobile ${fmtMB(d.sizes.fullMobileBytes)}`
          },
          {
            k: 'First frame',
            v: fmtMs(d.timings.fcpMs ?? d.timings.posterEndMs),
            sub: `Interactive proxy ${fmtMs(d.timings.firstInteractiveMs)}`
          },
          {
            k: 'Full model in',
            v: fmtMs(d.timings.fullReadyMs),
            sub: `Download ${fmtMs(d.timings.fullDownloadMs)} · streamed after paint`
          }
        ];
        // Omit FPS completely when no real GPU is present on the measurement host
        if (typeof d.fps === 'number' && Number.isFinite(d.fps) && d.fps > 0) {
          cards.push({ k: 'Frame rate', v: `${Math.round(d.fps)} fps`, sub: 'Median over 2 s after full swap' });
        }
        proofStrip.innerHTML = cards.map((c) => (
          `<div class="proof-stat"><div class="proof-k">${c.k}</div><div class="proof-v">${c.v}</div><div class="proof-sub">${c.sub}</div></div>`
        )).join('');
        const gpuNote = d.isSoftwareRenderer ? ' · Software renderer (no GPU; frame rate omitted)' : '';
        proofMeta.textContent = `Measured ${d.measuredAt || ''} · ${d.device || ''} · ${d.network || ''}${gpuNote}`.replace(/\s+·\s+$/g, '');
      })
      .catch(() => {});
  }

  const storyWrap = document.getElementById('storyWrap');
  const stage = document.getElementById('stage');
  const loadHairline = document.getElementById('loadHairline');
  const canvas = document.getElementById('gl');
  const fallbackEl = document.getElementById('fallback');
  const detailChip = document.getElementById('detailChip');
  const auraBtn = document.getElementById('auraBtn');
  const auraRing = document.getElementById('auraRing');
  const beatCap = document.getElementById('beatCap');
  const beatText = document.getElementById('beatText');
  const beatCta = document.getElementById('beatCta');
  const scrollCue = document.getElementById('scrollCue');
  const finishBar = document.getElementById('finishBar');
  const finishLabel = document.getElementById('finishLabel');

  // Wrap hero headline words once for spring mask-up reveal (60 ms stagger)
  function buildHeroWords(text) {
    beatText.innerHTML = text.split(' ').map((w, i) => `<span class="hw"><i style="--d:${i * 60}ms">${w}</i></span>`).join('');
  }
  buildHeroWords(COPY.heroLine);
  let heroRevealed = false, scrollCueGone = false;
  function revealHero(instant) {
    heroRevealed = true;
    if (instant || reduce) { beatCap.classList.add('no-mask', 'hero-shown'); }
    else { beatCap.classList.remove('no-mask'); requestAnimationFrame(() => beatCap.classList.add('hero-shown')); }
  }
  function dismissScrollCue() {
    if (scrollCueGone || !scrollCue) return;
    scrollCueGone = true; scrollCue.classList.add('gone');
  }

  const params = new URLSearchParams(location.search);
  const numParam = (k, def) => {
    if (!params.has(k)) return def;
    const v = parseFloat(params.get(k));
    return Number.isFinite(v) ? v : def;
  };
  let fixedT = params.has('t') ? numParam('t', null) : null;
  const debugMode = params.has('debug');
  const overrideFile = params.get('file') || null;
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
  const lerp = (a, b, t) => a + (b - a) * t;
  const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const easeIO4 = (x) => (x < 0.5 ? 8 * x * x * x * x : 1 - Math.pow(-2 * x + 2, 4) / 2);
  const hash1 = (n) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
  const nowSec = () => performance.now() / 1000;

  /* ---------- hardware capability & connection tier ---------- */
  let gpuName = '', maxTexSize = 8192;
  try {
    const glCtx = renderer.getContext();
    maxTexSize = glCtx.getParameter(glCtx.MAX_TEXTURE_SIZE) || 8192;
    const dbg = glCtx.getExtension('WEBGL_debug_renderer_info');
    if (dbg) gpuName = String(glCtx.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
  } catch (e) {}
  const isSoftware = /swiftshader|llvmpipe|software/i.test(gpuName);
  const isCoarse = Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  const lowMem = Boolean(navigator.deviceMemory && navigator.deviceMemory <= 4);
  const isLowEnd = isSoftware || lowMem || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);
  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  const saveData = Boolean(conn && (conn.saveData || /^(slow-)?2g$/i.test(conn.effectiveType || '')));
  const useMobileFull = isCoarse || lowMem || maxTexSize < 8192;

  /* ---------- CFG (URL-overridable) ---------- */
  const CFG = {
    length: numParam('len', CFG_DEFAULTS.length),
    nose: params.get('nose') || CFG_DEFAULTS.nose,
    hookX: numParam('hook', CFG_DEFAULTS.hookX),
    alignNose: params.get('align') !== '0' ? CFG_DEFAULTS.alignNose : false,
    pivotZ: numParam('pz', CFG_DEFAULTS.pivotZ),
    env: numParam('env', CFG_DEFAULTS.env),
    camDist: numParam('cam', CFG_DEFAULTS.camDist),
    camY: numParam('camy', CFG_DEFAULTS.camY),
    livery: params.has('livery') ? (params.get('livery') === 'neutral' ? 'neutral' : 'original') : CFG_DEFAULTS.LIVERY,
    neutralColor: CFG_DEFAULTS.NEUTRAL_COLOR,
    CONTACT_URL: CFG_DEFAULTS.CONTACT_URL
  };
  const weaveTex = CFG.livery === 'neutral' ? createWeaveTextures() : null;
  const neutralCol = new THREE.Color(CFG.neutralColor);
  const L = CFG.length;
  const WIRE_LEN = 7.4;
  const CAM_MIN = 3.2, CAM_MAX = 18.0;
  const IDLE_DELAY = 7.5;

  // Optional single CTA button — hidden when CONTACT_URL is empty
  if (CFG.CONTACT_URL) {
    beatCta.href = CFG.CONTACT_URL;
    beatCta.textContent = COPY.ctaLabel;
  }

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
  const auraRimL = new THREE.DirectionalLight(0xa6dcd0, 0); auraRimL.position.set(-7, 2.5, -5.5); scene.add(auraRimL);
  const auraRimR = new THREE.DirectionalLight(0xa6dcd0, 0); auraRimR.position.set(7.5, -1.5, -4.5); scene.add(auraRimR);

  const wireCtrl = createWireRig(scene, car, L, CFG.hookX, WIRE_LEN);
  const shadowRig = createShadowRig(renderer, scene, L);

  const isShortLand = () => stage.clientHeight <= 460 && (stage.clientWidth / Math.max(1, stage.clientHeight)) > 1.75;
  const defaultCamDist = () => CFG.camDist * ((stage.clientWidth / Math.max(1, stage.clientHeight)) < 0.62 ? 1.18 : (isShortLand() ? 1.28 : 1.0));
  const defaultCamY = () => CFG.camY + ((stage.clientWidth / Math.max(1, stage.clientHeight)) < 0.62 ? -0.22 : (isShortLand() ? -0.78 : 0.0));
  const camera = new THREE.PerspectiveCamera(24, 1.6, 0.05, 100);
  camera.layers.enable(1);
  let targetCamD = clamp(params.has('cam') ? CFG.camDist : defaultCamDist(), CAM_MIN, CAM_MAX), camD = targetCamD;
  let targetCamX = 0, camXNow = 0;
  let targetCamY = clamp(numParam('pan', defaultCamY()), -1.85, 1.85), camYNow = targetCamY;
  let targetFov = 24, fovNow = 24;
  camera.position.set(0, camYNow, camD); camera.lookAt(0, camYNow, 0);

  /* ---------- render targets, fluid sim, loupe & composite ---------- */
  const hasFloatRT = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  let rtColor = null, rtMask = null, rtLoupe = null, rtAuraSil = null, rtAuraTmp = null, rtAuraBlur = null, rtAura = null;
  let rtFluidA = null, rtFluidB = null, rtDiv = null, rtPA = null, rtPB = null;
  let W = 2, H = 2, K = 1, baseDpr = Math.min(window.devicePixelRatio || 1, isLowEnd ? 1.5 : 2.0), scale = 1;
  const FLUID_BASE_H = isLowEnd ? 128 : 168;
  let FLUID_W = FLUID_BASE_H, FLUID_H = FLUID_BASE_H;
  const JACOBI_ITERS = hasFloatRT ? (isLowEnd ? 2 : 3) : 0;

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
    rtFluidA = makeFluidRT(fw, fh); rtFluidB = makeFluidRT(fw, fh);
    if (hasFloatRT) {
      rtDiv = makeFluidRT(fw, fh); rtPA = makeFluidRT(fw, fh); rtPB = makeFluidRT(fw, fh);
    }
  }
  allocFluidRTs(FLUID_W, FLUID_H);
  let fluidClear = true;

  const maskMat = makeMaskMat(L);
  const loupeMat = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
  const auraSilMat = makeShadowSilMat();
  const auraParam = (params.get('aura') || '').toLowerCase();
  const auraPresetName = AURA.presets[auraParam] ? auraParam : AURA.preset;
  const auraColors = AURA.presets[auraPresetName] || AURA.presets.mint;
  const auraForcedOn = params.has('aura') && auraParam !== 'off' && auraParam !== '0';
  const auraFixedT = params.has('auraT') ? numParam('auraT', null) : null;
  let auraAvailable = true;
  let auraState = auraForcedOn ? 'sustain' : 'idle';
  let auraVal = auraForcedOn ? 1 : 0, auraFromVal = auraVal, auraStateStartMs = -1, auraCharge = 0;
  let auraClock = auraFixedT !== null ? auraFixedT : 0;
  let auraFlash = 0, auraFlashStartMs = -1, auraLastFlashMs = -9999;
  let auraScan = -1, auraScanStartMs = -1;
  let auraShakeStartMs = -1, auraFovOffset = 0, auraFovStartMs = -1;
  let auraMat = null, auraScene = null, auraBlurMat = null, auraBlurScene = null;
  let emberMat = null, emberPts = null;
  try {
    auraBlurMat = makeBlurMat();
    auraBlurScene = new THREE.Scene();
    auraMat = makeAuraMat(isCoarse || isLowEnd);
    auraMat.uniforms.uReach.value = AURA.reach;
    auraMat.uniforms.uSpeed.value = AURA.speed;
    auraMat.uniforms.uDensity.value = AURA.density;
    auraMat.uniforms.uCurl.value = AURA.curl;
    auraMat.uniforms.uDarken.value = AURA.darkenBg;
    auraMat.uniforms.uLit.value.set(auraColors.lit);
    auraMat.uniforms.uMid.value.set(auraColors.mid);
    auraMat.uniforms.uShadow.value.set(auraColors.shadow);
    auraMat.uniforms.uReduce.value = reduce ? 1 : 0;
    auraRimL.color.set(auraColors.rim);
    auraRimR.color.set(auraColors.rim);
    if (auraRing) auraRing.style.setProperty('--aura-ring-col', auraColors.emberA);
    if (auraBtn) {
      auraBtn.style.setProperty('--chip-on', auraColors.lit);
      if (auraForcedOn) auraBtn.setAttribute('aria-pressed', 'true');
    }
    emberMat = makeEmberMat();
    emberMat.uniforms.uColA.value.set(auraColors.emberA);
    emberMat.uniforms.uColB.value.set(auraColors.emberB);
    emberMat.uniforms.uReduce.value = reduce ? 1 : 0;
    auraScene = new THREE.Scene();
  } catch (e) {
    console.warn('Aura pass unavailable:', e);
    auraAvailable = false;
    if (auraBtn) auraBtn.hidden = true;
  }

  function buildEmbers(modelRoot) {
    if (!auraAvailable || !emberMat) return;
    if (emberPts) {
      if (emberPts.parent) emberPts.parent.remove(emberPts);
      emberPts.geometry.dispose(); emberPts = null;
    }
    const meshes = [];
    modelRoot.traverse((o) => { if (o.isMesh && o.visible && o.geometry && o.geometry.attributes.position) meshes.push(o); });
    if (!meshes.length) return;
    const count = (isCoarse || isLowEnd) ? AURA.embersMobile : AURA.embersDesktop;
    const pos = new Float32Array(count * 3);
    const phase = new Float32Array(count);
    const size = new Float32Array(count);
    const mix = new Float32Array(count);
    const drift = new Float32Array(count);
    const tmpP = new THREE.Vector3(), tmpN = new THREE.Vector3();
    const samplers = meshes.slice(0, 12).map((m) => ({ m, s: new MeshSurfaceSampler(m).build() }));
    const carInv = new THREE.Matrix4().copy(car.matrixWorld).invert();
    for (let i = 0; i < count; i++) {
      const pick = samplers[i % samplers.length];
      pick.s.sample(tmpP, tmpN);
      tmpP.applyMatrix4(pick.m.matrixWorld).applyMatrix4(carInv);
      pos[i * 3] = tmpP.x; pos[i * 3 + 1] = tmpP.y; pos[i * 3 + 2] = tmpP.z;
      phase[i] = Math.random();
      size[i] = 2.6 + Math.random() * 4.4;
      mix[i] = Math.random();
      drift[i] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('aMix', new THREE.BufferAttribute(mix, 1));
    geo.setAttribute('aDrift', new THREE.BufferAttribute(drift, 1));
    emberPts = new THREE.Points(geo, emberMat);
    emberPts.layers.set(1); // excluded from car silhouette, shadow maps & glitch mask
    emberPts.frustumCulled = false;
    emberPts.visible = auraVal > 0.001 || auraCharge > 0.001;
    car.add(emberPts);
  }

  function fireAuraRing(cls) {
    if (!auraRing || reduce) return;
    auraRing.classList.remove('charge', 'burst');
    void auraRing.offsetWidth;
    auraRing.classList.add(cls);
  }
  function toggleAura() {
    if (!auraAvailable) return;
    const now = performance.now();
    const goingOn = auraState === 'idle' || auraState === 'decay';
    if (auraBtn) auraBtn.setAttribute('aria-pressed', String(goingOn));
    if (reduce) {
      auraState = goingOn ? 'sustain' : 'idle';
      auraVal = goingOn ? 1 : 0; auraCharge = 0;
      auraFlash = 0; auraScan = -1; auraFovOffset = 0;
      renderAt(fixedT !== null ? fixedT : loopT, fixedT === null, fxMix, false, null);
      return;
    }
    auraFromVal = auraVal;
    auraStateStartMs = now;
    if (goingOn) {
      auraState = 'charge';
      fireAuraRing('charge');
    } else {
      auraState = 'decay';
      auraCharge = 0;
      if (auraRing) auraRing.classList.remove('charge', 'burst');
    }
    markInteract();
    kickFrame();
  }
  if (auraBtn) auraBtn.addEventListener('click', toggleAura);
  const fluidAdvectMat = makeFluidAdvectMat(hasFloatRT, FLUID_W, FLUID_H);
  const fluidDivMat = makeFluidDivMat(FLUID_W, FLUID_H);
  const fluidJacobiMat = makeFluidJacobiMat(FLUID_W, FLUID_H);
  const fluidGradMat = makeFluidGradMat(FLUID_W, FLUID_H);
  const fx = makeFxMat(hasFloatRT, FLUID_W, FLUID_H);
  fx.uniforms.uAuraFlashCol.value.set(auraColors.emberA);
  const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const fsGeo = new THREE.PlaneGeometry(2, 2);
  const quadScene = new THREE.Scene(); quadScene.add(new THREE.Mesh(fsGeo, fx));
  if (auraBlurScene && auraBlurMat) auraBlurScene.add(new THREE.Mesh(fsGeo, auraBlurMat));
  if (auraScene && auraMat) auraScene.add(new THREE.Mesh(fsGeo, auraMat));
  const fluidScene = new THREE.Scene();
  const fluidMesh = new THREE.Mesh(fsGeo, fluidAdvectMat); fluidScene.add(fluidMesh);

  /* ---------- GLTF loader helper (lazy KTX2 / Draco) ---------- */
  async function loadGLB(url, onProgress) {
    const base = 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/';
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    if (/ktx2/i.test(url)) {
      const { KTX2Loader } = await import('three/addons/loaders/KTX2Loader.js');
      const ktx2 = new KTX2Loader(); ktx2.setTranscoderPath(base + 'basis/'); ktx2.detectSupport(renderer); loader.setKTX2Loader(ktx2);
    }
    if (/draco/i.test(url)) {
      const { DRACOLoader } = await import('three/addons/loaders/DRACOLoader.js');
      const draco = new DRACOLoader(); draco.setDecoderPath(base + 'draco/gltf/'); loader.setDRACOLoader(draco);
    }
    return new Promise((resolve, reject) => {
      loader.load(url, (g) => resolve(g.scene), (e) => {
        if (onProgress && e.lengthComputable && e.total > 0) onProgress(e.loaded, e.total);
      }, reject);
    });
  }

  /* ---------- detail chip helper ---------- */
  function showChip(txt) {
    if (!txt) { detailChip.classList.remove('show'); return; }
    detailChip.textContent = txt;
    detailChip.classList.add('show');
  }

  /* ---------- moods with deliberate 520 ms crossfade ---------- */
  let currentMood = MOODS[params.get('mood')] ? params.get('mood') : 'studio';
  let moodFrom = null, moodTo = null, moodStartMs = 0, moodEnvSwapped = false, moodPulse = 0;
  const tmpColA = new THREE.Color(), tmpColB = new THREE.Color();
  const cloneMoodState = (m) => ({
    w: [...m.w], bgBase: [...m.bgBase], bgTop: [...m.bgTop], bgPool: [...m.bgPool], bgEdge: [...m.bgEdge],
    smoke: [...m.smoke], hair: [...m.hair],
    keyColor: new THREE.Color(m.keyColor), keyInt: m.keyInt, keyPos: [...m.keyPos],
    fillColor: new THREE.Color(m.fillColor), fillInt: m.fillInt, fillPos: [...m.fillPos],
    wireColor: new THREE.Color(m.wireColor), wireEmissive: new THREE.Color(m.wireEmissive), wireEmInt: m.wireEmInt,
    shackleColor: new THREE.Color(m.shackleColor), shackleEmissive: new THREE.Color(m.shackleEmissive), shackleEmInt: m.shackleEmInt,
    floorShadowAlpha: m.floorShadowAlpha, wallShadowAlpha: m.wallShadowAlpha
  });
  let moodState = cloneMoodState(MOODS[currentMood]);
  function applyMoodState(s, targetName) {
    key.color.copy(s.keyColor); key.intensity = s.keyInt;
    key.position.set(s.keyPos[0], s.keyPos[1], s.keyPos[2]);
    fill.color.copy(s.fillColor); fill.intensity = s.fillInt;
    fill.position.set(s.fillPos[0], s.fillPos[1], s.fillPos[2]);
    fx.uniforms.uMoodW.value.set(s.w[0], s.w[1], s.w[2]);
    fx.uniforms.uBgBase.value.setRGB(s.bgBase[0], s.bgBase[1], s.bgBase[2]);
    fx.uniforms.uBgTop.value.setRGB(s.bgTop[0], s.bgTop[1], s.bgTop[2]);
    fx.uniforms.uBgPool.value.setRGB(s.bgPool[0], s.bgPool[1], s.bgPool[2]);
    fx.uniforms.uBgEdge.value.setRGB(s.bgEdge[0], s.bgEdge[1], s.bgEdge[2]);
    fx.uniforms.uSmoke.value.setRGB(s.smoke[0], s.smoke[1], s.smoke[2]);
    fx.uniforms.uHair.value.setRGB(s.hair[0], s.hair[1], s.hair[2]);
    wireCtrl.wireMat.color.copy(s.wireColor);
    wireCtrl.wireMat.emissive.copy(s.wireEmissive);
    wireCtrl.wireMat.emissiveIntensity = s.wireEmInt;
    wireCtrl.wireMat.roughness = s.wireEmInt > 0.05 ? 0.19 : 0.24;
    wireCtrl.shackleMat.color.copy(s.shackleColor);
    wireCtrl.shackleMat.emissive.copy(s.shackleEmissive);
    wireCtrl.shackleMat.emissiveIntensity = s.shackleEmInt;
    shadowRig.setAlphas(s.floorShadowAlpha, s.wallShadowAlpha);
    if (targetName) fx.uniforms.uMood.value = targetName === 'carbon' ? 1 : (targetName === 'tunnel' ? 2 : 0);
  }
  function lerpArr3(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
  function applyMood(name, instant) {
    if (!MOODS[name]) name = 'studio';
    const changed = name !== currentMood;
    currentMood = name;
    document.documentElement.setAttribute('data-mood', name);
    if (typeof syncMoodUI === 'function') syncMoodUI(name);
    const m = MOODS[name];
    if (instant || !changed || reduce) {
      moodFrom = moodTo = null; moodPulse = 0; fx.uniforms.uMoodPulse.value = 0;
      moodState = cloneMoodState(m);
      scene.environment = envMgr.getEnv(name);
      shadowRig.setMood(m);
      applyMoodState(moodState, name);
      if (window.__ready) shadowRig.update(camera, currentAng, pendX, pendZ, dropY, true);
      return;
    }
    moodFrom = cloneMoodState(moodState);
    moodTo = cloneMoodState(m);
    moodStartMs = performance.now();
    moodEnvSwapped = false;
    moodPulse = 0.002;
    // Clear previous wake smoothly so new mode starts clean
    ptrEnergy = 0;
    dismissScrollCue(); fluidWakeFrames = Math.min(fluidWakeFrames, 24);
    kickFrame();
  }

  /* ---------- surface-safe paint-finish switcher (600 ms lerp, never recolours baked livery) ---------- */
  const hashFinish = ((location.hash.match(/finish=([a-z]+)/i) || [])[1] || '').toLowerCase();
  const initialFinishId = FINISHES.some((f) => f.id === hashFinish) ? hashFinish : 'gloss';
  let activeFinish = FINISHES.find((f) => f.id === initialFinishId) || FINISHES[0];
  let finishState = {
    paint: { ...activeFinish.paint },
    carbon: { ...activeFinish.carbon }
  };
  let finishFrom = null, finishTo = null, finishStartMs = 0;
  let paintMats = [], carbonMats = [];
  let swapGlitch = 0, swapGlitchStartMs = -1, swapGlitchDur = 220; // short wall-clock glitch envelope
  let introPulseStartMs = -1;
  const triggerSwapGlitch = (durMs) => { swapGlitchDur = durMs || 220; swapGlitchStartMs = performance.now(); swapGlitch = 0.85; };
  const triggerIntroPulse = () => { introPulseStartMs = performance.now(); introPulse = 0; };

  function applyFinishImmediate(state, useWeave) {
    paintMats.forEach((m) => {
      m.metalness = state.paint.metalness;
      m.roughness = state.paint.roughness;
      if (m.isMeshPhysicalMaterial) { m.clearcoat = state.paint.clearcoat; m.clearcoatRoughness = state.paint.clearcoatRoughness; }
      m.envMapIntensity = state.paint.env * CFG.env;
      if (CFG.livery === 'neutral' && weaveTex && useWeave !== undefined) {
        const wantMap = useWeave ? weaveTex.map : null;
        const wantBump = useWeave ? weaveTex.bump : null;
        if (m.map !== wantMap || m.bumpMap !== wantBump) {
          m.map = wantMap; m.bumpMap = wantBump; m.bumpScale = useWeave ? 0.014 : 0;
          if (useWeave) m.color.setHex(0xffffff); else m.color.copy(neutralCol);
          m.needsUpdate = true;
        }
      }
    });
    carbonMats.forEach((m) => {
      m.metalness = state.carbon.metalness;
      m.roughness = state.carbon.roughness;
      if (m.isMeshPhysicalMaterial) { m.clearcoat = state.carbon.clearcoat; m.clearcoatRoughness = state.carbon.clearcoatRoughness; }
      m.envMapIntensity = state.carbon.env * CFG.env;
    });
  }

  function setFinish(id, instant) {
    const f = FINISHES.find((x) => x.id === id);
    if (!f) return;
    activeFinish = f;
    finishLabel.textContent = f.label;
    finishBar.querySelectorAll('.finish-swatch').forEach((btn) => {
      const on = btn.dataset.finish === f.id;
      btn.setAttribute('aria-checked', String(on));
      btn.tabIndex = on ? 0 : -1;
    });
    if (!instant && !reduce) {
      finishFrom = { paint: { ...finishState.paint }, carbon: { ...finishState.carbon } };
      finishTo = { paint: { ...f.paint }, carbon: { ...f.carbon } };
      finishStartMs = performance.now();
      applyFinishImmediate(finishState, Boolean(f.weave));
      triggerSwapGlitch(220);
      try { history.replaceState(null, '', '#finish=' + f.id); } catch (_) {}
      kickFrame();
    } else {
      finishState = { paint: { ...f.paint }, carbon: { ...f.carbon } };
      finishFrom = finishTo = null;
      applyFinishImmediate(finishState, Boolean(f.weave));
      if (!instant) try { history.replaceState(null, '', '#finish=' + f.id); } catch (_) {}
    }
  }

  // Build accessible swatch buttons right inside .finish-bar
  FINISHES.forEach((f) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'finish-swatch';
    btn.dataset.finish = f.id;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-label', `${f.label} finish`);
    btn.setAttribute('aria-checked', String(f.id === activeFinish.id));
    btn.title = f.label;
    btn.style.setProperty('--sw', f.swatch);
    btn.tabIndex = f.id === activeFinish.id ? 0 : -1;
    btn.addEventListener('click', () => { setFinish(f.id, false); markInteract(); });
    finishBar.insertBefore(btn, finishLabel);
  });
  finishLabel.textContent = activeFinish.label;
  finishBar.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const curId = (e.target && e.target.dataset && e.target.dataset.finish) || activeFinish.id;
    const idx = Math.max(0, FINISHES.findIndex((f) => f.id === curId));
    const step = (e.key === 'ArrowRight' || e.key === 'ArrowDown') ? 1 : FINISHES.length - 1;
    const next = FINISHES[(idx + step) % FINISHES.length];
    setFinish(next.id, false);
    const targetBtn = finishBar.querySelector(`[data-finish="${next.id}"]`);
    if (targetBtn) targetBtn.focus();
  });
  window.addEventListener('hashchange', () => {
    const id = ((location.hash.match(/finish=([a-z]+)/i) || [])[1] || '').toLowerCase();
    if (id && FINISHES.some((f) => f.id === id)) setFinish(id, false);
  });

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

  /* ---------- scroll story beats (Lenis 1.1.18 pinned) ---------- */
  let scrollProgress = 0, scrollBlend = 0, inCloseUp = false, activeBeatId = 'hero';
  let lastCaption = '', capSwapTimer = null;
  function getScrollProgress() {
    if (reduce || !storyWrap) return 0;
    const rect = storyWrap.getBoundingClientRect();
    const maxScroll = Math.max(1, storyWrap.offsetHeight - window.innerHeight);
    return clamp(-rect.top / maxScroll, 0, 1);
  }
  function evalBeats(p) {
    let cur = BEATS[0], prev = BEATS[0];
    for (let i = 0; i < BEATS.length; i++) {
      const b = BEATS[i];
      if (p >= b.range[0] && p <= b.range[1]) { cur = b; prev = BEATS[Math.max(0, i - 1)]; break; }
      if (p > b.range[1]) { cur = b; prev = b; }
    }
    const local = clamp((p - cur.range[0]) / Math.max(0.001, cur.range[1] - cur.range[0]), 0, 1);
    const e = sm(0, 0.45, local);
    const cam = {
      x: lerp(prev.cam.x, cur.cam.x, e),
      y: lerp(prev.cam.y, cur.cam.y, e),
      dist: lerp(prev.cam.dist, cur.cam.dist, e),
      fov: lerp(prev.cam.fov, cur.cam.fov, e)
    };
    const tVal = lerp(cur.t[0], cur.t[1], local);
    let ang = null;
    if (cur.angleDeg !== null) {
      const fromAng = prev.angleDeg !== null ? (prev.angleDeg * PI / 180) : timeline(prev.t[1]).angle;
      ang = lerp(fromAng, cur.angleDeg * PI / 180, e);
    }
    const fxTarget = lerp(prev.fx, cur.fx, e);
    return { cur, cam, tVal, ang, fxTarget };
  }
  function setCaption(beat) {
    if (beat.id === activeBeatId && lastCaption === beat.caption) return;
    activeBeatId = beat.id;
    if (beat.caption !== lastCaption) {
      lastCaption = beat.caption;
      clearTimeout(capSwapTimer);
      beatCap.classList.add('swap');
      capSwapTimer = setTimeout(() => {
        if (beat.isHero) {
          beatText.classList.add('hero-words');
          buildHeroWords(beat.caption);
          beatCap.classList.add('hero-lead');
          if (heroRevealed || reduce) beatCap.classList.add('hero-shown');
        } else {
          beatText.classList.remove('hero-words');
          beatText.textContent = beat.caption;
          beatCap.classList.remove('hero-lead');
        }
        beatCta.hidden = !(beat.showCta && CFG.CONTACT_URL);
        beatCap.classList.remove('swap');
      }, 140);
    }
  }

  function syncStageVisibility() {
    const r = stage.getBoundingClientRect();
    const vis = r.bottom > 2 && r.top < window.innerHeight - 2;
    if (vis && !stageInView) { stageInView = true; kickFrame(); }
    else if (!vis && stageInView) { stageInView = false; frameRunning = false; }
  }
  let lenis = null;
  if (!reduce && fixedT === null) {
    import('https://cdn.jsdelivr.net/npm/lenis@1.1.18/dist/lenis.mjs').then(({ default: Lenis }) => {
      lenis = new Lenis({ smoothWheel: true, syncTouch: false, lerp: 0.095 });
      const onScroll = () => { scrollProgress = getScrollProgress(); if (scrollProgress > 0.004) dismissScrollCue(); syncStageVisibility(); kickFrame(); };
      lenis.on('scroll', onScroll);
      // Dedicated tiny rAF loop so Lenis NEVER deadlocks when the sticky 3D stage scrolls out of view!
      const lenisLoop = (ts) => { lenis.raf(ts); requestAnimationFrame(lenisLoop); };
      requestAnimationFrame(lenisLoop);
    }).catch(() => {});
    window.addEventListener('scroll', () => { scrollProgress = getScrollProgress(); if (scrollProgress > 0.004) dismissScrollCue(); syncStageVisibility(); kickFrame(); }, { passive: true });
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
    if (rtAuraSil) { rtAuraSil.dispose(); rtAuraSil = null; }
    if (rtAuraTmp) { rtAuraTmp.dispose(); rtAuraTmp = null; }
    if (rtAuraBlur) { rtAuraBlur.dispose(); rtAuraBlur = null; }
    if (rtAura) { rtAura.dispose(); rtAura = null; }
    const msaa = isLowEnd ? 0 : (dpr > 1.25 ? 2 : 4);
    rtColor = makeRT(W, H, msaa); rtMask = makeRT(W, H, 0);
    if (auraAvailable && auraMat) {
      const aw = Math.max(2, W >> 1), ah = Math.max(2, H >> 1);
      const bw = Math.max(2, W >> 2), bh = Math.max(2, H >> 2);
      rtAuraSil = new THREE.WebGLRenderTarget(aw, ah, {
        minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat, type: THREE.UnsignedByteType, depthBuffer: true, stencilBuffer: false
      });
      rtAuraTmp = new THREE.WebGLRenderTarget(bw, bh, {
        minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat, type: THREE.UnsignedByteType, depthBuffer: false, stencilBuffer: false
      });
      rtAuraBlur = new THREE.WebGLRenderTarget(bw, bh, {
        minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat, type: THREE.UnsignedByteType, depthBuffer: false, stencilBuffer: false
      });
      rtAura = new THREE.WebGLRenderTarget(aw, ah, {
        minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat, type: THREE.UnsignedByteType, depthBuffer: false, stencilBuffer: false
      });
      auraMat.uniforms.uRes.value.set(aw, ah);
    }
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
    const sw = W / K, sh = 900, pad = 12;
    const boxOp = S.box * (boxMix === undefined ? 1 : boxMix) * 0.68;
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
    hudRead.style.left = Math.max(10, l - 2.4) + '%';
    hudRead.style.top = (tp + h * (S.phaseB ? 0.56 : 0.30)) + '%';
    hudRead.style.opacity = boxOp > 0.3 ? 0.85 : 0;
    const fn = activeFinish.label.toUpperCase();
    const txt = S.phaseB
      ? `${modeLabel} · ${fn}\nFRAME ${msEma.toFixed(1)} MS\nANGLE ${angleDeg} DEG`
      : `${modeLabel}  ${fpsEma.toFixed(0)} FPS\nFINISH ${fn}\nSCALE ${scale.toFixed(2)}`;
    if (txt !== lastHud) { hudRead.textContent = txt; lastHud = txt; }
    hudLines.setAttribute('viewBox', '0 0 100 100');
    const a = S.seed * 7, x0 = l, y0 = tp, x1 = l + w;
    hudLines.innerHTML = boxOp > 0.5
      ? `<line x1="${x0}" y1="${y0}" x2="${x0 + w * (0.55 + 0.1 * Math.sin(a))}" y2="${y0 + h * 0.72}"/><line x1="${x1}" y1="${y0 + h * 0.05}" x2="${x0 + w * 0.35}" y2="${tp + h - h * 0.02}"/>`
      : '';
    hudLines.style.opacity = boxOp;
  }

  /* ---------- interaction, taut physics, drop-in, streaming tiers ---------- */
  let currentModelRoot = null, savedPlacement = null;
  let proxyReady = false, fullReady = false, fullLoading = false, introPulse = -1;
  let targetOffset = 0, offset = 0, vel = 0, dragging = false, lastX = 0, lastY = 0, lastInteract = -99;
  let ptrHasPos = false, ptrUvX = -10, ptrUvY = -10, ptrPrevUvX = -10, ptrPrevUvY = -10;
  let ptrVelX = 0, ptrVelY = 0, ptrEnergy = 0, ptrX = -1000, ptrY = -1000, fluidWakeFrames = 0;
  let loopT = 0, loopRate = 1, fxMix = 1, hasInteracted = false, currentAng = 0;
  let pendX = 0, pendXVel = 0, pendZ = 0, pendZVel = 0, cableRing = 0, cableRingVel = 0;
  let loupeToggle = false, loupeKey = false, loupeMix = 0;
  let frameRunning = false, pageVisible = !document.hidden, stageInView = true, contextLost = false, pinchDist = 0;
  let activeView = null;

  let dropActive = false, dropStartMs = -1, dropElapsed = 0, dropY = 0, dropStart = 5.2, dropCaught = false, dropYaw = 0, chromeShown = true;
  const DROP_W0 = ENTRANCE.dropW0, DROP_ZETA = ENTRANCE.dropZeta, DROP_DUR = ENTRANCE.dropDurSec;
  const DROP_WD = DROP_W0 * Math.sqrt(1 - DROP_ZETA * DROP_ZETA), DROP_DECAY = DROP_ZETA * DROP_W0;
  const dropCurve = (t) => Math.exp(-DROP_DECAY * t) * (Math.cos(DROP_WD * t) + (DROP_DECAY / DROP_WD) * Math.sin(DROP_WD * t)) * (1 - sm(DROP_DUR * 0.78, DROP_DUR, t));
  function computeDropStart() {
    const viewD = Math.max(camD, defaultCamDist(), CFG.camDist);
    const halfViewH = viewD * Math.tan((camera.fov * PI / 180) * 0.5);
    return Math.max(5.2, Math.abs(defaultCamY()) + halfViewH + L * 0.5 + 0.85);
  }
  function startDrop(isInitial) {
    dropStart = computeDropStart();
    dropActive = true; dropStartMs = performance.now(); dropElapsed = 0; dropY = dropStart; dropCaught = false; dropYaw = ENTRANCE.dropYawRad; chromeShown = false;
    entActive = Boolean(isInitial); entBoxFired = false; entHeroFired = false;
    fxMix = 0; loopRate = 0; loopT = 0.5;
    pendX = 0; pendXVel = 0; pendZ = 0; pendZVel = 0; cableRing = 0; cableRingVel = 0;
    stage.classList.add('dropping');
    wireCtrl.setCeilHeight(L / 2 + dropStart + 1.8);
    kickFrame();
  }
  function stepDrop() {
    if (!dropActive) return;
    // Wall-clock elapsed time keeps the drop silky at exact real-world speed even if a phone drops frames
    dropElapsed = Math.max(0, (performance.now() - dropStartMs) / 1000);
    const f = dropCurve(Math.min(dropElapsed, DROP_DUR)), fPos = Math.max(0, f);
    dropY = dropStart * f; dropYaw = ENTRANCE.dropYawRad * Math.pow(fPos, 0.85);
    pendX = Math.sin(dropElapsed * 2.8) * ENTRANCE.swayAmpRad * fPos * (1 - Math.exp(-3.2 * dropElapsed));
    pendZ = Math.sin(dropElapsed * 2.0 + 0.4) * 0.008 * fPos;
    const em = dropElapsed * 1000;
    if (!chromeShown && fPos < 0.22) { chromeShown = true; stage.classList.remove('dropping'); }
    if (entActive && !entHeroFired && em >= ENTRANCE.heroRevealMs) { entHeroFired = true; revealHero(false); }
    if (entActive && !entBoxFired && em >= ENTRANCE.boxDrawMs) { entBoxFired = true; fireDockPulse(); }
    if (!dropCaught && dropElapsed >= DROP_DUR * 0.52) { dropCaught = true; cableRingVel += 0.055; }
    if (dropElapsed >= DROP_DUR) {
      dropActive = false; entActive = false; dropY = 0; dropYaw = 0;
      if (!chromeShown) { chromeShown = true; stage.classList.remove('dropping'); }
      if (!heroRevealed) revealHero(false);
    }
  }

  function kickFrame() {
    if (!frameRunning && window.__ready && pageVisible && stageInView && !contextLost) {
      frameRunning = true; lastFrame = performance.now(); requestAnimationFrame(frame);
    }
  }
  function markInteract() {
    hasInteracted = true; lastInteract = nowSec();
    stage.classList.add('interacted');
    kickFrame();
  }
  function stageUv(e) {
    const r = stage.getBoundingClientRect();
    return {
      u: clamp((e.clientX - r.left) / Math.max(1, r.width), 0, 1),
      v: clamp(1 - (e.clientY - r.top) / Math.max(1, r.height), 0, 1),
      x: (e.clientX - r.left) / Math.max(1, r.width) * (W / K),
      y: (e.clientY - r.top) / Math.max(1, r.height) * 900
    };
  }

  /* ---------- ported nav-reference dock: damped spring, reusable createSegment, measurement-based compact ---------- */
  const DOCK_VIEWS = [
    { id: 'side', label: 'Side', roll: 90 },
    { id: '34', label: '\u00be', roll: 45 },
    { id: 'roof', label: 'Roof', roll: 0 },
    { id: 'nose', label: 'Nose', roll: -28 }
  ];
  const DOCK_EXTRAS = [
    { id: 'studio', label: 'Studio' },
    { id: 'carbon', label: 'Night' }, // renamed from "Carbon" to avoid collision with the "Carbon" paint finish
    { id: 'tunnel', label: 'Tunnel' }
  ];
  const SPRING_W0 = 11, SPRING_Z = 0.74;
  function springEval(w0, z, t) {
    const wd = w0 * Math.sqrt(1 - z * z);
    return 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + (z * w0 / wd) * Math.sin(wd * t));
  }
  function sampleSpring(w0, z) {
    let T = 0.2;
    for (; T < 2; T += 0.01) {
      let ok = true;
      for (let s = T; s < T + 0.15; s += 0.01) if (Math.abs(1 - springEval(w0, z, s)) > 0.002) { ok = false; break; }
      if (ok) break;
    }
    const n = 44, pts = [];
    for (let i = 0; i <= n; i++) pts.push(+springEval(w0, z, T * i / n).toFixed(4));
    pts[n] = 1;
    return { ms: Math.round(T * 1000), sec: T, css: 'linear(' + pts.join(', ') + ')' };
  }
  let DOCK_SPRING = null;
  try {
    if (!reduce && window.CSS && CSS.supports('transition-timing-function', 'linear(0, 1)')) {
      DOCK_SPRING = sampleSpring(SPRING_W0, SPRING_Z);
      document.documentElement.style.setProperty('--dock-ease', DOCK_SPRING.css);
      document.documentElement.style.setProperty('--dock-dur', DOCK_SPRING.ms + 'ms');
    }
  } catch (_) {}
  const SPRING_MS = DOCK_SPRING ? DOCK_SPRING.ms : 520;
  const SPRING_SEC = DOCK_SPRING ? DOCK_SPRING.sec : 0.52;

  const dockEl = document.getElementById('dock');
  const dockWrap = document.getElementById('dockWrap');
  const dockPulse = document.getElementById('dockPulse');
  const dockDial = document.getElementById('dockDial');
  const dockNeedle = document.getElementById('dockNeedle');
  const dockChip = document.getElementById('dockChip');
  const btnLayers = document.getElementById('btnLayers');
  const extrasPop = document.getElementById('extrasPop');
  const hintEl = document.getElementById('hint');
  const measureCtx = document.createElement('canvas').getContext('2d');

  function fireDockPulse() {
    if (!dockPulse) return;
    dockPulse.classList.remove('go'); void dockPulse.offsetWidth; dockPulse.classList.add('go');
  }

  // Reusable segmented control (used for views, inline extras, and compact extras popover)
  function createSegment(rootEl, items, opts, onChange) {
    const badgeStart = opts.badgeStart || 1;
    const hideBadges = Boolean(opts.hideBadges);
    const tabHTML = (it, i, clone) => (
      '<' + (clone ? 'span' : `button type="button" role="radio" aria-checked="false" tabindex="-1" data-i="${i}"`) +
      ' class="tab"' + (clone ? ' aria-hidden="true"' : '') + '>' +
      `<span class="lb">${it.label}</span>` +
      (hideBadges ? '' : `<span class="bd">${badgeStart + i}</span>`) +
      '</' + (clone ? 'span' : 'button') + '>'
    );
    rootEl.innerHTML =
      `<div class="row base">${items.map((it, i) => tabHTML(it, i, false)).join('')}</div>` +
      `<div class="ind" aria-hidden="true"><div class="ind-in"><div class="row">${items.map((it, i) => tabHTML(it, i, true)).join('')}</div></div></div>`;
    const rowBase = rootEl.querySelector('.row.base');
    const rowClone = rootEl.querySelector('.ind .row');
    const ind = rootEl.querySelector('.ind');
    const indIn = rootEl.querySelector('.ind-in');
    const tabs = Array.prototype.slice.call(rowBase.children);
    const clones = Array.prototype.slice.call(rowClone.children);
    let activeIdx = 0, textW = items.map(() => 24);

    function measure(compactFont) {
      const cs = getComputedStyle(tabs[0]);
      const sz = compactFont ? '13px' : '14px';
      measureCtx.font = `${cs.fontWeight} ${sz} ${cs.fontFamily}`;
      textW = items.map((it) => Math.ceil(measureCtx.measureText(it.label).width));
    }
    function getNaturalWidth() {
      // Natural desktop width (always measure with 14px + 18px pad + one active badge 30px)
      const cs = getComputedStyle(tabs[0]);
      measureCtx.font = `${cs.fontWeight} 14px ${cs.fontFamily}`;
      const base = items.reduce((sum, it) => sum + Math.ceil(measureCtx.measureText(it.label).width) + 36, 0);
      return base + (hideBadges ? 0 : 30);
    }
    function layout(compact) {
      const pad = compact ? 12 : 18;
      const badge = (compact || hideBadges) ? 0 : 30;
      let x = 0;
      const ws = items.map((_, i) => textW[i] + pad * 2 + (i === activeIdx ? badge : 0));
      ws.forEach((w, i) => {
        tabs[i].style.width = w + 'px'; clones[i].style.width = w + 'px';
        if (i < activeIdx) x += w;
      });
      const total = ws.reduce((a, b) => a + b, 0);
      ind.style.width = ws[activeIdx] + 'px';
      ind.style.transform = `translateX(${x}px)`;
      indIn.style.width = total + 'px';
      indIn.style.transform = `translateX(${-x}px)`;
    }
    function paint() {
      tabs.forEach((t, i) => {
        const on = i === activeIdx;
        t.classList.toggle('on', on); clones[i].classList.toggle('on', on);
        t.setAttribute('aria-checked', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
      });
    }
    function setActive(i, silent) {
      if (i < 0 || i >= items.length) return;
      activeIdx = i; paint();
      layout(Boolean(opts.forceCompact) || dockEl.classList.contains('compact'));
      if (!silent && onChange) onChange(items[i], i);
    }
    rowBase.addEventListener('click', (e) => {
      const b = e.target.closest('.tab'); if (!b) return;
      const idx = +b.getAttribute('data-i');
      if (idx === activeIdx && !opts.allowReselect) return;
      setActive(idx, false);
    });
    rowBase.addEventListener('keydown', (e) => {
      const k = e.key, n = items.length;
      let to = null;
      if (k === 'ArrowRight' || k === 'ArrowDown') to = (activeIdx + 1) % n;
      if (k === 'ArrowLeft' || k === 'ArrowUp') to = (activeIdx + n - 1) % n;
      if (to !== null) { e.preventDefault(); e.stopPropagation(); setActive(to, false); tabs[to].focus(); }
    });
    rootEl.addEventListener('pointerdown', () => rootEl.classList.add('press'));
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => rootEl.addEventListener(ev, () => rootEl.classList.remove('press')));
    paint();
    return { el: rootEl, tabs, measure, layout, setActive, getActive: () => activeIdx, getNaturalWidth };
  }

  const VIEW_PRESETS = {
    side: { angle: PI / 2, cam: CFG.camDist, pan: CFG.camY },
    '34': { angle: PI / 4, cam: 12.6, pan: CFG.camY },
    roof: { angle: 0, cam: CFG.camDist, pan: CFG.camY },
    nose: { angle: 0, cam: 5.0, pan: 1.05 }
  };
  let camTween = null, detailOn = false, detailPrevD = null, detailPrevY = null;
  let extrasOpen = false, extrasCloseTimer = null;
  const chipTextW = { a: 0, b: 0 };

  function startCamTween(toOff, toD, toY, toX) {
    if (reduce) {
      camTween = null;
      targetOffset = offset = toOff; targetCamD = camD = toD; targetCamY = camYNow = toY; targetCamX = camXNow = toX;
      return;
    }
    camTween = {
      startMs: performance.now(),
      fromOff: offset, toOff, fromD: camD, toD, fromY: camYNow, toY, fromX: camXNow, toX
    };
    targetOffset = toOff; targetCamD = toD; targetCamY = toY; targetCamX = toX;
  }

  function setNeedle(deg) {
    dockEl.style.setProperty('--roll', deg + 'deg');
    dockNeedle.style.setProperty('--roll', deg + 'deg');
  }

  const viewsSeg = createSegment(document.getElementById('viewsSeg'), DOCK_VIEWS, { badgeStart: 1, allowReselect: true }, (item) => {
    goView(item.id, false);
  });
  const handleExtraSelect = (item) => {
    applyMood(item.id);
    fireDockPulse();
    markInteract();
  };
  const extrasSeg = createSegment(document.getElementById('extrasSeg'), DOCK_EXTRAS, { badgeStart: 5 }, handleExtraSelect);
  const extrasPopSeg = createSegment(document.getElementById('extrasPopSeg'), DOCK_EXTRAS, { badgeStart: 5, hideBadges: true, forceCompact: true }, (item) => {
    handleExtraSelect(item);
    clearTimeout(extrasCloseTimer);
    extrasCloseTimer = setTimeout(() => setExtrasOpen(false, false), SPRING_MS + 40);
  });

  function syncMoodUI(name) {
    const idx = DOCK_EXTRAS.findIndex((x) => x.id === name);
    if (idx >= 0) { extrasSeg.setActive(idx, true); extrasPopSeg.setActive(idx, true); }
  }
  function measureDock() {
    const compact = dockEl.classList.contains('compact');
    viewsSeg.measure(compact); extrasSeg.measure(compact); extrasPopSeg.measure(true);
    const cc = getComputedStyle(dockChip);
    measureCtx.font = `${cc.fontWeight} 14px ${cc.fontFamily}`;
    chipTextW.a = Math.ceil(measureCtx.measureText('Detail').width);
    chipTextW.b = Math.ceil(measureCtx.measureText('Close').width);
  }
  function layoutDock() {
    // Measurement-based compact switch (never a fixed breakpoint)
    const avail = Math.max(200, stage.clientWidth - 24);
    const naturalW = 12 + 40 + 6 + viewsSeg.getNaturalWidth() + 6 + 1 + 6 + extrasSeg.getNaturalWidth() + 6 + (16 + 14 + 8 + Math.max(chipTextW.a, chipTextW.b) + 16);
    const shortLandTight = stage.clientHeight <= 460 && naturalW > (avail - 240);
    const compact = naturalW > avail || shortLandTight;
    dockEl.classList.toggle('compact', compact);
    viewsSeg.measure(compact); extrasSeg.measure(compact); extrasPopSeg.measure(true);
    viewsSeg.layout(compact); extrasSeg.layout(compact); extrasPopSeg.layout(true);
    if (!compact) {
      dockChip.style.width = (16 + 14 + 8 + (detailOn ? chipTextW.b : chipTextW.a) + 16) + 'px';
      if (extrasOpen) setExtrasOpen(false, false);
    } else {
      dockChip.style.width = '';
    }
  }
  function noAnimRun(fn) {
    dockEl.classList.add('no-anim'); extrasPop.classList.add('no-anim');
    fn();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      dockEl.classList.remove('no-anim'); extrasPop.classList.remove('no-anim');
    }));
  }

  function setExtrasOpen(open, restoreFocus) {
    extrasOpen = open;
    clearTimeout(extrasCloseTimer);
    btnLayers.setAttribute('aria-expanded', String(open));
    extrasPop.classList.toggle('open', open);
    extrasPop.setAttribute('aria-hidden', String(!open));
    if (open) { extrasPopSeg.layout(true); wakeDock(); }
    else if (restoreFocus) btnLayers.focus();
  }
  btnLayers.addEventListener('click', (e) => { e.stopPropagation(); setExtrasOpen(!extrasOpen, false); });
  document.addEventListener('pointerdown', (e) => {
    if (extrasOpen && !extrasPop.contains(e.target) && !btnLayers.contains(e.target)) setExtrasOpen(false, false);
  });

  function setDetail(on) {
    if (on === detailOn) return;
    detailOn = on;
    dockChip.setAttribute('aria-pressed', String(on));
    stage.setAttribute('data-detail', on ? 'on' : 'off');
    loupeToggle = on;
    if (on) {
      detailPrevD = camD; detailPrevY = camYNow;
      ptrX = (W / K) * 0.5; ptrY = 430;
      const targetD = (!fullReady && !overrideFile) ? Math.max(10.8, 5.8) : 5.8;
      startCamTween(offset, targetD, camYNow, camXNow);
    } else {
      const backD = detailPrevD !== null ? detailPrevD : defaultCamDist();
      const backY = detailPrevY !== null ? detailPrevY : defaultCamY();
      startCamTween(offset, backD, backY, 0);
    }
    layoutDock();
    markInteract();
  }
  dockChip.addEventListener('click', () => setDetail(!detailOn));

  function scrollStageToTop() {
    if (window.scrollY <= 4) return;
    const rect = storyWrap ? storyWrap.getBoundingClientRect() : null;
    const insideSticky = rect && rect.bottom >= window.innerHeight - 2;
    if (insideSticky) {
      if (lenis) lenis.scrollTo(0, { immediate: true });
      else window.scrollTo(0, 0);
      scrollProgress = 0; scrollBlend = 0;
    } else {
      if (lenis) lenis.scrollTo(0);
      else window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }
  function cancelDropAndEntrance() {
    if (dropActive || entActive) {
      dropActive = false; entActive = false; dropY = 0; dropYaw = 0;
      chromeShown = true; stage.classList.remove('dropping');
      if (!heroRevealed) revealHero(true);
    }
  }
  function replayFromDock() {
    const r = DOCK_VIEWS[viewsSeg.getActive()].roll;
    try {
      dockNeedle.animate(
        [{ rotate: r + 'deg' }, { rotate: (r + 360) + 'deg' }],
        { duration: reduce ? 1 : SPRING_MS * 1.5, easing: DOCK_SPRING ? DOCK_SPRING.css : 'cubic-bezier(.2,.8,.2,1)' }
      );
    } catch (_) {}
    scrollStageToTop();
    camTween = null; activeView = null; setViewBtn(null);
    targetOffset = 0; offset = 0; vel = 0;
    targetCamD = defaultCamDist(); targetCamY = defaultCamY(); targetCamX = 0;
    if (detailOn) { detailOn = false; loupeToggle = false; dockChip.setAttribute('aria-pressed', 'false'); stage.setAttribute('data-detail', 'off'); layoutDock(); }
    hasInteracted = false; fireDockPulse(); startDrop();
  }
  dockDial.addEventListener('click', replayFromDock);

  function goView(name, skipIdleMark) {
    const baseLoopAng = timeline(fixedT !== null ? fixedT : loopT).angle;
    if (name === 'reset') {
      activeView = null; vel = 0;
      scrollStageToTop();
      startCamTween(0, defaultCamDist(), defaultCamY(), 0);
      setViewBtn(null);
      if (detailOn) { detailOn = false; loupeToggle = false; dockChip.setAttribute('aria-pressed', 'false'); stage.setAttribute('data-detail', 'off'); layoutDock(); }
      if (!skipIdleMark) { fireDockPulse(); markInteract(); }
      return;
    }
    const v = VIEW_PRESETS[name]; if (!v) return;
    const vIdx = DOCK_VIEWS.findIndex((d) => d.id === name);
    activeView = name; vel = 0;
    if (!skipIdleMark) scrollStageToTop();
    cancelDropAndEntrance();
    if (vIdx >= 0) { viewsSeg.setActive(vIdx, true); setNeedle(DOCK_VIEWS[vIdx].roll); }
    if (skipIdleMark) {
      targetOffset = offset = v.angle - baseLoopAng;
      targetCamD = camD = v.cam; targetCamY = camYNow = v.pan; targetCamX = camXNow = 0;
    } else {
      startCamTween(v.angle - baseLoopAng, v.cam, v.pan, 0);
      fireDockPulse();
      triggerSwapGlitch(180); // 180 ms short glitch burst, never replays intro
      markInteract();
    }
  }
  function setViewBtn(name) {
    const idx = DOCK_VIEWS.findIndex((d) => d.id === name);
    if (idx >= 0) { viewsSeg.setActive(idx, true); setNeedle(DOCK_VIEWS[idx].roll); }
  }

  // Idle fade after 3.6 s (never fades while hovered, focused, or extras pill open)
  let dockIdleT = null;
  function wakeDock() {
    dockEl.classList.remove('idle');
    clearTimeout(dockIdleT);
    dockIdleT = setTimeout(() => {
      if (!dockEl.matches(':hover') && !dockEl.contains(document.activeElement) && !extrasOpen) dockEl.classList.add('idle');
    }, 3600);
  }
  ['pointermove', 'pointerdown', 'keydown', 'touchstart', 'focusin'].forEach((ev) => document.addEventListener(ev, wakeDock, { passive: true }));

  // Play smooth overhead drop-in on every normal load (skip for reduced motion, ?t=, ?view=, or ?angle=)
  const playEntrance = !reduce && fixedT === null && !params.has('view') && !params.has('angle');
  let entActive = false, entBoxFired = false, entHeroFired = false;
  const setLoadHair = (p) => { if (loadHairline) loadHairline.style.setProperty('--lp', String(clamp(p, 0.05, 1))); };
  const hideLoadHair = () => { if (loadHairline) { setLoadHair(1); loadHairline.classList.add('done'); } };
  if (fixedT !== null || reduce) hideLoadHair();

  // First-visit-only hint line (gated so Task 3 entrance triggers it after dock lands)
  function showHintIfFirstVisit() {
    try {
      if (!localStorage.getItem('f1bk_hint_seen') && hintEl) {
        hintEl.classList.remove('gone');
        localStorage.setItem('f1bk_hint_seen', '1');
        setTimeout(() => hintEl.classList.add('gone'), 7000);
      }
    } catch (_) {}
  }
  if (!playEntrance) {
    dockEl.classList.add('skip-in');
    showHintIfFirstVisit();
  } else {
    stage.classList.add('dropping');
    document.documentElement.style.setProperty('--dock-in-delay', ENTRANCE.dockDelayMs + 'ms');
  }

  // Init measurement, font-load re-measure, and resize re-measure
  setNeedle(DOCK_VIEWS[0].roll);
  syncMoodUI(currentMood);
  noAnimRun(() => { measureDock(); layoutDock(); });
  wakeDock();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => noAnimRun(() => { measureDock(); layoutDock(); }));
  if (window.ResizeObserver) new ResizeObserver(() => noAnimRun(() => { measureDock(); layoutDock(); })).observe(stage);

  // Double-click empty stage resets view
  stage.addEventListener('dblclick', (e) => {
    if (e.target.closest('.dock-wrap, .finish-bar, .beat-cta, .aura-chip, .hs')) return;
    goView('reset');
  });

  stage.addEventListener('pointerenter', (e) => {
    const pt = stageUv(e); ptrHasPos = true;
    ptrUvX = ptrPrevUvX = pt.u; ptrUvY = ptrPrevUvY = pt.v; ptrX = pt.x; ptrY = pt.y;
  });
  stage.addEventListener('pointerleave', () => { ptrHasPos = false; });
  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.dock-wrap, .finish-bar, .beat-cta, .aura-chip, .hs')) return;
    camTween = null;
    const pt = stageUv(e); dragging = true; lastX = e.clientX; lastY = e.clientY; vel = 0;
    ptrHasPos = true; ptrUvX = ptrPrevUvX = pt.u; ptrUvY = ptrPrevUvY = pt.v; ptrX = pt.x; ptrY = pt.y;
    ptrEnergy = 0;
    dismissScrollCue();
    cancelDropAndEntrance();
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
    if (spd > 0.0004 && !dropActive && !dragging) {
      ptrEnergy = Math.min(1, Math.max(ptrEnergy, 0.52 + spd * 18));
      fluidWakeFrames = 160;
      if (Math.abs(pt.u - 0.5) < clamp(0.26 * (H / W), 0.10, 0.32)) {
        pendXVel += clamp(du * 0.45, -0.035, 0.035); pendZVel += clamp(-dv * 0.16, -0.012, 0.012);
      }
    }
    if (!e.target.closest('.dock-wrap, .finish-bar, .beat-cta, .aura-chip, .hs')) markInteract();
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
  const endDrag = () => { dragging = false; stage.classList.remove('dragging'); if (hasInteracted) lastInteract = nowSec(); };
  stage.addEventListener('pointerup', endDrag); stage.addEventListener('pointercancel', endDrag);
  stage.addEventListener('wheel', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) {
      e.preventDefault(); camTween = null; targetCamD = clamp(targetCamD + e.deltaY * 0.012, CAM_MIN, CAM_MAX);
      if (targetCamD > 11.2) targetCamY += (defaultCamY() - targetCamY) * 0.25;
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
      camTween = null; targetCamD = clamp(targetCamD - (nd - pinchDist) * 0.035, CAM_MIN, CAM_MAX);
      pinchDist = nd; markInteract();
    }
  }, { passive: true });
  stage.addEventListener('touchend', () => { pinchDist = 0; }, { passive: true });
  window.addEventListener('keydown', (e) => {
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/i.test(t.tagName))) return;
    if (e.key === 'Escape') {
      if (extrasOpen) { e.preventDefault(); setExtrasOpen(false, true); return; }
      const openHs = document.querySelectorAll('.hs.open');
      if (openHs.length) {
        openHs.forEach((el) => { el.classList.remove('open'); const d = el.querySelector('.hs-dot'); if (d) d.setAttribute('aria-expanded', 'false'); });
        return;
      }
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const lk = e.key.toLowerCase();
    if (lk >= '1' && lk <= '4') { goView(DOCK_VIEWS[+lk - 1].id, false); return; }
    if (lk >= '5' && lk <= '7') {
      const ex = DOCK_EXTRAS[+lk - 5];
      extrasSeg.setActive(+lk - 5, true); extrasPopSeg.setActive(+lk - 5, true);
      handleExtraSelect(ex); return;
    }
    if (lk === AURA.trigger.toLowerCase()) { toggleAura(); return; }
    if (lk === 'd') { setDetail(!detailOn); return; }
    if (lk === 'r') { replayFromDock(); return; }
    if (e.key === '0') { goView('reset'); return; }
    if (e.key === '+' || e.key === '=') { camTween = null; targetCamD = clamp(targetCamD - 2.0, CAM_MIN, CAM_MAX); markInteract(); return; }
    if (e.key === '-' || e.key === '_') { camTween = null; targetCamD = clamp(targetCamD + 2.0, CAM_MIN, CAM_MAX); if (targetCamD > 10.5) targetCamY = defaultCamY(); markInteract(); return; }
    if (t && t.closest && t.closest('.finish-bar, .dock-wrap')) return;
    if (e.key === 'ArrowLeft') { camTween = null; targetOffset -= 0.22; vel = -0.02; pendXVel -= 0.045; setViewBtn(null); markInteract(); }
    if (e.key === 'ArrowRight') { camTween = null; targetOffset += 0.22; vel = 0.02; pendXVel += 0.045; setViewBtn(null); markInteract(); }
    if (e.key === 'ArrowUp' && targetCamD < 11.5) { e.preventDefault(); camTween = null; targetCamY = clamp(targetCamY + 0.25, -1.85, 1.85); markInteract(); }
    if (e.key === 'ArrowDown' && targetCamD < 11.5) { e.preventDefault(); camTween = null; targetCamY = clamp(targetCamY - 0.25, -1.85, 1.85); markInteract(); }
    if (e.key === ' ') {
      if (document.activeElement && document.activeElement.tagName === 'BUTTON') return;
      e.preventDefault(); loupeKey = true; if (ptrX < 0) { ptrX = (W / K) * 0.5; ptrY = 450; } markInteract();
    }
  });
  window.addEventListener('keyup', (e) => { if (e.key === ' ') loupeKey = false; });

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); contextLost = true; frameRunning = false;
    fallbackEl.textContent = 'WebGL context paused. Waiting to restore…'; fallbackEl.style.display = 'grid';
  });
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false; fallbackEl.style.display = 'none'; resize(); applyMood(currentMood); kickFrame();
  });
  document.addEventListener('visibilitychange', () => { pageVisible = !document.hidden; if (pageVisible) kickFrame(); else frameRunning = false; });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((es) => { stageInView = es[0].isIntersecting; if (stageInView) kickFrame(); else frameRunning = false; }, { threshold: 0.02 }).observe(stage);
  }

  /* ---------- obstacle-aware fluid sim ---------- */
  function stepFluid(dt, obsTex, obsOn) {
    if (!fluidClear && ptrEnergy === 0 && fluidWakeFrames === 0) return;
    const advU = fluidAdvectMat.uniforms;
    if (fluidClear) {
      advU.uInit.value = 1; fluidMesh.material = fluidAdvectMat;
      renderer.setRenderTarget(rtFluidA); renderer.render(fluidScene, fsCam);
      renderer.setRenderTarget(rtFluidB); renderer.render(fluidScene, fsCam);
      if (hasFloatRT) {
        renderer.setClearColor(0x000000, 0);
        renderer.setRenderTarget(rtDiv); renderer.clear();
        renderer.setRenderTarget(rtPA); renderer.clear();
        renderer.setRenderTarget(rtPB); renderer.clear();
      }
      renderer.setRenderTarget(null); advU.uInit.value = 0; fluidClear = false;
    }
    advU.tPrev.value = rtFluidA.texture; advU.tObs.value = obsTex; advU.uObsEnabled.value = obsOn ? 1 : 0;
    advU.uDt.value = dt; advU.uPrevPtr.value.set(ptrPrevUvX, ptrPrevUvY); advU.uPtr.value.set(ptrUvX, ptrUvY);
    advU.uPtrVel.value.set(ptrVelX, ptrVelY); advU.uPtrActive.value = ptrEnergy;
    fluidMesh.material = fluidAdvectMat; renderer.setRenderTarget(rtFluidB); renderer.render(fluidScene, fsCam);
    let tmp = rtFluidA; rtFluidA = rtFluidB; rtFluidB = tmp;
    if (JACOBI_ITERS > 0 && obsOn) {
      fluidDivMat.uniforms.tVel.value = rtFluidA.texture; fluidDivMat.uniforms.tObs.value = obsTex; fluidDivMat.uniforms.uObsEnabled.value = 1;
      fluidMesh.material = fluidDivMat; renderer.setRenderTarget(rtDiv); renderer.render(fluidScene, fsCam);
      fluidMesh.material = fluidJacobiMat; fluidJacobiMat.uniforms.tDiv.value = rtDiv.texture;
      for (let i = 0; i < JACOBI_ITERS; i++) {
        fluidJacobiMat.uniforms.tP.value = rtPA.texture; renderer.setRenderTarget(rtPB); renderer.render(fluidScene, fsCam);
        tmp = rtPA; rtPA = rtPB; rtPB = tmp;
      }
      fluidGradMat.uniforms.tVel.value = rtFluidA.texture; fluidGradMat.uniforms.tP.value = rtPA.texture;
      fluidGradMat.uniforms.tObs.value = obsTex; fluidGradMat.uniforms.uObsEnabled.value = 1;
      fluidMesh.material = fluidGradMat; renderer.setRenderTarget(rtFluidB); renderer.render(fluidScene, fsCam);
      tmp = rtFluidA; rtFluidA = rtFluidB; rtFluidB = tmp;
    }
    renderer.setRenderTarget(null);
    ptrPrevUvX = ptrUvX; ptrPrevUvY = ptrUvY;
    const damp = Math.pow(0.84, dt * 60); ptrVelX *= damp; ptrVelY *= damp;
    ptrEnergy *= Math.pow(0.82, dt * 60); if (ptrEnergy < 0.004) ptrEnergy = 0;
    if (fluidWakeFrames > 0) fluidWakeFrames--;
  }

  const hsLayer = document.getElementById('hsLayer');
  const hsItems = HOTSPOTS.map((h, idx) => {
    const anchor = new THREE.Object3D();
    anchor.position.set(h.pos[0], h.pos[1], h.pos[2]);
    car.add(anchor);
    const localN = new THREE.Vector3(h.normal[0], h.normal[1], h.normal[2]).normalize();
    const wrap = document.createElement('div');
    wrap.className = 'hs';
    wrap.style.setProperty('--hs-d', (idx * 70) + 'ms');
    const dot = document.createElement('button');
    dot.type = 'button'; dot.className = 'hs-dot'; dot.tabIndex = -1;
    dot.setAttribute('aria-label', `${h.label}: ${h.detail}`);
    dot.setAttribute('aria-expanded', 'false');
    dot.innerHTML = `<span class="hs-num">${h.mnum || h.num}</span>`;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'hs-line'); svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M0,0 L28,-28 L96,-28');
    svg.appendChild(path);
    const card = document.createElement('div');
    card.className = 'hs-card';
    card.innerHTML = `<div class="hs-lbl">${h.label}</div><div class="hs-desc">${h.detail}</div>`;
    wrap.append(svg, card, dot);
    hsLayer.appendChild(wrap);
    let hoverFired = false;
    dot.addEventListener('pointerenter', () => {
      wrap.classList.add('hot');
      if (!hoverFired) { hoverFired = true; fireDockPulse(); }
    });
    dot.addEventListener('pointerleave', () => { wrap.classList.remove('hot'); hoverFired = false; });
    dot.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !wrap.classList.contains('open');
      hsItems.forEach((o) => { o.wrap.classList.remove('open'); o.dot.setAttribute('aria-expanded', 'false'); });
      if (willOpen) { wrap.classList.add('open'); dot.setAttribute('aria-expanded', 'true'); fireDockPulse(); }
    });
    return { h, anchor, localN, wrap, dot, path, card, visible: false };
  });
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.hs')) hsItems.forEach((o) => { o.wrap.classList.remove('open'); o.dot.setAttribute('aria-expanded', 'false'); });
  });
  const hsWorldPos = new THREE.Vector3(), hsWorldN = new THREE.Vector3(), hsToCam = new THREE.Vector3(), hsQuat = new THREE.Quaternion(), hsProj = new THREE.Vector3();
  const rectOverlaps = (a, b, pad = 6) => !(a.r + pad < b.l || b.r + pad < a.l || a.b + pad < b.t || b.b + pad < a.t);
  let hsFrameTick = 0, cachedObs = null;
  function detectViewId() {
    if (activeView) return activeView;
    const deg = ((currentAng * 180 / PI) % 360 + 360) % 360;
    const d = deg > 180 ? 360 - deg : deg;
    if (targetCamD < 6.5) return 'nose';
    if (d < 22) return 'roof';
    if (d < 68) return '34';
    return 'side';
  }
  function updateHotspots() {
    if (!window.__ready || !hsLayer) return;
    const cw = stage.clientWidth, ch = stage.clientHeight;
    if (cw < 2 || ch < 2) return;
    const isMob = cw <= 720 || ch <= 460;
    const moving = dragging || dropActive || entActive || camTween !== null || Math.abs(vel) > 0.0025 || (scrollProgress > 0.02 && !detailOn);
    const viewId = detectViewId();
    // Refresh static obstacle rects & car bounding box sparsely (zero layout reads per hotspot!)
    if (!isMob && !moving) computeBB();
    if (!cachedObs || (++hsFrameTick % 20 === 0)) {
      const box = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect(); const sr = stage.getBoundingClientRect();
        return r.width > 0 ? { l: r.left - sr.left, t: r.top - sr.top, r: r.right - sr.left, b: r.bottom - sr.top } : null;
      };
      cachedObs = [box(dockEl), box(beatCap), box(finishBar)].filter(Boolean);
    }
    const placed = [];
    car.getWorldQuaternion(hsQuat);
    for (let i = 0; i < hsItems.length; i++) {
      const it = hsItems[i];
      const allowedView = detailOn || it.h.views.includes(viewId);
      const allowedMob = !isMob || it.h.mobile;
      if (moving || !allowedView || !allowedMob) {
        if (it.visible) { it.visible = false; it.wrap.classList.remove('show', 'open'); it.dot.tabIndex = -1; }
        continue;
      }
      it.anchor.getWorldPosition(hsWorldPos);
      hsWorldN.copy(it.localN).applyQuaternion(hsQuat).normalize();
      hsToCam.subVectors(camera.position, hsWorldPos).normalize();
      if (hsWorldN.dot(hsToCam) < 0.12) {
        if (it.visible) { it.visible = false; it.wrap.classList.remove('show', 'open'); it.dot.tabIndex = -1; }
        continue;
      }
      hsProj.copy(hsWorldPos).project(camera);
      const sx = (hsProj.x * 0.5 + 0.5) * cw;
      const sy = (1 - (hsProj.y * 0.5 + 0.5)) * ch;
      if (sx < 16 || sx > cw - 16 || sy < 16 || sy > ch - 16) {
        if (it.visible) { it.visible = false; it.wrap.classList.remove('show', 'open'); it.dot.tabIndex = -1; }
        continue;
      }
      // Position anchor strictly at exact projected car part; push label OUTSIDE car hull via dynamic 45° elbow leader!
      if (!isMob && (bb.x1 - bb.x0) < 20) computeBB();
      const carLeftPx = clamp(bb.x0 * K / Math.max(1, W) * cw, 0, cw);
      const carRightPx = clamp(bb.x1 * K / Math.max(1, W) * cw, 0, cw);
      let goLeft = it.h.side === 'left';
      if (!isMob && goLeft && carLeftPx < 275) goLeft = false;
      if (!isMob && !goLeft && cw - carRightPx < 275) goLeft = true;
      it.wrap.classList.toggle('left', goLeft);
      it.wrap.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0)`;

      const cardW = isMob ? 176 : 210, cardH = isMob ? 62 : 56;
      const targetEdgeX = isMob
        ? (sx > cw * 0.5 ? sx - 18 : sx + 18)
        : (goLeft ? Math.min(sx - 68, carLeftPx - 56) : Math.max(sx + 68, carRightPx + 56));
      const clampedEdgeX = isMob ? targetEdgeX : (goLeft ? Math.max(cardW + 24, targetEdgeX) : Math.min(cw - cardW - 24, targetEdgeX));
      let ox = isMob ? (sx > cw * 0.5 ? -cardW - 14 : 18) : (goLeft ? (clampedEdgeX - sx - cardW) : (clampedEdgeX - sx + 8));
      let elbowY = -28;
      let oy = isMob ? -20 : (elbowY - 14);
      const blockers = cachedObs.concat(placed);
      const makeRect = (dx, dy) => ({ l: sx + dx, t: sy + dy, r: sx + dx + cardW, b: sy + dy + cardH });
      let rect = makeRect(ox, oy);
      if (blockers.some((b) => rectOverlaps(rect, b))) {
        const tries = [elbowY - 56, elbowY + 46, elbowY - 96, elbowY + 92];
        for (const ey of tries) {
          const cand = makeRect(ox, ey - 14);
          if (cand.t > 14 && cand.b < ch - 14 && !blockers.some((b) => rectOverlaps(cand, b))) {
            elbowY = ey; oy = ey - 14; rect = cand; break;
          }
        }
      }
      if (!isMob) {
        const dir = goLeft ? -1 : 1;
        const elbowX = dir * Math.min(44, Math.max(18, Math.abs(elbowY)));
        const endX = clampedEdgeX - sx;
        const len = Math.ceil(Math.hypot(elbowX, elbowY) + Math.abs(endX - elbowX)) + 4;
        it.path.style.strokeDasharray = String(len);
        it.path.setAttribute('d', `M0,0 L${elbowX.toFixed(1)},${elbowY.toFixed(1)} L${endX.toFixed(1)},${elbowY.toFixed(1)}`);
      }
      placed.push(rect);
      it.card.style.transform = `translate3d(${Math.round(ox)}px, ${Math.round(oy)}px, 0)`;
      if (!it.visible) { it.visible = true; it.wrap.classList.add('show'); it.dot.tabIndex = 0; }
    }
  }

  /* ---------- render & main loop ---------- */
  let slowFrames = 0, fastFrames = 0;
  function renderAt(t, usePhysics, mixVal, forceShadow, overrideAng) {
    const S = timeline(t);
    const fm = mixVal === undefined ? 1 : mixVal;
    const ang = (overrideAng !== null && overrideAng !== undefined)
      ? (overrideAng + cableRing + dropYaw)
      : (S.angle + offset + cableRing + dropYaw);
    currentAng = ang;
    car.rotation.y = ang;
    if (usePhysics) {
      const bifilarSq = Math.max(0.25, WIRE_LEN * WIRE_LEN - 2 * CFG.hookX * CFG.hookX * (1 - Math.cos(ang)));
      pivot.position.y = L / 2 + (WIRE_LEN - Math.sqrt(bifilarSq)) + dropY;
      pivot.rotation.z = pendX; pivot.rotation.x = pendZ;
    } else {
      pivot.position.y = L / 2; pivot.rotation.z = S.sway; pivot.rotation.x = 0;
    }
    wireCtrl.update(pivot);
    shadowRig.update(camera, ang, usePhysics ? pendX : S.sway, usePhysics ? pendZ : 0, usePhysics ? dropY : 0, !!forceShadow);

    let shakeX = 0, shakeY = 0;
    if (!reduce && !isCoarse && auraShakeStartMs >= 0) {
      const sp = (performance.now() - auraShakeStartMs) / AURA.timings.shakeMs;
      if (sp >= 1) auraShakeStartMs = -1;
      else {
        const amp = (1 - sp) * 0.0085;
        shakeX = Math.sin(sp * PI * 9.0) * amp;
        shakeY = Math.cos(sp * PI * 11.0) * amp * 0.7;
      }
    }
    camera.fov = fovNow + auraFovOffset;
    camera.position.set(camXNow + shakeX, camYNow + shakeY, camD);
    camera.lookAt(camXNow + shakeX, camYNow + shakeY, 0);
    camera.updateProjectionMatrix();
    const gaVal = Math.max(S.ga * fm, swapGlitch);
    const introVal = introPulse >= 0 ? introPulse : (fm > 0.5 ? S.intro : -1);
    const scanVal = auraScan >= 0 ? auraScan : (fm > 0.02 ? S.scan : -1);
    const needMask = (fm > 0.01 || swapGlitch > 0.01 || introVal >= 0 || auraScan >= 0) && (scanVal > -0.5 || gaVal > 0.001 || S.gb * fm > 0.001 || S.dots * fm > 0.5 || introVal >= 0);
    if (S.box * fm > 0.005) computeBB();

    // Update car rim light response & surface motes (completely skipped at aura = 0)
    const auraActive = auraVal > 0.001 || auraCharge > 0.001;
    auraRimL.intensity = AURA.rimStrength * clamp(auraVal, 0, 1.15);
    auraRimR.intensity = AURA.rimStrength * 0.85 * clamp(auraVal, 0, 1.15);
    if (emberPts && emberMat) {
      emberPts.visible = auraAvailable && auraActive;
      if (emberPts.visible) {
        emberMat.uniforms.uTime.value = auraFixedT !== null ? auraFixedT : auraClock;
        emberMat.uniforms.uAura.value = auraVal;
        emberMat.uniforms.uCharge.value = auraCharge;
        emberMat.uniforms.uDpr.value = baseDpr * scale;
      }
    }

    camera.layers.enable(1); scene.overrideMaterial = null;
    renderer.setRenderTarget(rtColor); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, camera);
    if (needMask) {
      camera.layers.disable(1); scene.overrideMaterial = maskMat;
      renderer.setRenderTarget(rtMask); renderer.clear(); renderer.render(scene, camera);
      scene.overrideMaterial = null; camera.layers.enable(1);
    }
    if (loupeMix > 0.01) {
      if (!rtLoupe) rtLoupe = makeRT(W, H, 0);
      camera.layers.disable(1); scene.overrideMaterial = loupeMat;
      renderer.setRenderTarget(rtLoupe); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, camera);
      scene.overrideMaterial = null; camera.layers.enable(1);
    }
    const drawAura = auraAvailable && auraVal > 0.001 && rtAuraSil && rtAuraTmp && rtAuraBlur && rtAura && auraMat && auraBlurMat;
    if (drawAura) {
      camera.layers.disable(1); scene.overrideMaterial = auraSilMat;
      renderer.setRenderTarget(rtAuraSil); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, camera);
      scene.overrideMaterial = null; camera.layers.enable(1);
      // 2-round separable Gaussian blur (reusing existing makeBlurMat) at quarter-res -> velvety smooth distance field!
      const bw = rtAuraTmp.width, bh = rtAuraTmp.height;
      const carSpan = clamp(L / (2 * camD * Math.tan((camera.fov * PI / 180) * 0.5)), 0.25, 1.35);
      const r1 = Math.max(1.2, carSpan * 5.2);
      const r2 = Math.max(1.8, carSpan * 8.2);
      auraBlurMat.uniforms.tIn.value = rtAuraSil.texture;
      auraBlurMat.uniforms.uStep.value.set(r1 / bw, 0);
      renderer.setRenderTarget(rtAuraTmp); renderer.clear(); renderer.render(auraBlurScene, fsCam);
      auraBlurMat.uniforms.tIn.value = rtAuraTmp.texture;
      auraBlurMat.uniforms.uStep.value.set(0, r1 / bh);
      renderer.setRenderTarget(rtAuraBlur); renderer.clear(); renderer.render(auraBlurScene, fsCam);
      auraBlurMat.uniforms.tIn.value = rtAuraBlur.texture;
      auraBlurMat.uniforms.uStep.value.set(r2 / bw, 0);
      renderer.setRenderTarget(rtAuraTmp); renderer.clear(); renderer.render(auraBlurScene, fsCam);
      auraBlurMat.uniforms.tIn.value = rtAuraTmp.texture;
      auraBlurMat.uniforms.uStep.value.set(0, r2 / bh);
      renderer.setRenderTarget(rtAuraBlur); renderer.clear(); renderer.render(auraBlurScene, fsCam);

      const au = auraMat.uniforms;
      au.tSil.value = rtAuraSil.texture;
      au.tSilBlur.value = rtAuraBlur.texture;
      au.uTime.value = auraFixedT !== null ? auraFixedT : auraClock;
      au.uAura.value = auraVal;
      au.uCarSpan.value = carSpan;
      renderer.setRenderTarget(rtAura); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(auraScene, fsCam);
    }
    renderer.setRenderTarget(null);
    const u = fx.uniforms;
    u.tColor.value = rtColor.texture; u.tMask.value = rtMask.texture; u.tFluid.value = rtFluidA.texture;
    u.tLoupe.value = rtLoupe ? rtLoupe.texture : rtColor.texture;
    u.tAura.value = drawAura ? rtAura.texture : null;
    u.uAuraOn.value = drawAura ? 1 : 0;
    u.uFxMix.value = fm; u.uUseMask.value = needMask ? 1 : 0;
    u.uBB.value.set(bb.x0, bb.y0, bb.x1, bb.y1);
    u.uIntro.value = introVal; u.uGA.value = gaVal; u.uGB.value = S.gb * fm;
    u.uScan.value = scanVal; u.uDots.value = S.dots * fm; u.uSeed.value = S.seed;
    u.uLoupe.value.set(ptrX, ptrY, loupeMix);
    u.uMoodPulse.value = moodPulse;
    u.uAuraFlash.value = auraFlash;
    renderer.render(quadScene, fsCam);

    const deg = ('000' + (Math.abs(Math.round(ang * 180 / PI)) % 360)).slice(-3);
    const idleSec = nowSec() - lastInteract;
    const modeLabel = dropActive ? 'HOIST' : (scrollBlend > 0.5 ? 'SCROLL' : (hasInteracted && !dragging && idleSec < IDLE_DELAY ? `HOLD ${(IDLE_DELAY - idleSec).toFixed(1)}S` : (dragging ? 'DRAG' : 'AUTO')));
    updateHud(S, deg, fm, modeLabel);
    updateHotspots();
  }

  function frame(rafTs) {
    if (!pageVisible || !stageInView || contextLost) { frameRunning = false; return; }
    void rafTs;
    const now = performance.now(), dtm = now - lastFrame; lastFrame = now;
    const dt = clamp(dtm / 1000, 0.001, 0.05);
    if (auraFixedT === null && (auraVal > 0.001 || auraCharge > 0.001) && !reduce) auraClock += dt;

    // Aura state machine (Charge -> Ignite -> Sustain -> Decay, spring-eased & interruption-safe)
    if (auraState === 'charge') {
      const p = clamp((now - auraStateStartMs) / (AURA.timings.chargeSec * 1000), 0, 1);
      auraVal = lerp(auraFromVal, 0.18, sm(0, 1, p));
      auraCharge = Math.sin(p * PI);
      if (p >= 1) {
        auraState = 'ignite'; auraStateStartMs = now; auraFromVal = auraVal; auraCharge = 0;
        fireDockPulse();
        triggerSwapGlitch(180);
        fireAuraRing('burst');
        auraScanStartMs = now;
        auraFovStartMs = now;
        if (!isCoarse && !reduce) auraShakeStartMs = now;
        // Photosensitivity safety: max one soft <=18% flash per 1-second window
        if (!reduce && (now - auraLastFlashMs) >= 1000) { auraFlashStartMs = now; auraLastFlashMs = now; }
      }
    } else if (auraState === 'ignite') {
      const te = (now - auraStateStartMs) / 1000;
      const dur = Math.max(0.18, AURA.timings.igniteSec);
      const sp = springEval(SPRING_W0, SPRING_Z, Math.min(te / dur, 1) * SPRING_SEC);
      auraVal = 0.18 + (1.0 - 0.18) * sp;
      if (auraVal > 1.15) auraVal = 1.15;
      if (te >= dur) { auraState = 'sustain'; auraVal = 1.0; }
    } else if (auraState === 'decay') {
      const p = clamp((now - auraStateStartMs) / (AURA.timings.decaySec * 1000), 0, 1);
      auraVal = auraFromVal * (1 - sm(0, 1, p));
      if (p >= 1 || auraVal <= 0.001) { auraState = 'idle'; auraVal = 0; auraCharge = 0; }
    }
    if (auraFlashStartMs >= 0) {
      const fp = (now - auraFlashStartMs) / AURA.timings.flashMs;
      if (fp >= 1) { auraFlash = 0; auraFlashStartMs = -1; }
      else auraFlash = 0.18 * (1 - fp);
    }
    if (auraScanStartMs >= 0) {
      const sp = (now - auraScanStartMs) / 950;
      if (sp >= 1) { auraScan = -1; auraScanStartMs = -1; }
      else auraScan = -0.06 + 1.14 * sp;
    }
    if (auraFovStartMs >= 0 && !reduce) {
      const te = (now - auraFovStartMs) / 1000;
      if (te >= SPRING_SEC) { auraFovOffset = 0; auraFovStartMs = -1; }
      else { auraFovOffset = -1.5 * Math.sin(clamp(te / SPRING_SEC, 0, 1) * PI); }
    } else {
      auraFovOffset = 0;
    }
    if (dtm > 0 && dtm < 200) { msEma += (dtm - msEma) * 0.08; fpsEma = 1000 / msEma; }

    // 520 ms deliberate mood crossfade (colors, lights, rim positions, cables, shadows & horizontal veil)
    if (moodFrom && moodTo) {
      const mp = clamp((now - moodStartMs) / 520, 0, 1);
      const me = sm(0, 1, mp);
      moodState.w = lerpArr3(moodFrom.w, moodTo.w, me);
      moodState.bgBase = lerpArr3(moodFrom.bgBase, moodTo.bgBase, me);
      moodState.bgTop = lerpArr3(moodFrom.bgTop, moodTo.bgTop, me);
      moodState.bgPool = lerpArr3(moodFrom.bgPool, moodTo.bgPool, me);
      moodState.bgEdge = lerpArr3(moodFrom.bgEdge, moodTo.bgEdge, me);
      moodState.smoke = lerpArr3(moodFrom.smoke, moodTo.smoke, me);
      moodState.hair = lerpArr3(moodFrom.hair, moodTo.hair, me);
      tmpColA.copy(moodFrom.keyColor); tmpColB.copy(moodTo.keyColor); moodState.keyColor.lerpColors(tmpColA, tmpColB, me);
      moodState.keyInt = lerp(moodFrom.keyInt, moodTo.keyInt, me);
      moodState.keyPos = lerpArr3(moodFrom.keyPos, moodTo.keyPos, me);
      tmpColA.copy(moodFrom.fillColor); tmpColB.copy(moodTo.fillColor); moodState.fillColor.lerpColors(tmpColA, tmpColB, me);
      moodState.fillInt = lerp(moodFrom.fillInt, moodTo.fillInt, me);
      moodState.fillPos = lerpArr3(moodFrom.fillPos, moodTo.fillPos, me);
      tmpColA.copy(moodFrom.wireColor); tmpColB.copy(moodTo.wireColor); moodState.wireColor.lerpColors(tmpColA, tmpColB, me);
      tmpColA.copy(moodFrom.wireEmissive); tmpColB.copy(moodTo.wireEmissive); moodState.wireEmissive.lerpColors(tmpColA, tmpColB, me);
      moodState.wireEmInt = lerp(moodFrom.wireEmInt, moodTo.wireEmInt, me);
      tmpColA.copy(moodFrom.shackleColor); tmpColB.copy(moodTo.shackleColor); moodState.shackleColor.lerpColors(tmpColA, tmpColB, me);
      tmpColA.copy(moodFrom.shackleEmissive); tmpColB.copy(moodTo.shackleEmissive); moodState.shackleEmissive.lerpColors(tmpColA, tmpColB, me);
      moodState.shackleEmInt = lerp(moodFrom.shackleEmInt, moodTo.shackleEmInt, me);
      moodState.floorShadowAlpha = lerp(moodFrom.floorShadowAlpha, moodTo.floorShadowAlpha, me);
      moodState.wallShadowAlpha = lerp(moodFrom.wallShadowAlpha, moodTo.wallShadowAlpha, me);
      moodPulse = mp;
      if (!moodEnvSwapped && mp >= 0.38) {
        moodEnvSwapped = true;
        scene.environment = envMgr.getEnv(currentMood);
        applyMoodState(moodState, currentMood);
        shadowRig.update(camera, currentAng, pendX, pendZ, dropY, true);
      } else {
        applyMoodState(moodState, null);
      }
      if (mp >= 1) {
        moodFrom = moodTo = null; moodPulse = 0; fx.uniforms.uMoodPulse.value = 0;
        shadowRig.setMood(MOODS[currentMood]);
        shadowRig.update(camera, currentAng, pendX, pendZ, dropY, true);
      }
    }

    // Finish lerp eased with the exact same damped spring as the bar (spring(11, .74))
    if (finishFrom && finishTo) {
      const te = (now - finishStartMs) / 1000;
      const done = te >= SPRING_SEC;
      const fe = done ? 1 : springEval(SPRING_W0, SPRING_Z, te);
      ['paint', 'carbon'].forEach((grp) => {
        ['metalness', 'roughness', 'clearcoat', 'clearcoatRoughness', 'env'].forEach((k) => {
          finishState[grp][k] = lerp(finishFrom[grp][k], finishTo[grp][k], fe);
        });
      });
      applyFinishImmediate(finishState, Boolean(activeFinish.weave));
      if (done) { finishFrom = finishTo = null; }
    }
    if (swapGlitchStartMs >= 0) {
      const gp = (now - swapGlitchStartMs) / swapGlitchDur;
      if (gp >= 1) { swapGlitch = 0; swapGlitchStartMs = -1; }
      else swapGlitch = 0.85 * (1 - gp);
    } else if (swapGlitch > 0) {
      swapGlitch = 0;
    }
    if (introPulseStartMs >= 0) {
      const ip = (now - introPulseStartMs) / 250;
      if (ip >= 1) { introPulse = -1; introPulseStartMs = -1; }
      else introPulse = ip;
    }

    stepDrop();
    scrollProgress = getScrollProgress();
    const scrollingActive = !reduce && fixedT === null && scrollProgress > 0.004;
    const targetScrollBlend = scrollingActive ? 1 : 0;
    // ~400 ms smooth handover between scroll story and autoplay loop
    scrollBlend += (targetScrollBlend - scrollBlend) * (1 - Math.exp(-(scrollingActive ? 7.5 : 5.0) * dt));
    if (scrollBlend < 0.004) scrollBlend = 0;

    let overrideAng = null, renderT = fixedT !== null ? fixedT : loopT;
    let targetFx;
    const idleSec = nowSec() - lastInteract;
    const isIdle = !hasInteracted || (!dragging && idleSec >= IDLE_DELAY);

    if (scrollingActive && !dragging) {
      camTween = null;
      const b = evalBeats(scrollProgress);
      setCaption(b.cur);
      inCloseUp = Boolean(b.cur.needsFull);
      // Close-up gate: hold camera distance >= 10.8 and show "Loading detail" until full tier swaps in
      const gatedDist = (b.cur.needsFull && !fullReady && !overrideFile) ? Math.max(10.8, b.cam.dist) : b.cam.dist;
      if (b.cur.needsFull && !fullReady && !overrideFile) showChip(fullLoading ? 'Loading detail…' : 'Loading detail');
      else if (fullReady || !b.cur.needsFull) showChip('');
      targetCamX = b.cam.x; targetCamY = b.cam.y; targetCamD = gatedDist; targetFov = b.cam.fov;
      renderT = b.tVal;
      if (b.ang !== null) overrideAng = b.ang + offset;
      targetFx = b.fxTarget;
    } else {
      inCloseUp = targetCamD < 7.5;
      if (inCloseUp && !fullReady && !overrideFile) showChip('Loading detail…');
      else if (!fullLoading) showChip('');
      const targetRate = (fixedT === null && !reduce && isIdle && !dropActive && scrollBlend < 0.1) ? 1 : 0;
      loopRate += (targetRate - loopRate) * (1 - Math.exp(-(targetRate > loopRate ? 1.4 : 6.0) * dt));
      if (loopRate < 0.001) loopRate = 0;
      if (fixedT === null) loopT = (loopT + dt * loopRate) % 4;
      renderT = fixedT !== null ? fixedT : loopT;
      targetFx = (fixedT !== null || (isIdle && !dropActive)) ? 1 : 0;
      if (!scrollingActive) setCaption(BEATS[0]);
    }

    fxMix += (targetFx - fxMix) * (1 - Math.exp(-(targetFx > fxMix ? 2.4 : 12.0) * dt));
    if (fxMix < 0.005) fxMix = 0; if (fxMix > 0.995) fxMix = 1;

    if (camTween) {
      const te = (now - camTween.startMs) / 1000;
      if (te >= SPRING_SEC) {
        offset = targetOffset = camTween.toOff;
        camD = targetCamD = camTween.toD;
        camYNow = targetCamY = camTween.toY;
        camXNow = targetCamX = camTween.toX;
        camTween = null;
      } else {
        const sp = springEval(SPRING_W0, SPRING_Z, te);
        offset = lerp(camTween.fromOff, camTween.toOff, sp);
        camD = lerp(camTween.fromD, camTween.toD, sp);
        camYNow = lerp(camTween.fromY, camTween.toY, sp);
        camXNow = lerp(camTween.fromX, camTween.toX, sp);
      }
    } else {
      if (!dragging) {
        targetOffset += vel * (dt * 60); vel *= Math.pow(0.92, dt * 60);
        if (Math.abs(vel) < 0.00005) vel = 0;
        if (isIdle && hasInteracted && !scrollingActive) {
          targetOffset *= Math.exp(-1.1 * dt);
          targetCamD += (defaultCamDist() - targetCamD) * (1 - Math.exp(-0.9 * dt));
          targetCamY += (defaultCamY() - targetCamY) * (1 - Math.exp(-0.9 * dt));
          targetCamX *= Math.exp(-1.1 * dt);
          if (activeView) { activeView = null; setViewBtn(null); }
        }
      }
      offset += (targetOffset - offset) * (1 - Math.exp(-(dragging ? 20 : 12) * dt));
      camD += (targetCamD - camD) * (1 - Math.exp(-9 * dt));
      camXNow += (targetCamX - camXNow) * (1 - Math.exp(-9 * dt));
      camYNow += (targetCamY - camYNow) * (1 - Math.exp(-9 * dt));
    }
    fovNow += (targetFov - fovNow) * (1 - Math.exp(-9 * dt));
    if (Math.abs(targetOffset) < 0.0005 && Math.abs(offset) < 0.0005 && isIdle && !scrollingActive) { targetOffset = 0; offset = 0; }

    if (!dropActive) {
      const gravK = 9.81 / 2.85, airDamp = Math.exp(-1.95 * dt);
      const ambientSwayX = Math.sin(nowSec() * 0.88) * 0.0075 + Math.sin(nowSec() * 1.63 + 0.8) * 0.003;
      const ambientSwayZ = Math.cos(nowSec() * 0.64 + 1.2) * 0.0035;
      const eqX = (0.25 + 0.75 * loopRate) * ambientSwayX;
      const eqZ = (0.25 + 0.75 * loopRate) * ambientSwayZ;
      pendXVel += -gravK * (pendX - eqX) * dt; pendZVel += -gravK * 1.35 * (pendZ - eqZ) * dt;
      pendXVel *= airDamp; pendZVel *= airDamp;
      pendX = clamp(pendX + pendXVel * dt, -0.10, 0.10); pendZ = clamp(pendZ + pendZVel * dt, -0.05, 0.05);
    }
    cableRingVel += -26.0 * cableRing * dt; cableRingVel *= Math.exp(-7.5 * dt);
    cableRing = clamp(cableRing + cableRingVel * dt, -0.025, 0.025);

    const targetLoupe = (loupeToggle || loupeKey) ? 1 : 0;
    loupeMix += (targetLoupe - loupeMix) * (1 - Math.exp(-14 * dt));
    if (loupeMix < 0.004) loupeMix = 0;

    if (!dropActive) stepFluid(dt, rtColor.texture, true);
    renderAt(renderT, fixedT === null, fxMix, false, overrideAng);

    // Never allow adaptive scale below 0.80 during close-up beats
    const scaleFloor = inCloseUp ? 0.80 : 0.72;
    if (scale < scaleFloor) { scale = scaleFloor; resize(); }
    if (msEma > 38 && scale > scaleFloor) { slowFrames++; fastFrames = 0; if (slowFrames > 60) { scale = Math.max(scaleFloor, scale - 0.10); slowFrames = 0; resize(); } }
    else if (msEma < 20 && scale < 1.0) { fastFrames++; slowFrames = 0; if (fastFrames > 60) { scale = Math.min(1.0, scale + 0.06); fastFrames = 0; resize(); } }
    else { slowFrames = 0; fastFrames = 0; }

    const keepGoing = fixedT === null || dragging || dropActive || entActive || scrollingActive || camTween !== null || loupeMix > 0.004 || swapGlitch > 0 || moodFrom !== null || finishFrom !== null || introPulse >= 0 || (auraState !== 'idle' && auraState !== 'sustain') || auraFlash > 0 || auraScan >= 0 || auraShakeStartMs >= 0 || auraFovStartMs >= 0 || Math.abs(offset) > 0.001 || Math.abs(targetOffset) > 0.001 || Math.abs(camD - targetCamD) > 0.005 || ptrEnergy > 0.004 || fluidWakeFrames > 0 || Math.abs(vel) > 0.0001;
    if (keepGoing) requestAnimationFrame(frame); else frameRunning = false;
  }

  /* ---------- background full-quality tier streaming & hitch-free swap ---------- */
  async function streamFullModel() {
    if (overrideFile || saveData || fullLoading || fullReady) return;
    fullLoading = true;
    const url = useMobileFull ? MANIFEST.fullMobile : MANIFEST.fullDesktop;
    try {
      const fullRoot = await loadGLB(url, (loaded, total) => {
        if (inCloseUp) showChip(`Loading detail ${Math.round((loaded / total) * 100)}%`);
      });
      const oldRoot = currentModelRoot;
      const tmpSamples = [];
      const info = placeCar(fullRoot, null, tmpSamples, renderer, CFG, isLowEnd, savedPlacement);
      paintMats = info.paintMats; carbonMats = info.carbonMats;
      applyFinishImmediate(finishState, Boolean(activeFinish.weave));
      // Pre-upload every texture & pre-compile shaders off-scene BEFORE swap frame -> zero frame hitch or double-draw!
      info.allTextures.forEach((tex) => { if (renderer.initTexture) renderer.initTexture(tex); });
      const compileScene = new THREE.Scene();
      compileScene.environment = scene.environment;
      const kC = key.clone(); const fC = fill.clone();
      compileScene.add(kC, fC, fullRoot);
      if (renderer.compileAsync) await renderer.compileAsync(compileScene, camera);
      else if (renderer.compile) renderer.compile(compileScene, camera);
      compileScene.remove(fullRoot);

      // Swap on next clean frame under short glitch pulse
      requestAnimationFrame(() => {
        samples.length = 0; tmpSamples.forEach((v) => samples.push(v));
        disposeModel(oldRoot);
        rig.add(fullRoot);
        currentModelRoot = fullRoot;
        fullReady = true; fullLoading = false;
        window.__fullReady = true;
        triggerSwapGlitch();
        showChip('');
        shadowRig.update(camera, currentAng, pendX, pendZ, dropY, true);
        kickFrame();
      });
    } catch (err) {
      console.warn('Full detail stream skipped:', err);
      fullLoading = false; showChip('');
    }
  }

  /* ---------- QA hooks (debugState gated behind ?debug) ---------- */
  window.__setT = (t) => { fixedT = t; offset = 0; targetOffset = 0; vel = 0; renderAt(t, false, 1, true, null); };
  if (debugMode) {
    window.__debugState = () => ({
      proxyReady, fullReady, tier: overrideFile || (useMobileFull ? MANIFEST.fullMobile : MANIFEST.fullDesktop),
      mood: currentMood, finish: activeFinish.id, beat: activeBeatId, scrollProgress, inCloseUp,
      saveData, isLowEnd, msaa: rtColor ? rtColor.samples : 0, loopT, loopRate, fxMix,
      auraState, auraVal, auraPreset: auraPresetName, auraFlash,
      dropActive, dropY, camD, camY: camYNow, scale, pendX, pendZ, loupeMix, hasFloatRT
    });
  }

  /* ---------- boot: Clean Studio -> Proxy -> Overhead Drop-In -> Idle Full Stream ---------- */
  resize();
  applyMood(currentMood, true);
  try {
    const startUrl = overrideFile || MANIFEST.proxy;
    setLoadHair(0.18);
    const proxyRoot = await loadGLB(startUrl, (loaded, total) => {
      if (total > 0) setLoadHair(0.18 + 0.78 * (loaded / total));
    });
    hideLoadHair();
    const info = placeCar(proxyRoot, rig, samples, renderer, CFG, isLowEnd, null);
    currentModelRoot = proxyRoot;
    savedPlacement = info.placement;
    paintMats = info.paintMats; carbonMats = info.carbonMats;
    setFinish(activeFinish.id, true);
    if (overrideFile) { fullReady = true; window.__fullReady = true; }
    car.updateMatrixWorld(true);
    try { buildEmbers(proxyRoot); } catch (e) { console.warn('Embers unavailable:', e); }

    wireCtrl.update(pivot);
    shadowRig.update(camera, 0, 0, 0, 0, true);
    if (renderer.compile) renderer.compile(scene, camera);
    stepFluid(1 / 60, rtColor.texture, false);

    if (params.has('view')) {
      goView(params.get('view'), true); offset = targetOffset; camD = targetCamD; camYNow = targetCamY;
      hasInteracted = true; lastInteract = nowSec();
    } else if (params.has('angle')) {
      const a = numParam('angle', NaN);
      if (Number.isFinite(a)) { targetOffset = offset = (a * PI / 180) - timeline(0.5).angle; hasInteracted = true; lastInteract = nowSec(); }
    }

    if (playEntrance) {
      // Position the car completely above the top edge BEFORE the very first frame (zero static center flash!)
      startDrop(true);
      renderAt(0.5, true, 0, false, null);
      await new Promise((res) => requestAnimationFrame(res));
      dropStartMs = performance.now();
      stage.classList.add('webgl-on');
      proxyReady = true; window.__ready = true;
      setTimeout(showHintIfFirstVisit, ENTRANCE.hintDelayMs);
    } else {
      renderAt(fixedT !== null ? fixedT : 0.5, false, fixedT !== null ? 1 : 0, true, null);
      await new Promise((res) => requestAnimationFrame(res));
      stage.classList.add('webgl-on');
      proxyReady = true; window.__ready = true;
      revealHero(fixedT !== null || reduce);
      if (fixedT === null && !params.has('view') && !params.has('angle')) {
        loopT = 0.5;
        triggerIntroPulse();
      }
    }

    // Schedule idle background stream for full 4K (or 2K mobile) model
    if (!overrideFile && !saveData) {
      const kickStream = () => streamFullModel();
      if ('requestIdleCallback' in window) requestIdleCallback(kickStream, { timeout: 1200 });
      else setTimeout(kickStream, 250);
    }
  } catch (err) {
    console.error(err);
    hideLoadHair();
    fallbackEl.style.display = 'grid';
    return;
  }

  if (fixedT !== null && !params.has('drop')) {
    renderAt(fixedT, false, 1, true, null);
    requestAnimationFrame(() => renderAt(fixedT, false, 1, true, null));
  } else {
    frameRunning = true; lastFrame = performance.now(); requestAnimationFrame(frame);
  }
})();
