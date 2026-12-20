import * as THREE from 'three';

const FULLSCREEN_VERT = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';

export function makeMaskMat(L) {
  return new THREE.ShaderMaterial({
    uniforms: { uY0: { value: -L / 2 }, uY1: { value: L / 2 } },
    vertexShader: 'uniform float uY0,uY1; varying float vF; void main(){ vec4 wp=modelMatrix*vec4(position,1.); vF=1.-(wp.y-uY0)/(uY1-uY0); gl_Position=projectionMatrix*viewMatrix*wp; }',
    fragmentShader: 'varying float vF; void main(){ gl_FragColor=vec4(vF,0.,0.,1.); }'
  });
}

export function makeShadowSilMat() {
  return new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide });
}

export function makeBlurMat() {
  return new THREE.ShaderMaterial({
    uniforms: {
      tIn: { value: null },
      uStep: { value: new THREE.Vector2(1 / 128, 0) }
    },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: [
      'precision highp float;',
      'uniform sampler2D tIn; uniform vec2 uStep; varying vec2 vUv;',
      'void main(){',
      '  float a = texture2D(tIn, vUv).a * 0.227027;',
      '  a += texture2D(tIn, clamp(vUv + uStep * 1.384615, 0., 1.)).a * 0.316216;',
      '  a += texture2D(tIn, clamp(vUv - uStep * 1.384615, 0., 1.)).a * 0.316216;',
      '  a += texture2D(tIn, clamp(vUv + uStep * 3.230769, 0., 1.)).a * 0.070270;',
      '  a += texture2D(tIn, clamp(vUv - uStep * 3.230769, 0., 1.)).a * 0.070270;',
      '  gl_FragColor = vec4(0., 0., 0., a);',
      '}'
    ].join('\n'),
    depthTest: false, depthWrite: false
  });
}

export function makeShadowPlaneMat(tex, tint, alpha) {
  return new THREE.ShaderMaterial({
    uniforms: {
      tShadow: { value: tex },
      uColor: { value: new THREE.Color(tint[0], tint[1], tint[2]) },
      uAlpha: { value: alpha },
      uShift: { value: new THREE.Vector2(0, 0) },
      uScale: { value: 1 }
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: [
      'precision highp float;',
      'uniform sampler2D tShadow; uniform vec3 uColor; uniform float uAlpha, uScale; uniform vec2 uShift; varying vec2 vUv;',
      'void main(){',
      '  vec2 uv = (vUv - 0.5) / max(0.35, uScale) + 0.5 - uShift;',
      '  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;',
      '  float edge = smoothstep(0.0, 0.14, uv.x) * smoothstep(1.0, 0.86, uv.x) * smoothstep(0.0, 0.14, uv.y) * smoothstep(1.0, 0.86, uv.y);',
      '  float a = texture2D(tShadow, uv).a * edge * uAlpha;',
      '  if (a < 0.002) discard;',
      '  gl_FragColor = vec4(0.0, 0.0, 0.0, a);',
      '}'
    ].join('\n'),
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide
  });
}

export function makeFluidAdvectMat(hasFloatRT, fw, fh) {
  return new THREE.ShaderMaterial({
    uniforms: {
      tPrev: { value: null },
      tObs: { value: null },
      uRes: { value: new THREE.Vector2(fw, fh) },
      uDt: { value: 1 / 60 },
      uPtr: { value: new THREE.Vector2(-10, -10) },
      uPrevPtr: { value: new THREE.Vector2(-10, -10) },
      uPtrVel: { value: new THREE.Vector2(0, 0) },
      uPtrActive: { value: 0 },
      uSigned: { value: hasFloatRT ? 0 : 1 },
      uInit: { value: 1 },
      uObsEnabled: { value: 0 }
    },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: [
      'precision highp float;',
      'uniform sampler2D tPrev, tObs; uniform vec2 uRes, uPtr, uPrevPtr, uPtrVel; uniform float uDt, uPtrActive, uSigned, uInit, uObsEnabled;',
      'varying vec2 vUv;',
      'vec4 dec(vec4 c){ if(uSigned>.5) c.rg=(c.rg-.5)*2.; return c; }',
      'vec4 enc(vec4 c){ c.rg=clamp(c.rg,-1.,1.); c.ba=clamp(c.ba,0.,1.); if(uSigned>.5) c.rg=c.rg*.5+.5; return c; }',
      'float segDist(vec2 p, vec2 a, vec2 b){ vec2 pa=p-a, ba=b-a; float h=clamp(dot(pa,ba)/max(dot(ba,ba),1e-6),0.,1.); return length(pa-ba*h); }',
      'float obsAt(vec2 uv){ return uObsEnabled>.5 ? step(0.35, texture2D(tObs, uv).a) : 0.; }',
      'void main(){',
      '  if (uInit > 0.5) { gl_FragColor = enc(vec4(0.)); return; }',
      '  vec2 tex = 1.0 / uRes;',
      '  float solid = obsAt(vUv);',
      '  vec4 cur = dec(texture2D(tPrev, vUv));',
      '  vec2 asp = vec2(uRes.y / uRes.x, 1.0);',
      '  vec2 advUv = clamp(vUv - cur.rg * asp * uDt * 0.42, 0.0, 1.0);',
      '  vec4 a0 = dec(texture2D(tPrev, advUv));',
      '  vec4 ax1 = dec(texture2D(tPrev, clamp(advUv + vec2(tex.x, 0.), 0., 1.)));',
      '  vec4 ax0 = dec(texture2D(tPrev, clamp(advUv - vec2(tex.x, 0.), 0., 1.)));',
      '  vec4 ay1 = dec(texture2D(tPrev, clamp(advUv + vec2(0., tex.y), 0., 1.)));',
      '  vec4 ay0 = dec(texture2D(tPrev, clamp(advUv - vec2(0., tex.y), 0., 1.)));',
      '  vec4 s = mix(a0, (ax1 + ax0 + ay1 + ay0) * 0.25, 0.14);',
      // Subtle curl + aerodynamic slip tangential deflection around car silhouette
      '  vec2 grad = vec2(ax1.b - ax0.b, ay1.b - ay0.b);',
      '  s.rg += vec2(-grad.y, grad.x) * (1.8 + 2.4 * s.a) * uDt;',
      '  s.g += 0.015 * s.b * uDt;',
      '  if (uObsEnabled > 0.5) {',
      '    float oR = obsAt(clamp(vUv + vec2(tex.x * 2., 0.), 0., 1.));',
      '    float oL = obsAt(clamp(vUv - vec2(tex.x * 2., 0.), 0., 1.));',
      '    float oU = obsAt(clamp(vUv + vec2(0., tex.y * 2.), 0., 1.));',
      '    float oD = obsAt(clamp(vUv - vec2(0., tex.y * 2.), 0., 1.));',
      '    vec2 oN = vec2(oL - oR, oD - oU);',
      '    float oLen = length(oN);',
      '    if (oLen > 0.01) {',
      '      oN /= oLen;',
      '      float into = dot(s.rg, oN);',
      '      if (into < 0.0) s.rg -= oN * into * 1.60;',
      '      s.rg += oN * 0.055 * s.b;',
      '    }',
      '  }',
      '  float k = uDt * 60.0;',
      '  s.rg *= pow(0.942, k);',
      '  s.b  *= pow(0.950, k);',
      '  s.a  *= pow(0.935, k);',
      '  if (uPtrActive > 0.001) {',
      '    vec2 p = vUv * vec2(uRes.x / uRes.y, 1.0);',
      '    vec2 a = uPrevPtr * vec2(uRes.x / uRes.y, 1.0);',
      '    vec2 b = uPtr * vec2(uRes.x / uRes.y, 1.0);',
      '    float d = segDist(p, a, b);',
      '    float speed = clamp(length(uPtrVel) * 1.35, 0.0, 1.0);',
      '    float rad = mix(0.020, 0.036, speed);',
      '    float splat = exp(-(d * d) / (rad * rad)) * uPtrActive;',
      // Asymptotic soft accumulation prevents flat-top plateaus & punched-out contour holes at any speed
      '    s.rg += uPtrVel * splat * 1.15;',
      '    s.b = s.b + (1.0 - s.b) * splat * (0.28 + 0.24 * speed);',
      '    s.a = s.a + (1.0 - s.a) * splat * (0.24 + 0.34 * speed);',
      '  }',
      // Damp velocity inside solid car boundary so smoke parts cleanly around the wings & wheels
      '  if (solid > 0.5) { s.rg *= 0.15; s.b *= 0.55; }',
      '  gl_FragColor = enc(s);',
      '}'
    ].join('\n'),
    depthTest: false, depthWrite: false
  });
}

export function makeFluidDivMat(fw, fh) {
  return new THREE.ShaderMaterial({
    uniforms: {
      tVel: { value: null },
      tObs: { value: null },
      uRes: { value: new THREE.Vector2(fw, fh) },
      uObsEnabled: { value: 0 }
    },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: [
      'precision highp float;',
      'uniform sampler2D tVel, tObs; uniform vec2 uRes; uniform float uObsEnabled; varying vec2 vUv;',
      'float obsAt(vec2 uv){ return uObsEnabled>.5 ? step(0.35, texture2D(tObs, uv).a) : 0.; }',
      'void main(){',
      '  vec2 t = 1.0 / uRes;',
      '  vec2 vC = texture2D(tVel, vUv).rg;',
      '  float vR = obsAt(clamp(vUv + vec2(t.x,0.),0.,1.))>.5 ? 0. : texture2D(tVel, clamp(vUv + vec2(t.x,0.),0.,1.)).r;',
      '  float vL = obsAt(clamp(vUv - vec2(t.x,0.),0.,1.))>.5 ? 0. : texture2D(tVel, clamp(vUv - vec2(t.x,0.),0.,1.)).r;',
      '  float vU = obsAt(clamp(vUv + vec2(0.,t.y),0.,1.))>.5 ? 0. : texture2D(tVel, clamp(vUv + vec2(0.,t.y),0.,1.)).g;',
      '  float vD = obsAt(clamp(vUv - vec2(0.,t.y),0.,1.))>.5 ? 0. : texture2D(tVel, clamp(vUv - vec2(0.,t.y),0.,1.)).g;',
      '  if (obsAt(vUv) > 0.5) { gl_FragColor = vec4(0., 0., 0., 1.); return; }',
      '  float div = 0.5 * ((vR - vL) + (vU - vD));',
      '  gl_FragColor = vec4(div, 0., 0., 1.);',
      '}'
    ].join('\n'),
    depthTest: false, depthWrite: false
  });
}

export function makeFluidJacobiMat(fw, fh) {
  return new THREE.ShaderMaterial({
    uniforms: {
      tP: { value: null },
      tDiv: { value: null },
      uRes: { value: new THREE.Vector2(fw, fh) }
    },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: [
      'precision highp float;',
      'uniform sampler2D tP, tDiv; uniform vec2 uRes; varying vec2 vUv;',
      'void main(){',
      '  vec2 t = 1.0 / uRes;',
      '  float pR = texture2D(tP, clamp(vUv + vec2(t.x,0.),0.,1.)).r;',
      '  float pL = texture2D(tP, clamp(vUv - vec2(t.x,0.),0.,1.)).r;',
      '  float pU = texture2D(tP, clamp(vUv + vec2(0.,t.y),0.,1.)).r;',
      '  float pD = texture2D(tP, clamp(vUv - vec2(0.,t.y),0.,1.)).r;',
      '  float div = texture2D(tDiv, vUv).r;',
      '  float p = (pL + pR + pD + pU - div) * 0.25;',
      '  gl_FragColor = vec4(p, 0., 0., 1.);',
      '}'
    ].join('\n'),
    depthTest: false, depthWrite: false
  });
}

export function makeFluidGradMat(fw, fh) {
  return new THREE.ShaderMaterial({
    uniforms: {
      tVel: { value: null },
      tP: { value: null },
      tObs: { value: null },
      uRes: { value: new THREE.Vector2(fw, fh) },
      uObsEnabled: { value: 0 }
    },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: [
      'precision highp float;',
      'uniform sampler2D tVel, tP, tObs; uniform vec2 uRes; uniform float uObsEnabled; varying vec2 vUv;',
      'void main(){',
      '  vec2 t = 1.0 / uRes;',
      '  vec4 s = texture2D(tVel, vUv);',
      '  if (uObsEnabled > 0.5 && texture2D(tObs, vUv).a > 0.35) { gl_FragColor = vec4(s.rg * 0.1, s.b, s.a); return; }',
      '  float pR = texture2D(tP, clamp(vUv + vec2(t.x,0.),0.,1.)).r;',
      '  float pL = texture2D(tP, clamp(vUv - vec2(t.x,0.),0.,1.)).r;',
      '  float pU = texture2D(tP, clamp(vUv + vec2(0.,t.y),0.,1.)).r;',
      '  float pD = texture2D(tP, clamp(vUv - vec2(0.,t.y),0.,1.)).r;',
      '  s.rg -= 0.5 * vec2(pR - pL, pU - pD);',
      '  gl_FragColor = s;',
      '}'
    ].join('\n'),
    depthTest: false, depthWrite: false
  });
}

export function makeFxMat(hasFloatRT, fw, fh) {
  return new THREE.ShaderMaterial({
    uniforms: {
      tColor: { value: null }, tMask: { value: null }, tFluid: { value: null }, tLoupe: { value: null },
      uFluidSigned: { value: hasFloatRT ? 0 : 1 },
      uRes: { value: new THREE.Vector2(2, 2) },
      uFluidRes: { value: new THREE.Vector2(fw, fh) },
      uK: { value: 1 }, uFxMix: { value: 1 }, uUseMask: { value: 1 },
      uBB: { value: new THREE.Vector4(200, 90, 520, 830) },
      uIntro: { value: -1 }, uGA: { value: 0 }, uGB: { value: 0 },
      uScan: { value: -1 }, uDots: { value: 0 }, uSeed: { value: 0 },
      // Smooth 3-mood crossfade weights (studio, carbon, tunnel), cyclorama depth, mode pulse & loupe lens
      uMood: { value: 0 },
      uMoodW: { value: new THREE.Vector3(1, 0, 0) },
      uMoodPulse: { value: 0 },
      uBgBase: { value: new THREE.Color(0.978, 0.980, 0.982) },
      uBgTop: { value: new THREE.Color(0.922, 0.928, 0.936) },
      uBgPool: { value: new THREE.Color(1.0, 1.0, 1.0) },
      uBgEdge: { value: new THREE.Color(0.938, 0.942, 0.948) },
      uSmoke: { value: new THREE.Color(0.64, 0.71, 0.72) },
      uHair: { value: new THREE.Color(0.22, 0.48, 0.41) },
      uLoupe: { value: new THREE.Vector3(-1000, -1000, 0) } // xy in stage px (top-left origin), z = opacity
    },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: [
      'precision highp float;',
      'uniform sampler2D tColor,tMask,tFluid,tLoupe; uniform float uFluidSigned, uFxMix, uUseMask, uMood, uMoodPulse; uniform vec2 uRes, uFluidRes; uniform float uK; uniform vec4 uBB;',
      'uniform float uIntro,uGA,uGB,uScan,uDots,uSeed; uniform vec3 uMoodW, uBgBase, uBgTop, uBgPool, uBgEdge, uSmoke, uHair, uLoupe; varying vec2 vUv;',
      'float hash21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }',
      'float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash21(i),hash21(i+vec2(1.,0.)),f.x),mix(hash21(i+vec2(0.,1.)),hash21(i+vec2(1.,1.)),f.x),f.y); }',
      'vec2 r2uv(vec2 r){ return vec2(r.x*uK/uRes.x, 1.-r.y*uK/uRes.y); }',
      'vec4 mk(vec2 r){ return uUseMask>.5 ? texture2D(tMask,r2uv(r)) : vec4(0.,0.,0.,texture2D(tColor,r2uv(r)).a); }',
      'vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }',
      // Photographic studio cyclorama with radial key-light halo, ceiling wash, corner vignette & anti-banding dither
      'vec3 bgAt(vec2 r){',
      '  vec2 uv = r2uv(r);',
      '  float tf = 1.0 - smoothstep(0.0, 290.0, r.y);',
      '  vec3 c = mix(uBgBase, uBgTop, tf * 0.85);',
      '  vec2 q = (uv - vec2(0.5, 0.50)) * vec2(1.15, 0.92);',
      '  float halo = exp(-dot(q, q) * 3.6);',
      '  float ceilGlow = exp(-pow((uv.x - 0.5) * 1.45, 2.0)) * smoothstep(0.55, 1.0, uv.y);',
      '  float vig = smoothstep(0.42, 1.18, length((uv - 0.5) * vec2(1.38, 1.15)));',
      '  c = mix(c, uBgPool, halo * (0.42 + 0.28 * (1.0 - uMoodW.x)));',
      '  c += (uBgTop - uBgBase) * ceilGlow * 0.32;',
      '  c = mix(c, uBgEdge, vig * (0.58 + 0.24 * (1.0 - uMoodW.x)));',
      '  c += ((hash21(r) - 0.5) / 255.0) * (0.25 + 0.95 * (1.0 - uMoodW.x));',
      '  return c;',
      '}',
      'vec3 sceneAt(vec2 r){ vec4 c=texture2D(tColor,r2uv(r)); vec3 car=pow(aces(c.rgb),vec3(1./2.2)); return car+bgAt(r)*(1.-c.a); }',
      'float lumOf(vec3 c){ return dot(c,vec3(.299,.587,.114)); }',
      // Smooth anti-aliased edge dilation for silhouette aura & clean contour framing
      'float edgeDil(vec2 p, float rad){ float b=0.; for(int i=0;i<8;i++){ float a=float(i)*0.785398; b+=mk(p+vec2(cos(a),sin(a))*rad).a; } return b/8.0; }',
      // Smoothly crossfaded per-mode palette helpers (0=Studio white gallery, 1=Carbon cryo showroom, 2=Tunnel warm CFD)
      'vec3 accentCol(){ return uMoodW.x*vec3(0.18,0.56,0.47) + uMoodW.y*vec3(0.32,0.88,0.82) + uMoodW.z*vec3(0.96,0.56,0.18); }',
      'vec3 accentCore(){ return uMoodW.x*vec3(0.88,0.96,0.94) + uMoodW.y*vec3(0.86,0.98,1.0) + uMoodW.z*vec3(1.0,0.86,0.56); }',
      'vec3 thermalMap(float t){',
      '  vec3 c0=vec3(0.08,0.11,0.24), c1=vec3(0.24,0.18,0.34), c2=vec3(0.76,0.26,0.12), c3=vec3(0.98,0.62,0.18), c4=vec3(1.0,0.92,0.72);',
      '  if(t<0.30) return mix(c0,c1,t/0.30);',
      '  if(t<0.58) return mix(c1,c2,(t-0.30)/0.28);',
      '  if(t<0.82) return mix(c2,c3,(t-0.58)/0.24);',
      '  return mix(c3,c4,(t-0.82)/0.18);',
      '}',
      // Iconic full-screen crosshair-matrix flash + bar-dithered car + block dissolve, smoothly blended per mode
      'vec3 introLook(vec2 p,float ph,vec3 clean,float lum,float inCar){',
      '  vec3 fldA = uMoodW.x*vec3(0.914,0.149,0.031) + uMoodW.y*vec3(0.05,0.30,0.36) + uMoodW.z*vec3(0.90,0.42,0.07);',
      '  vec3 fldMark = uMoodW.x*vec3(0.07,0.01,0.0) + uMoodW.y*vec3(0.46,0.96,0.90) + uMoodW.z*vec3(0.11,0.04,0.01);',
      '  vec3 barDark = uMoodW.x*vec3(0.02,0.02,0.02) + uMoodW.y*vec3(0.03,0.05,0.07) + uMoodW.z*vec3(0.06,0.035,0.02);',
      '  vec3 barLight = uMoodW.x*vec3(0.99,0.99,0.99) + uMoodW.y*vec3(0.84,0.98,0.97) + uMoodW.z*vec3(1.0,0.90,0.72);',
      '  vec3 bgDith = uMoodW.x*vec3(0.98,0.98,0.98) + uMoodW.y*vec3(0.042,0.052,0.066) + uMoodW.z*vec3(0.07,0.055,0.046);',
      '  vec3 dotCol = uMoodW.x*vec3(0.54,0.56,0.56) + uMoodW.y*vec3(0.32,0.88,0.82) + uMoodW.z*vec3(0.96,0.62,0.28);',
      '  if(ph<0.4){',
      '    vec2 c=mod(p,8.)-4.;',
      '    float pl=step(min(abs(c.x),abs(c.y)),0.6)*step(max(abs(c.x),abs(c.y)),2.2);',
      '    vec3 field=mix(fldA,fldMark,pl*0.82);',
      '    float bars=step(fract(p.x/6.),clamp(lum*5.0,0.12,0.9));',
      '    return inCar>0.5 ? mix(barDark,barLight,bars) : field;',
      '  }',
      '  vec2 cc=(floor(p/10.)+0.5)*10.;',
      '  float l2=lumOf(sceneAt(cc)); float ma=mk(cc).a;',
      '  float bars=step(fract(p.x/5.),clamp(l2*5.0,0.1,0.9));',
      '  vec2 g=mod(p,6.)-3.; float dt=step(length(g),0.72);',
      '  vec3 bgc=mix(bgDith,dotCol,dt*0.52);',
      '  vec3 dith=ma>0.5 ? mix(barDark,barLight,bars) : bgc;',
      '  if(ph<0.7) return dith;',
      '  float k=(ph-0.7)/0.3; float h=hash21(floor(p/12.));',
      '  return h<k ? clean : dith;',
      '}',
      'void main(){',
      '  vec2 p=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y)/uK;',
      '  vec4 fl=texture2D(tFluid,r2uv(p)); vec2 fVel=uFluidSigned>.5?(fl.rg-.5)*2.:fl.rg;',
      '  float fDye=fl.b, fEng=fl.a;',
      '  vec2 fDisp=fVel*vec2(-1.,1.)*5.5*(0.25+0.75*fEng);',
      '  vec2 ps=p+fDisp;',
      '  vec4 rawC=texture2D(tColor,r2uv(ps));',
      '  vec3 col=pow(aces(rawC.rgb),vec3(1./2.2))+bgAt(ps)*(1.-rawC.a);',
      '  vec4 m=uUseMask>.5?mk(ps):vec4(0.,0.,0.,rawC.a); float inCar=m.a; float lum=lumOf(col); vec2 bbs=max(vec2(1.),uBB.zw-uBB.xy);',
      '  vec3 acc=accentCol(), accHi=accentCore();',
      // 1. Subtle mode-aware micro-dot pulse (1.38..1.46 s)
      '  if(uDots>.01){',
      '    vec2 g=mod(p,12.)-6.; float dotA=smoothstep(1.3,0.4,length(g));',
      '    vec3 dotCol=uMood<0.5 ? vec3(0.18,0.22,0.22) : (uMood<1.5 ? vec3(0.36,0.88,0.82) : vec3(0.95,0.62,0.28));',
      '    float dAmt=uDots*(uMood<0.5 ? 0.24 : 0.30)*(1.-inCar);',
      '    col=mix(col, dotCol, dotA*dAmt);',
      '  }',
      // 2. Signature per-mode scan sweep (1.25..2.90 s)
      '  if(uScan>-.5 && inCar>.5 && uFxMix>.01){',
      '    float wave=uMood<1.5 ? 0.005*sin(p.x*0.024+uSeed) : 0.009*sin(p.x*0.032+uSeed*1.4);',
      '    float f=m.r+(p.x-0.5*(uBB.x+uBB.z))*0.00022+wave;',
      '    float d=f-uScan;',
      '    float trail=smoothstep(-0.26,-0.008,d)*step(d,0.002);',
      '    vec3 sc=col;',
      '    if(uMood<0.5){',
      // Studio: razor architectural silver-mint laser + subtle drafting blueprint trail
      '      float band=exp(-pow(d/0.011,2.0)); float core=exp(-pow(d/0.0032,2.0));',
      '      vec2 g=abs(fract(p/20.-0.5)-0.5)*20.; float grid=1.-smoothstep(0.35,0.85,min(g.x,g.y));',
      '      vec2 dg=mod(p,8.)-4.; float microDot=smoothstep(1.0,0.2,length(dg));',
      '      sc=mix(sc, mix(sc,vec3(0.94,0.97,0.96),0.26), trail);',
      '      sc=mix(sc, acc, grid*trail*0.32 + microDot*trail*0.16);',
      '      sc=mix(sc, acc, clamp(band*0.85,0.,1.));',
      '      sc=mix(sc, accHi, clamp(core*0.95,0.,1.));',
      '    } else if(uMood<1.5){',
      // Carbon: cryo-cyan LIDAR beam + crisp elevation grid contours
      '      float band=exp(-pow(d/0.016,2.0)); float core=exp(-pow(d/0.0035,2.0));',
      '      vec2 g=abs(fract(p/16.-0.5)-0.5)*16.; float grid=1.-smoothstep(0.3,0.85,min(g.x,g.y));',
      '      float iso=smoothstep(0.42,0.50,abs(fract(lum*6.0+m.r*3.0)-0.5));',
      '      sc=mix(sc, vec3(0.06,0.14,0.18), trail*0.24);',
      '      sc+=acc*(grid*trail*0.38 + iso*trail*0.22);',
      '      sc=mix(sc, acc, clamp(band*0.92,0.,1.));',
      '      sc=mix(sc, accHi, clamp(core*1.15,0.,1.));',
      '    } else {',
      // Tunnel: incandescent amber sweep + false-color CFD thermal trail
      '      float band=exp(-pow(d/0.018,2.0)); float core=exp(-pow(d/0.004,2.0));',
      '      float heat=clamp(lum*1.15 + 0.35*(1.0-smoothstep(-0.22,0.0,d)), 0., 1.);',
      '      vec3 th=thermalMap(heat);',
      '      vec2 g=abs(fract(p/22.-0.5)-0.5)*22.; float grid=1.-smoothstep(0.3,0.8,min(g.x,g.y));',
      '      sc=mix(sc, th, trail*0.42);',
      '      sc+=vec3(1.0,0.72,0.34)*grid*trail*0.24;',
      '      sc=mix(sc, vec3(0.96,0.48,0.12), clamp(band*0.95,0.,1.));',
      '      sc=mix(sc, vec3(1.0,0.92,0.72), clamp(core*1.1,0.,1.));',
      '    }',
      '    col=mix(col, sc, uFxMix);',
      '  }',
      // 3. Clean Transition A (0.90..1.25 s): replaces harsh black blocks with mode-native optical passes
      '  if(uGA>.001){',
      '    float a=uGA;',
      '    vec2 q=(p-uBB.xy)/bbs;',
      '    float slice=floor(p.y/18.0);',
      '    float h=hash21(vec2(slice, floor(uSeed*3.0)));',
      '    float maskBand=smoothstep(0.15,0.55,vnoise(vec2(q.x*3.0+uSeed, slice*0.45)));',
      '    if(uMood<0.5){',
      // Studio: fine architectural diagonal hatch & clean pearl tonal slip
      '      float shift=(h-0.5)*10.0*a*maskBand;',
      '      vec3 slipped=sceneAt(ps+vec2(shift,0.));',
      '      float hatch=smoothstep(0.65,0.95,sin((p.x+p.y)*0.55));',
      '      vec3 outC=mix(col, slipped, 0.72*a*inCar);',
      '      outC=mix(outC, vec3(0.12,0.16,0.16), hatch*0.18*a*maskBand*inCar);',
      '      outC=mix(outC, vec3(0.96,0.98,0.97), (1.-maskBand)*0.16*a*inCar);',
      '      col=outC;',
      '    } else if(uMood<1.5){',
      // Carbon: sleek anamorphic cyan-white prism micro-slip + crisp scanlines
      '      float shift=(h-0.5)*14.0*a*maskBand;',
      '      float rC=sceneAt(ps+vec2(shift+3.5*a,0.)).r;',
      '      float gC=sceneAt(ps+vec2(shift,0.)).g;',
      '      float bC=sceneAt(ps+vec2(shift-3.5*a,0.)).b;',
      '      float scanln=0.5+0.5*sin(p.y*1.25);',
      '      vec3 outC=mix(col, vec3(rC,gC,bC), 0.75*a*inCar);',
      '      outC+=acc*scanln*0.12*a*maskBand*inCar;',
      '      outC+=accHi*smoothstep(0.90,1.0,h)*0.18*a*inCar;',
      '      col=outC;',
      '    } else {',
      // Tunnel: hot-air heat shimmer wave + warm amber highlight streak
      '      float heatX=sin(p.y*0.09+uSeed*8.0)*5.5*a*maskBand;',
      '      float heatY=cos(p.x*0.05+uSeed*6.0)*2.5*a*maskBand;',
      '      vec3 sh=sceneAt(ps+vec2(heatX,heatY));',
      '      float streak=smoothstep(0.45,0.95,lumOf(sh))*smoothstep(0.75,1.0,h);',
      '      vec3 outC=mix(col, sh, 0.85*a*inCar);',
      '      outC+=vec3(1.0,0.58,0.18)*streak*0.32*a*inCar;',
      '      col=outC;',
      '    }',
      '  }',
      // 4. Clean Transition B (2.10..2.60 s): anti-aliased topographic / CAD / IR contours (no jagged black boxes)
      '  if(uGB>.001 && uFxMix>.01){',
      '    float bAmt=uGB*uFxMix;',
      '    vec2 q=(p-uBB.xy)/bbs;',
      '    float zone=smoothstep(0.08,0.34,vnoise(p*0.0085+uSeed*0.6))*smoothstep(0.05,0.32,q.y);',
      '    float aura=edgeDil(ps, 14.0);',
      '    float contour=1.0-smoothstep(0.08,0.26,abs(fract((lum*5.5+p.y*0.008))-0.5));',
      '    float cMix=zone*bAmt;',
      '    if(uMood<0.5){',
      // Studio: sleek architectural elevation lines + fading graphite micro-halftone outside edge
      '      vec2 dc=mod(p,6.)-3.; float dotR=smoothstep(1.3,0.4,length(dc));',
      '      vec3 topo=mix(vec3(0.95,0.97,0.96), vec3(0.10,0.16,0.15), contour*0.72);',
      '      topo=mix(topo, acc, contour*0.35);',
      '      col=mix(col, topo, inCar*cMix*0.78);',
      '      col=mix(col, acc, (1.-inCar)*aura*dotR*cMix*0.34);',
      '    } else if(uMood<1.5){',
      // Carbon: cryo-blueprint CAD contours on deep matte obsidian
      '      vec3 cad=mix(vec3(0.04,0.06,0.08), accHi, contour*0.58);',
      '      cad=mix(cad, acc, contour*0.38);',
      '      col=mix(col, cad, inCar*cMix*0.80);',
      '      float rimOut=smoothstep(0.08,0.55,aura)*(1.-inCar);',
      '      vec2 dg=mod(p,8.)-4.; float dDot=smoothstep(1.1,0.3,length(dg));',
      '      col+=acc*(rimOut*dDot*cMix*0.55);',
      '    } else {',
      // Tunnel: infrared CFD contour map with warm particle halo
      '      vec3 irBase=thermalMap(clamp(lum*1.1+0.15,0.,1.));',
      '      vec3 ir=mix(irBase*0.55, vec3(1.0,0.88,0.62), contour*0.55);',
      '      col=mix(col, ir, inCar*cMix*0.76);',
      '      float halo=smoothstep(0.05,0.6,aura)*(1.-inCar);',
      '      col+=vec3(0.95,0.48,0.14)*halo*cMix*0.24;',
      '    }',
      '  }',
      // 5. Three bespoke, feathered, theme-native cursor effects (zero hard rings, zero holes, zero spam)
      '  float spd=clamp(length(fVel)*2.4,0.,1.);',
      '  if(fDye>.006 || fEng>.006){',
      '    vec2 fTex=1.0/uFluidRes;',
      '    float bx=texture2D(tFluid,r2uv(p)+vec2(fTex.x,0.)).b, bx0=texture2D(tFluid,r2uv(p)-vec2(fTex.x,0.)).b;',
      '    float by=texture2D(tFluid,r2uv(p)+vec2(0.,fTex.y)).b, by0=texture2D(tFluid,r2uv(p)-vec2(0.,fTex.y)).b;',
      '    vec2 waveG=vec2(bx-bx0, by-by0);',
      '    float shear=clamp(dot(waveG, vec2(-0.62, 0.78))*9.0, 0., 1.);',
      '    float plume=pow(clamp(fDye,0.,1.), 1.35);',
      '    float plumeSoft=pow(clamp(fDye,0.,1.), 1.65);',
      '    vec3 wNorm=normalize(vec3(-waveG.x*8., -waveG.y*8., 1.));',
      '    float rim=pow(max(dot(wNorm, normalize(vec3(-0.48, 0.66, 0.62))), 0.), 14.);',
      '    float backGlow=plume*(0.58+0.42*spd);',
      // Studio: Laminar Schlieren / Architectural Air Breeze (feathered slate mist + directional sage-slate shear)
      '    if(uMoodW.x>.005){',
      '      float w=uMoodW.x;',
      '      if(inCar>.5){',
      '        col+=vec3(0.92,0.97,0.95)*rim*0.14*fDye*w;',
      '      } else {',
      '        float mist=backGlow*0.13;',
      '        float schlieren=shear*smoothstep(0.03, 0.35, fDye)*0.22;',
      '        col=mix(col, vec3(0.79,0.85,0.86), mist*w);',
      '        col=mix(col, vec3(0.24,0.50,0.44), schlieren*w);',
      '      }',
      '    }',
      // Carbon: Cryo-Cyan Magnetic Wake & Soft Frosted Micro-Grid (monotonic Gaussian glow, zero rings)
      '    if(uMoodW.y>.005){',
      '      float w=uMoodW.y;',
      '      if(inCar>.5){',
      '        col+=vec3(0.46,0.94,0.92)*(rim*0.24+shear*0.12)*fDye*w;',
      '      } else {',
      '        vec2 cg=abs(fract(p/20.0-0.5)-0.5)*20.0;',
      '        float cGrid=1.0-smoothstep(0.32, 0.88, min(cg.x, cg.y));',
      '        float veil=backGlow*0.15;',
      '        float sheen=shear*smoothstep(0.03, 0.38, fDye)*0.22 + plumeSoft*spd*0.14;',
      '        col=mix(col, vec3(0.07,0.22,0.27), veil*w);',
      '        col+=vec3(0.30,0.88,0.84)*(cGrid*plumeSoft*0.15 + sheen*0.65)*w;',
      '        col+=vec3(0.78,0.96,0.98)*plumeSoft*fEng*0.09*w;',
      '      }',
      '    }',
      // Tunnel: Warm Illuminated Wind-Tunnel Smoke Rake (pure soft volumetric key-lit plume + golden shear)
      '    if(uMoodW.z>.005){',
      '      float w=uMoodW.z;',
      '      if(inCar>.5){',
      '        col+=vec3(1.0,0.78,0.46)*rim*0.22*fDye*w;',
      '      } else {',
      '        float lit=clamp(0.42 + 0.78*dot(wNorm, normalize(vec3(-0.55, 0.72, 0.42))), 0., 1.);',
      '        float wisps=backGlow*(0.17 + 0.14*lit);',
      '        float edgeGlint=shear*smoothstep(0.03, 0.38, fDye)*0.20;',
      '        vec3 wSmoke=mix(vec3(0.34,0.21,0.12), vec3(0.96,0.76,0.50), lit);',
      '        col=mix(col, wSmoke, wisps*w);',
      '        col+=vec3(1.0,0.80,0.46)*edgeGlint*w;',
      '      }',
      '    }',
      '  }',
      // 5b. Subtle deliberate horizontal light veil during mode transitions (zero harsh cut)
      '  if(uMoodPulse>.001 && uMoodPulse<.999){',
      '    float env=sin(uMoodPulse*3.14159265);',
      '    vec2 uvM=r2uv(p);',
      '    float bandM=exp(-pow((1.0-uvM.y-uMoodPulse)/0.085,2.0))*env;',
      '    col+=accentCol()*bandM*0.16 + accentCore()*pow(bandM,3.0)*0.10;',
      '  }',
      // 6. Per-mode Inspection Loupe (Space / LOUPE toggle)
      '  if(uLoupe.z > 0.01){',
      '    float ld=distance(p, uLoupe.xy);',
      '    float rad=96.0;',
      '    float insideL=(1.0-smoothstep(rad-1.5, rad+0.5, ld))*uLoupe.z;',
      '    if(insideL > 0.001){',
      '      vec4 lp=texture2D(tLoupe, r2uv(p));',
      '      float nLum=dot(lp.rgb, vec3(0.28,0.55,0.17));',
      '      vec3 nDir=normalize(lp.rgb*2.0-1.0);',
      '      float fres=pow(1.0-clamp(abs(nDir.z),0.,1.), 2.2);',
      '      vec2 g=abs(fract(p/14.0-0.5)-0.5)*14.0; float grid=1.0-smoothstep(0.32,0.85,min(g.x,g.y));',
      '      vec3 lensCol;',
      '      if(uMood<0.5){',
      // Studio: matte architectural clay + fine slate drafting grid
      '        vec3 clay=mix(vec3(0.18,0.20,0.22), vec3(0.92,0.94,0.94), smoothstep(0.05,0.92,nLum));',
      '        lensCol=lp.a>0.05 ? mix(clay, acc, grid*0.18+fres*0.20) : (vec3(0.96,0.97,0.97)-vec3(grid*0.05));',
      '      } else if(uMood<1.5){',
      // Carbon: obsidian CAD curvature scanner + glowing cyan Fresnel rim
      '        vec3 cad=mix(vec3(0.04,0.06,0.09), vec3(0.16,0.28,0.34), nLum);',
      '        cad+=acc*grid*0.24 + accHi*fres*0.72;',
      '        lensCol=lp.a>0.05 ? cad : (vec3(0.05,0.07,0.09)+acc*grid*0.08);',
      '      } else {',
      // Tunnel: thermal IR curvature heat-map
      '        vec3 th=thermalMap(clamp(nLum*0.85+fres*0.42,0.,1.));',
      '        th+=vec3(1.0,0.86,0.58)*grid*0.14;',
      '        lensCol=lp.a>0.05 ? th : (vec3(0.08,0.06,0.06)+vec3(0.85,0.45,0.16)*grid*0.08);',
      '      }',
      '      col=mix(col, lensCol, insideL);',
      '    }',
      '    float ring=smoothstep(1.3, 0.2, abs(ld-rad))*uLoupe.z;',
      '    vec3 rCol=uMood<0.5 ? vec3(0.16,0.19,0.21) : (uMood<1.5 ? accHi : vec3(0.98,0.68,0.32));',
      '    col=mix(col, rCol, ring*0.78);',
      '  }',
      '  if(uIntro>=0.) col=introLook(p,uIntro,col,lum,inCar);',
      '  gl_FragColor=vec4(col,1.); }'
    ].join('\n'),
    depthTest: false, depthWrite: false
  });
}
