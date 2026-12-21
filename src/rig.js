import * as THREE from 'three';
import { makeBlurMat, makeShadowPlaneMat, makeShadowSilMat } from './shaders.js';

const PI = Math.PI;
const NOSE = { '+x': [1, 0, 0], '-x': [-1, 0, 0], '+y': [0, 1, 0], '-y': [0, -1, 0], '+z': [0, 0, 1], '-z': [0, 0, -1] };

export const MOODS = {
  studio: {
    w: [1, 0, 0],
    bgBase: [0.978, 0.980, 0.982],
    bgTop: [0.922, 0.928, 0.936],
    bgPool: [1.0, 1.0, 1.0],
    bgEdge: [0.938, 0.942, 0.948],
    smoke: [0.64, 0.71, 0.72],
    hair: [0.22, 0.48, 0.41],
    keyColor: 0xfcfdff, keyInt: 1.50, keyPos: [-4, 7, 10],
    fillColor: 0xe8f0f8, fillInt: 0.50, fillPos: [6, -2, 6],
    floorShadowTint: [0.0, 0.0, 0.0], floorShadowAlpha: 0.40,
    wallShadowTint: [0.0, 0.0, 0.0], wallShadowAlpha: 0.145,
    wireColor: 0xbac2cb, wireEmissive: 0x000000, wireEmInt: 0.0,
    shackleColor: 0x525860, shackleEmissive: 0x000000, shackleEmInt: 0.0,
    dome: [0.125, 0.140, 0.165],
    strips: [
      [42, 10, 2.0, 0, 26, 8, PI / 2.3, 0, [1, 1, 1.02]],
      [44, 18, 0.44, 0, -24, 6, -PI / 2.2, 0, [1, 1, 1.02]],
      [6.5, 48, 1.85, -26, 4, 8, 0, PI / 2, [1, 1, 1.02]],
      [5.5, 48, 1.32, 26, 4, 6, 0, -PI / 2, [1, 1, 1.02]],
      [54, 38, 0.32, 0, 2, 34, 0, PI, [1, 1, 1.02]],
      [11, 5, 2.2, -8, 12, 33, 0, PI, [1, 1, 1.02]],
      [46, 1.0, 2.55, 0, -5, 33.5, 0, PI, [1, 1, 1.02]],
      [1.5, 30, 2.2, 13, 2, 33, 0, PI, [1, 1, 1.02]],
      [1.3, 28, 1.85, -16, 0, 33, 0, PI, [1, 1, 1.02]],
      [2.5, 38, 2.0, -22, 0, -26, 0, PI / 5, [1, 1, 1.02]],
      [2.5, 38, 1.7, 22, 0, -26, 0, -PI / 5, [1, 1, 1.02]],
      [44, 24, 0.28, 0, 0, -40, 0, 0, [1, 1, 1.02]]
    ]
  },
  carbon: {
    w: [0, 1, 0],
    bgBase: [0.042, 0.052, 0.066],
    bgTop: [0.092, 0.118, 0.148],
    bgPool: [0.122, 0.156, 0.194],
    bgEdge: [0.024, 0.030, 0.040],
    smoke: [0.22, 0.56, 0.62],
    hair: [0.42, 0.92, 0.86],
    keyColor: 0xf0f7ff, keyInt: 1.75, keyPos: [-5.0, 6.5, 9.5],
    fillColor: 0x7ec8d6, fillInt: 0.62, fillPos: [8.5, 1.5, -3.5],
    floorShadowTint: [0.0, 0.0, 0.0], floorShadowAlpha: 0.62,
    wallShadowTint: [0.0, 0.0, 0.0], wallShadowAlpha: 0.0,
    wireColor: 0xe6edf4, wireEmissive: 0x5d7284, wireEmInt: 0.48,
    shackleColor: 0xc2cdd8, shackleEmissive: 0x2a3542, shackleEmInt: 0.32,
    dome: [0.034, 0.044, 0.060],
    strips: [
      [42, 6.5, 3.0, 0, 26, 6, PI / 2.25, 0, [0.92, 0.98, 1.06]],
      [42, 16, 0.20, 0, -24, 6, -PI / 2.2, 0, [0.88, 0.94, 1.04]],
      [3.0, 48, 3.2, -26, 4, 8, 0, PI / 2, [0.92, 0.97, 1.06]],
      [2.6, 48, 2.5, 26, 4, 6, 0, -PI / 2, [0.76, 0.95, 1.08]],
      [50, 34, 0.14, 0, 2, 34, 0, PI, [0.94, 0.98, 1.04]],
      [12, 2.8, 3.2, -9, 12, 33, 0, PI, [1.0, 1.0, 1.05]],
      [48, 0.75, 3.4, 0, -4, 33.5, 0, PI, [0.90, 0.98, 1.06]],
      [0.9, 34, 3.2, 14, 2, 33, 0, PI, [0.82, 0.97, 1.08]],
      [0.9, 32, 2.8, -16, 0, 33, 0, PI, [0.92, 0.98, 1.05]],
      [2.8, 44, 3.6, -21, 0, -24, 0, PI / 4.8, [0.82, 0.92, 1.10]],
      [2.8, 44, 3.4, 21, 0, -24, 0, -PI / 4.8, [0.74, 0.95, 1.12]],
      [40, 22, 0.10, 0, 0, -40, 0, 0, [0.88, 0.94, 1.05]]
    ]
  },
  tunnel: {
    w: [0, 0, 1],
    bgBase: [0.068, 0.054, 0.046],
    bgTop: [0.165, 0.118, 0.088],
    bgPool: [0.210, 0.145, 0.102],
    bgEdge: [0.036, 0.028, 0.024],
    smoke: [0.94, 0.72, 0.48],
    hair: [1.0, 0.80, 0.46],
    keyColor: 0xffddb8, keyInt: 1.68, keyPos: [-5.5, 6.5, 9.0],
    fillColor: 0x8fb8e2, fillInt: 0.58, fillPos: [8.0, 2.0, -3.5],
    floorShadowTint: [0.0, 0.0, 0.0], floorShadowAlpha: 0.58,
    wallShadowTint: [0.0, 0.0, 0.0], wallShadowAlpha: 0.26,
    wireColor: 0xf0dbc2, wireEmissive: 0x705134, wireEmInt: 0.46,
    shackleColor: 0xc9af93, shackleEmissive: 0x362618, shackleEmInt: 0.30,
    dome: [0.046, 0.036, 0.030],
    strips: [
      [42, 7.5, 2.2, 0, 26, 8, PI / 2.3, 0, [0.86, 0.93, 1.08]],
      [44, 16, 0.26, 0, -24, 6, -PI / 2.2, 0, [1.08, 0.82, 0.58]],
      [4.2, 48, 2.9, -26, 4, 8, 0, PI / 2, [1.18, 0.70, 0.32]],
      [3.8, 48, 2.4, 26, 4, 6, 0, -PI / 2, [0.64, 0.82, 1.14]],
      [54, 38, 0.18, 0, 2, 34, 0, PI, [1.02, 0.92, 0.82]],
      [11, 4.0, 2.6, -8, 12, 33, 0, PI, [1.14, 0.86, 0.58]],
      [46, 0.9, 3.0, 0, -5, 33.5, 0, PI, [1.20, 0.72, 0.32]],
      [1.2, 32, 2.5, 13, 2, 33, 0, PI, [0.66, 0.84, 1.14]],
      [1.2, 30, 2.7, -16, 0, 33, 0, PI, [1.20, 0.68, 0.30]],
      [3.0, 44, 3.5, -22, 0, -24, 0, PI / 5, [1.24, 0.64, 0.26]],
      [2.8, 44, 2.9, 22, 0, -24, 0, -PI / 5, [0.66, 0.82, 1.12]],
      [44, 24, 0.16, 0, 0, -40, 0, 0, [1.04, 0.80, 0.56]]
    ]
  }
};

export function createEnvManager(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const cache = {};
  function getEnv(name) {
    if (cache[name]) return cache[name];
    const m = MOODS[name] || MOODS.studio;
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(
      new THREE.SphereGeometry(60, 28, 14),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(m.dome[0], m.dome[1], m.dome[2]), side: THREE.BackSide })
    ));
    m.strips.forEach(([w, h, c, x, y, z, rx, ry, tint]) => {
      const geo = new THREE.PlaneGeometry(w, h, 1, 6);
      const cols = [], p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const t = (p.getY(i) / h) + 0.5;
        const k = c * (0.38 + 0.62 * t);
        cols.push(k * tint[0], k * tint[1], k * tint[2]);
      }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
      mesh.position.set(x, y, z); mesh.rotation.set(rx || 0, ry || 0, 0);
      envScene.add(mesh);
    });
    cache[name] = pmrem.fromScene(envScene, 0.008).texture;
    return cache[name];
  }
  return { getEnv };
}

export function createWireRig(scene, car, L, hookX, wireLen) {
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 128;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#5c6269'; ctx.fillRect(0, 0, 64, 128);
  for (let y = -64; y < 192; y += 8) {
    const g = ctx.createLinearGradient(0, y, 64, y + 32);
    g.addColorStop(0.0, '#2e3237');
    g.addColorStop(0.32, '#8b929a');
    g.addColorStop(0.50, '#d6dce2');
    g.addColorStop(0.68, '#757c84');
    g.addColorStop(1.0, '#292d32');
    ctx.strokeStyle = g; ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.moveTo(-8, y); ctx.lineTo(72, y + 34); ctx.stroke();
  }
  const ropeTex = new THREE.CanvasTexture(cv);
  ropeTex.wrapS = THREE.RepeatWrapping; ropeTex.wrapT = THREE.RepeatWrapping;
  ropeTex.repeat.set(1, 52); ropeTex.colorSpace = THREE.SRGBColorSpace;

  const wireMat = new THREE.MeshStandardMaterial({
    color: 0xbac2cb, map: ropeTex, bumpMap: ropeTex, bumpScale: 0.008,
    metalness: 0.92, roughness: 0.24, envMapIntensity: 1.55
  });
  const shackleMat = new THREE.MeshStandardMaterial({ color: 0x525860, metalness: 0.94, roughness: 0.22, envMapIntensity: 1.55 });
  const wireRig = [], upVec = new THREE.Vector3(0, 1, 0);
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpDir = new THREE.Vector3();
  const baseCeilY = L / 2 + wireLen + 2.0;

  [-hookX, hookX].forEach((x) => {
    const eyelet = new THREE.Mesh(new THREE.SphereGeometry(0.019, 14, 10), shackleMat);
    eyelet.position.set(x, L / 2 - 0.015, 0); eyelet.layers.set(1); car.add(eyelet);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.014, 0.036, 12), shackleMat);
    collar.position.set(x, L / 2 + 0.004, 0); collar.layers.set(1); car.add(collar);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0125, 0.0024, 8, 16), wireMat);
    ring.position.set(x, L / 2 + 0.022, 0); ring.rotation.x = PI / 2; ring.layers.set(1); car.add(ring);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.0068, 0.0068, 1, 10), wireMat);
    cable.layers.set(1); scene.add(cable);
    wireRig.push({ cable, eyelet, ceil: new THREE.Vector3(x, baseCeilY, 0) });
  });

  let lastRopeRep = -1;
  return {
    wireRig, wireMat, shackleMat,
    setCeilHeight(y) { wireRig.forEach((w) => { w.ceil.y = Math.max(baseCeilY, y); }); },
    setMood(m) {
      wireMat.color.setHex(m.wireColor);
      wireMat.emissive.setHex(m.wireEmissive || 0);
      wireMat.emissiveIntensity = m.wireEmInt || 0;
      wireMat.roughness = m.wireEmInt > 0 ? 0.18 : 0.24;
      shackleMat.color.setHex(m.shackleColor);
      shackleMat.emissive.setHex(m.shackleEmissive || 0);
      shackleMat.emissiveIntensity = m.shackleEmInt || 0;
    },
    update(pivot) {
      pivot.updateMatrixWorld(true);
      let avgLen = 0;
      for (let i = 0; i < wireRig.length; i++) {
        const wr = wireRig[i];
        wr.eyelet.getWorldPosition(tmpA);
        tmpB.copy(wr.ceil);
        tmpDir.subVectors(tmpB, tmpA);
        const len = Math.max(0.05, tmpDir.length());
        avgLen += len;
        wr.cable.position.addVectors(tmpA, tmpB).multiplyScalar(0.5);
        wr.cable.scale.set(1, len, 1);
        wr.cable.quaternion.setFromUnitVectors(upVec, tmpDir.multiplyScalar(1 / len));
      }
      const rep = Math.max(4, (avgLen / Math.max(1, wireRig.length)) * 7.0);
      if (Math.abs(rep - lastRopeRep) > 0.05) { ropeTex.repeat.y = rep; lastRopeRep = rep; }
    }
  };
}

/* ---------- Real-time dual studio shadow projector (exact 3D silhouette, blurs smoothly, zero PCF overhead) ---------- */
export function createShadowRig(renderer, scene, L) {
  const floorSize = 128, wallW = 128, wallH = 192;
  const rtOpts = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, type: THREE.UnsignedByteType, depthBuffer: true };
  const rtBlurOpts = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, type: THREE.UnsignedByteType, depthBuffer: false };

  const rtFloorRaw = new THREE.WebGLRenderTarget(floorSize, floorSize, rtOpts);
  const rtFloorTmp = new THREE.WebGLRenderTarget(floorSize, floorSize, rtBlurOpts);
  const rtFloorOut = new THREE.WebGLRenderTarget(floorSize, floorSize, rtBlurOpts);

  const rtWallRaw = new THREE.WebGLRenderTarget(wallW, wallH, rtOpts);
  const rtWallTmp = new THREE.WebGLRenderTarget(wallW, wallH, rtBlurOpts);
  const rtWallOut = new THREE.WebGLRenderTarget(wallW, wallH, rtBlurOpts);

  const silMat = makeShadowSilMat();
  const blurMat = makeBlurMat();
  const blurScene = new THREE.Scene(), blurCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  blurScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blurMat));

  // Floor shadow plane sitting gracefully beneath the rear wing tip
  const floorPlaneMat = makeShadowPlaneMat(rtFloorOut.texture, [0, 0, 0], 0.42);
  const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 3.6), floorPlaneMat);
  floorMesh.rotation.x = -PI / 2;
  floorMesh.position.set(0.24, -L / 2 - 0.16, -0.08);
  floorMesh.renderOrder = -1;
  floorMesh.layers.set(1);
  scene.add(floorMesh);

  // Subtle infinity-wall cast shadow floating cleanly behind the hanging car (offset from upper-left key light)
  const wallPlaneMat = makeShadowPlaneMat(rtWallOut.texture, [0, 0, 0], 0.165);
  const wallMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.9, 5.8), wallPlaneMat);
  wallMesh.position.set(0.46, -0.22, -1.75);
  wallMesh.renderOrder = -2;
  wallMesh.layers.set(1);
  scene.add(wallMesh);

  // Overhead orthographic camera (floor silhouette; explicit up prevents gimbal singularity)
  const floorCam = new THREE.OrthographicCamera(-2.2, 2.2, 1.8, -1.8, 0.1, 14);
  floorCam.up.set(0, 0, -1);
  floorCam.position.set(-0.35, L / 2 + 3.2, 0.45);
  floorCam.lookAt(0, -L / 2, 0);
  floorCam.layers.disable(1);

  // Front-left orthographic camera aligned with studio key light (-4, 7, 10) for wall shadow
  const wallCam = new THREE.OrthographicCamera(-1.9, 1.9, 2.85, -2.85, 0.5, 22);
  wallCam.position.set(-1.35, 0.95, 8.5);
  wallCam.lookAt(0, -0.05, 0);
  wallCam.layers.disable(1);

  function blurPass(raw, tmp, out, rx, ry, radius) {
    blurMat.uniforms.tIn.value = raw.texture;
    blurMat.uniforms.uStep.value.set(radius / rx, 0);
    renderer.setRenderTarget(tmp); renderer.clear(); renderer.render(blurScene, blurCam);
    blurMat.uniforms.tIn.value = tmp.texture;
    blurMat.uniforms.uStep.value.set(0, radius / ry);
    renderer.setRenderTarget(out); renderer.clear(); renderer.render(blurScene, blurCam);
    // Second pass for ultra-smooth velvety studio penumbra (zero harsh edge bands)
    blurMat.uniforms.tIn.value = out.texture;
    blurMat.uniforms.uStep.value.set((radius * 1.4) / rx, 0);
    renderer.setRenderTarget(tmp); renderer.clear(); renderer.render(blurScene, blurCam);
    blurMat.uniforms.tIn.value = tmp.texture;
    blurMat.uniforms.uStep.value.set(0, (radius * 1.4) / ry);
    renderer.setRenderTarget(out); renderer.clear(); renderer.render(blurScene, blurCam);
  }

  let baseFloorA = 0.26, baseWallA = 0.105, lastSig = '';
  return {
    setMood(m) {
      floorPlaneMat.uniforms.uColor.value.setRGB(m.floorShadowTint[0], m.floorShadowTint[1], m.floorShadowTint[2]);
      wallPlaneMat.uniforms.uColor.value.setRGB(m.wallShadowTint[0], m.wallShadowTint[1], m.wallShadowTint[2]);
      baseFloorA = m.floorShadowAlpha;
      baseWallA = m.wallShadowAlpha;
      wallMesh.visible = baseWallA > 0.005;
      lastSig = '';
    },
    setAlphas(floorA, wallA) {
      baseFloorA = floorA;
      baseWallA = wallA;
      wallMesh.visible = baseWallA > 0.005;
    },
    update(camera, ang, pendX, pendZ, dropY, force) {
      // Dynamic proximity fade: shadow softens & fades gracefully as car drops from URL bar or swings higher
      const heightProx = Math.max(0, Math.min(1, 1 - dropY / 4.2));
      const swingLift = Math.abs(pendX) * 1.2 + Math.abs(pendZ) * 1.5;
      const proxPow = heightProx * heightProx;
      floorPlaneMat.uniforms.uAlpha.value = baseFloorA * proxPow * Math.max(0.55, 1 - swingLift * 0.65);
      floorPlaneMat.uniforms.uScale.value = 1.0 + (1 - heightProx) * 0.42 + swingLift * 0.14;
      floorPlaneMat.uniforms.uShift.value.set(pendX * 0.28, -pendZ * 0.22);

      const wallProx = Math.max(0, Math.min(1, 1 - dropY / 5.5));
      wallPlaneMat.uniforms.uAlpha.value = baseWallA * wallProx * (0.65 + 0.35 * wallProx);
      wallPlaneMat.uniforms.uShift.value.set(pendX * 0.12, -pendZ * 0.08);

      const sig = `${Math.round(ang * 250)}|${Math.round(pendX * 250)}|${Math.round(pendZ * 250)}|${Math.round(dropY * 40)}`;
      if (!force && sig === lastSig) return;
      lastSig = sig;

      const prevMat = scene.overrideMaterial;
      scene.overrideMaterial = silMat;
      renderer.setClearColor(0x000000, 0);

      // 1. Floor shadow silhouette + soft penumbra
      renderer.setRenderTarget(rtFloorRaw); renderer.clear(); renderer.render(scene, floorCam);
      // 2. Wall cast shadow silhouette (only when visible in current mood)
      if (wallMesh.visible && baseWallA > 0.005) {
        renderer.setRenderTarget(rtWallRaw); renderer.clear(); renderer.render(scene, wallCam);
      }
      scene.overrideMaterial = prevMat;

      blurPass(rtFloorRaw, rtFloorTmp, rtFloorOut, floorSize, floorSize, 2.6 - heightProx * 0.8);
      if (wallMesh.visible && baseWallA > 0.005) {
        blurPass(rtWallRaw, rtWallTmp, rtWallOut, wallW, wallH, 3.6);
      }
      renderer.setRenderTarget(null);
      void camera;
    }
  };
}

/* Tiny procedural 2x2 twill carbon-fibre weave (zero network bytes, seamless tiling on body panels) */
export function createWeaveTextures() {
  const s = 32;
  const cv = document.createElement('canvas'); cv.width = s; cv.height = s;
  const ctx = cv.getContext('2d');
  const bv = document.createElement('canvas'); bv.width = s; bv.height = s;
  const bctx = bv.getContext('2d');
  const cell = s / 4; // 4x4 twill pattern repeat
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const phase = (x + y) % 4;
      const hi = phase < 2;
      const g = ctx.createLinearGradient(
        hi ? x * cell : x * cell,
        hi ? y * cell : y * cell,
        hi ? (x + 1) * cell : x * cell,
        hi ? y * cell : (y + 1) * cell
      );
      if (hi) {
        g.addColorStop(0.0, '#101415');
        g.addColorStop(0.5, '#343c40');
        g.addColorStop(1.0, '#101415');
      } else {
        g.addColorStop(0.0, '#0c0f10');
        g.addColorStop(0.5, '#202629');
        g.addColorStop(1.0, '#0c0f10');
      }
      ctx.fillStyle = g;
      ctx.fillRect(x * cell, y * cell, cell, cell);
      bctx.fillStyle = hi ? '#d8d8d8' : '#3a3a3a';
      bctx.fillRect(x * cell, y * cell, cell, cell);
    }
  }
  const map = new THREE.CanvasTexture(cv);
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(52, 52);
  map.colorSpace = THREE.SRGBColorSpace;
  const bump = new THREE.CanvasTexture(bv);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping; bump.repeat.set(52, 52);
  return { map, bump };
}

const DECAL_MAT_PATTERNS = ['decals', 'number_', 'sw_decals'];

export function placeCar(root, rig, samples, renderer, cfg, isLowEnd, reuseTransform) {
  const L = cfg.length;
  const isNeutral = (cfg.livery || 'neutral') !== 'original';
  const neutralCol = new THREE.Color(cfg.neutralColor || '#101514');
  let placement;
  if (reuseTransform) {
    root.quaternion.copy(reuseTransform.quaternion);
    root.scale.copy(reuseTransform.scale);
    root.position.copy(reuseTransform.position);
    root.updateMatrixWorld(true);
    placement = reuseTransform;
  } else {
    const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
    const qUp = new THREE.Quaternion().setFromAxisAngle(X, PI / 2);
    const n = new THREE.Vector3().fromArray(NOSE[cfg.nose] || NOSE['+z']).applyQuaternion(qUp);
    const qYaw = new THREE.Quaternion().setFromAxisAngle(Z, Math.atan2(n.x, n.y));
    root.quaternion.copy(qYaw).multiply(qUp);
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root), size = box.getSize(new THREE.Vector3());
    root.scale.setScalar(L / size.y); root.updateMatrixWorld(true);
    box.setFromObject(root);
    const c = box.getCenter(new THREE.Vector3());
    root.position.set(-c.x, -c.y, -c.z); root.updateMatrixWorld(true);
  }

  const meshes = [];
  const paintMats = [], carbonMats = [], allTextures = [], hiddenMats = [];
  const texSeen = new Set();
  let total = 0;
  const anisoCap = isLowEnd ? 4 : 8;
  const maxAniso = Math.min(anisoCap, renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 1);

  root.traverse((o) => {
    if (!o.isMesh) return;
    meshes.push(o);
    o.frustumCulled = false;
    const matsArr = Array.isArray(o.material) ? o.material : [o.material];
    const hasDecalOnly = matsArr.length > 0 && matsArr.every((m) => {
      const nm = (m && m.name || '').toLowerCase();
      return DECAL_MAT_PATTERNS.some((p) => nm.indexOf(p) >= 0);
    });
    if (isNeutral && hasDecalOnly) {
      o.visible = false;
      matsArr.forEach((m) => { if (m && m.name && !hiddenMats.includes(m.name)) hiddenMats.push(m.name); });
      return;
    }
    matsArr.forEach((m) => {
      if (!m) return;
      const nm = (m.name || '').toLowerCase();
      if (nm.indexOf('paint') >= 0) {
        if (isNeutral) {
          m.map = null;
          m.color.copy(neutralCol);
          m.needsUpdate = true;
        }
        m.metalness = 0.45; m.roughness = 0.12;
        if (m.isMeshPhysicalMaterial) { m.clearcoat = 1.0; m.clearcoatRoughness = 0.04; }
        m.envMapIntensity = 2.15;
        if (!paintMats.includes(m)) paintMats.push(m);
      } else if (nm.indexOf('carbon') >= 0) {
        m.metalness = 0.22; m.roughness = 0.28;
        if (m.isMeshPhysicalMaterial) { m.clearcoat = 0.65; m.clearcoatRoughness = 0.12; }
        m.envMapIntensity = 1.75;
        if (!carbonMats.includes(m)) carbonMats.push(m);
      } else if (nm.indexOf('decals') >= 0 || nm.indexOf('number_') >= 0) {
        m.metalness = 0.04; m.roughness = 0.38;
        if (m.isMeshPhysicalMaterial) { m.clearcoat = 0.35; m.clearcoatRoughness = 0.18; }
        m.envMapIntensity = 0.90;
      } else if (nm.indexOf('sidewall') >= 0) {
        if (isNeutral) { m.map = null; m.color.setHex(0x181a1b); m.needsUpdate = true; }
        m.metalness = 0.0; m.roughness = 0.68;
        if (m.isMeshPhysicalMaterial) m.specularIntensity = 0.42;
        m.envMapIntensity = 1.05;
      } else if (nm.indexOf('mirror') >= 0) {
        m.metalness = 0.95; m.roughness = 0.06;
        if (m.isMeshPhysicalMaterial && m.specularColor) m.specularColor.setRGB(1, 1, 1);
        m.envMapIntensity = 1.6;
      } else if (nm.indexOf('glass') >= 0) {
        m.metalness = 0.08; m.roughness = 0.08;
        if (m.isMeshPhysicalMaterial) { m.clearcoat = 1.0; m.clearcoatRoughness = 0.04; if (m.specularColor) m.specularColor.setRGB(1, 1, 1); }
        m.envMapIntensity = 1.5;
      } else if (nm.indexOf('chrome') >= 0) {
        m.metalness = 0.96; m.roughness = 0.14; m.envMapIntensity = 1.75;
      } else if (nm.indexOf('wheel_hub') >= 0) {
        m.metalness = 0.55; m.roughness = 0.28; m.envMapIntensity = 1.75;
      } else if (nm.indexOf('discs') >= 0) {
        m.metalness = 0.55; m.roughness = 0.42; m.envMapIntensity = 1.25;
      } else if (nm.indexOf('rear_light') >= 0) {
        m.metalness = 0.1; m.roughness = 0.18;
        if (m.isMeshPhysicalMaterial) { m.clearcoat = 0.9; m.clearcoatRoughness = 0.08; }
        m.envMapIntensity = 1.35;
      } else if (nm.indexOf('detail') >= 0 || nm.indexOf('generics') >= 0) {
        m.metalness = 0.32; m.roughness = 0.38; m.envMapIntensity = 1.3;
      } else if (nm.indexOf('cinture') >= 0) {
        if (isNeutral) { m.map = null; m.color.setHex(0x232628); m.needsUpdate = true; }
        m.metalness = 0.0; m.roughness = 0.78; m.envMapIntensity = 0.85;
      } else if (nm.indexOf('steeringwheel') >= 0) {
        m.metalness = 0.15; m.roughness = 0.45; m.envMapIntensity = 1.1;
      } else if (nm.indexOf('lcd') >= 0 || nm.indexOf('clearled') >= 0) {
        m.metalness = 0.0; m.roughness = 0.25; m.envMapIntensity = 1.0;
      } else if (isNeutral && nm.indexOf('redbull_color') >= 0) {
        m.map = null; m.color.copy(neutralCol); m.needsUpdate = true;
      }
      if (m.envMapIntensity !== undefined) m.envMapIntensity *= cfg.env;
      ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'specularColorMap', 'specularIntensityMap'].forEach((k) => {
        const tex = m[k];
        if (!tex) return;
        if (tex.anisotropy !== maxAniso) { tex.anisotropy = maxAniso; tex.needsUpdate = true; }
        if (!texSeen.has(tex)) { texSeen.add(tex); allTextures.push(tex); }
      });
    });
    total += o.geometry.attributes.position.count;
  });

  // Sample vertices for tracking box (recomputed on swap for exact full-model hull)
  samples.length = 0;
  const stride = Math.max(1, Math.floor(total / 20000));
  const all = [], v = new THREE.Vector3();
  meshes.forEach((o) => {
    if (!o.visible) return;
    const pa = o.geometry.attributes.position;
    for (let i = 0; i < pa.count; i += stride) {
      v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld);
      all.push(v.clone());
    }
  });
  let dz = 0;
  if (!reuseTransform) {
    let ymax = -1e9;
    all.forEach((p) => { if (p.y > ymax) ymax = p.y; });
    let tipZ = 0, tn = 0;
    all.forEach((p) => { if (p.y > ymax - 0.02 * L) { tipZ += p.z; tn++; } });
    dz = (cfg.alignNose && tn ? tipZ / tn : 0) - cfg.pivotZ;
    root.position.z -= dz; root.updateMatrixWorld(true);
    placement = {
      quaternion: root.quaternion.clone(),
      scale: root.scale.clone(),
      position: root.position.clone(),
      dz
    };
  }
  const keep = Math.max(1, Math.floor(all.length / 700));
  for (let i = 0; i < all.length; i += keep) {
    const p2 = all[i].clone(); p2.z -= dz; samples.push(p2);
  }
  if (rig) rig.add(root);
  return { placement, paintMats, carbonMats, allTextures, hiddenMats };
}

export function disposeModel(root) {
  if (!root) return;
  const geos = new Set(), mats = new Set(), texs = new Set();
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (o.geometry) geos.add(o.geometry);
    (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
      if (!m) return;
      mats.add(m);
      Object.values(m).forEach((val) => { if (val && val.isTexture) texs.add(val); });
    });
  });
  texs.forEach((t) => t.dispose());
  mats.forEach((m) => m.dispose());
  geos.forEach((g) => g.dispose());
  if (root.parent) root.parent.remove(root);
}
