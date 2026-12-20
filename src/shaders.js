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
      '  vec4 s = mix(a0, (ax1 + ax0 + ay1 + ay0) * 0.25, 0.22);',
      // Subtle curl + aerodynamic slip tangential deflection around car silhouette
      '  vec2 grad = vec2(ax1.b - ax0.b, ay1.b - ay0.b);',
      '  s.rg += vec2(-grad.y, grad.x) * (1.1 + 1.8 * s.a) * uDt;',
      '  s.g += 0.008 * s.b * uDt;',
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
      '      if (into < 0.0) s.rg -= oN * into * 1.45;',
      '      s.rg += oN * 0.03 * s.b;',
      '    }',
      '  }',
      '  float k = uDt * 60.0;',
      '  s.rg *= pow(0.915, k);',
      '  s.b  *= pow(0.938, k);',
      '  s.a  *= pow(0.905, k);',
      '  if (uPtrActive > 0.001) {',
      '    vec2 p = vUv * vec2(uRes.x / uRes.y, 1.0);',
      '    vec2 a = uPrevPtr * vec2(uRes.x / uRes.y, 1.0);',
      '    vec2 b = uPtr * vec2(uRes.x / uRes.y, 1.0);',
      '    float d = segDist(p, a, b);',
      '    float speed = clamp(length(uPtrVel) * 1.4, 0.0, 1.0);',
      '    float rad = mix(0.014, 0.026, speed);',
      '    float splat = exp(-(d * d) / (rad * rad)) * uPtrActive;',
      '    s.rg += uPtrVel * splat * 0.68;',
      '    s.b = clamp(s.b + splat * (0.24 + 0.28 * speed), 0.0, 1.0);',
      '    s.a = clamp(s.a + splat * (0.18 + 0.52 * speed), 0.0, 1.0);',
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
      // Mood-harmonized backdrop, smoke, hairline, and loupe lens uniforms
      uBgBase: { value: new THREE.Color(0.988, 0.988, 0.988) },
      uBgTop: { value: new THREE.Color(0.932, 0.932, 0.932) },
      uSmoke: { value: new THREE.Color(0.56, 0.60, 0.63) },
      uHair: { value: new THREE.Color(0.16, 0.19, 0.21) },
      uLoupe: { value: new THREE.Vector3(-1000, -1000, 0) } // xy in stage px (top-left origin), z = opacity
    },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: [
      'precision highp float;',
      'uniform sampler2D tColor,tMask,tFluid,tLoupe; uniform float uFluidSigned, uFxMix, uUseMask; uniform vec2 uRes, uFluidRes; uniform float uK; uniform vec4 uBB;',
      'uniform float uIntro,uGA,uGB,uScan,uDots,uSeed; uniform vec3 uBgBase, uBgTop, uSmoke, uHair, uLoupe; varying vec2 vUv;',
      'float hash21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }',
      'float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash21(i),hash21(i+vec2(1.,0.)),f.x),mix(hash21(i+vec2(0.,1.)),hash21(i+vec2(1.,1.)),f.x),f.y); }',
      'vec2 r2uv(vec2 r){ return vec2(r.x*uK/uRes.x, 1.-r.y*uK/uRes.y); }',
      'vec4 mk(vec2 r){ return uUseMask>.5 ? texture2D(tMask,r2uv(r)) : vec4(0.,0.,0.,texture2D(tColor,r2uv(r)).a); }',
      'vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }',
      'vec3 bgAt(vec2 r){ float tf=1.-smoothstep(0.,230.,r.y); return mix(uBgBase,uBgTop,tf*.9); }',
      'vec3 sceneAt(vec2 r){ vec4 c=texture2D(tColor,r2uv(r)); vec3 car=pow(aces(c.rgb),vec3(1./2.2)); return car+bgAt(r)*(1.-c.a); }',
      'float lumOf(vec3 c){ return dot(c,vec3(.299,.587,.114)); }',
      'vec3 moire(vec2 p,float lum,float seed){ float w=p.y+14.*sin(p.x*.05+seed*7.+p.y*.012)+7.*sin(p.x*.13+seed); float st=step(fract(w/5.5),.22+lum*1.5); return vec3(st); }',
      'float carDil(vec2 cc,float cs){ return max(max(mk(cc).a,mk(cc+vec2(cs,0.)).a),max(mk(cc-vec2(cs,0.)).a,max(mk(cc+vec2(0.,cs)).a,mk(cc-vec2(0.,cs)).a))); }',
      'bool plotAt(vec2 r){ float cs=14.; vec2 cc=(floor(r/cs)+.5)*cs; vec2 q=(cc-uBB.xy)/(uBB.zw-uBB.xy); vec2 cn=cc/cs;',
      '  float n1=vnoise(cn*.15+uSeed*1.3+20.),n2=vnoise(cn*.28+uSeed+3.); bool blkL=q.x<.5+.1*n2&&q.y>.42+.12*n1;',
      '  return uGB>.3 && carDil(cc,cs)>.5 && q.x>.42+.1*n2 && q.y>.36+.1*n1 && !blkL; }',
      'vec3 introLook(vec2 p,float ph,vec3 clean,float lum,float inCar){',
      '  if(ph<.4){ vec2 c=mod(p,8.)-4.; float pl=step(min(abs(c.x),abs(c.y)),.6)*step(max(abs(c.x),abs(c.y)),2.2);',
      '    vec3 red=mix(vec3(.914,.149,.031),vec3(.07,.01,0.),pl*.8); float bars=step(fract(p.x/6.),clamp(lum*5.,.12,.9)); return inCar>.5?vec3(bars):red; }',
      '  vec2 cc=(floor(p/10.)+.5)*10.; float l2=lumOf(sceneAt(cc)); float ma=mk(cc).a; float bars=step(fract(p.x/5.),clamp(l2*5.,.1,.9));',
      '  vec2 g=mod(p,6.)-3.; float dt=step(length(g),.7); vec3 bgc=mix(vec3(.99),vec3(.55),dt*.5); vec3 dith=ma>.5?vec3(bars):bgc;',
      '  if(ph<.7) return dith; float k=(ph-.7)/.3; float h=hash21(floor(p/12.)); return h<k?clean:dith; }',
      'void main(){',
      '  vec2 p=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y)/uK;',
      '  vec4 fl=texture2D(tFluid,r2uv(p)); vec2 fVel=uFluidSigned>.5?(fl.rg-.5)*2.:fl.rg;',
      '  float fDye=fl.b, fEng=fl.a;',
      '  vec2 fDisp=fVel*vec2(-1.,1.)*5.5*(0.25+0.75*fEng);',
      '  vec2 ps=p+fDisp;',
      '  vec4 rawC=texture2D(tColor,r2uv(ps));',
      '  vec3 col=pow(aces(rawC.rgb),vec3(1./2.2))+bgAt(ps)*(1.-rawC.a);',
      '  vec4 m=uUseMask>.5?mk(ps):vec4(0.,0.,0.,rawC.a); float inCar=m.a; float lum=lumOf(col); vec2 bbs=uBB.zw-uBB.xy;',
      '  if(uDots>.5){ vec2 g=mod(p,8.)-4.; float d=length(g); col=mix(col,vec3(.4),smoothstep(1.5,.7,d)*.55*(1.-inCar)); }',
      '  if(uScan>-.5 && inCar>.5 && uFxMix>.01){',
      '    float f=m.r+(p.x-.5*(uBB.x+uBB.z))*.00028+.010*sin(p.x*.03+uSeed); float d=f-uScan;',
      '    float band=exp(-pow(d/.017,2.)); vec3 org=mix(vec3(.953,.557,.149),vec3(1.,.74,.3),exp(-pow(d/.006,2.)));',
      '    float trail=smoothstep(-.24,-.01,d)*step(d,0.); vec2 g=abs(fract(p/18.-.5)-.5)*18.; float ln=1.-smoothstep(.4,1.1,min(g.x,g.y));',
      '    vec3 sc=mix(col,vec3(.46,.31,.06),ln*trail*.9); sc=mix(sc,org,clamp(band*1.15,0.,1.)); col=mix(col,sc,uFxMix); }',
      '  if(uGA>.001){ float cs=14.; vec2 cc=(floor(p/cs)+.5)*cs; vec2 q=(cc-uBB.xy)/bbs; vec2 cn=cc/cs;',
      '    float n1=vnoise(cn*.17+uSeed*1.7),n2=vnoise(cn*.31+uSeed*.9+9.); float cd=carDil(cc,cs);',
      '    float score=n1+1.1*(q.x-.5)-1.0*(q.y-.30); bool blk=score>(.78-.55*uGA)&&cd>.5;',
      '    bool moi=!blk&&q.x<.50+.12*(n2-.5)&&n2>(.6-.5*uGA)&&q.y>.12&&cd>.5;',
      '    if(blk) col=vec3(0.); if(moi) col=moire(p,lum,uSeed); }',
      '  if(uGB>.001){ float cs=14.; vec2 cc=(floor(p/cs)+.5)*cs; vec2 q=(cc-uBB.xy)/bbs; vec2 cn=cc/cs;',
      '    float n1=vnoise(cn*.15+uSeed*1.3+20.),n2=vnoise(cn*.28+uSeed+3.); float cd=carDil(cc,cs);',
      '    bool blkL=cd>.5&&q.x<.5+.1*n2&&q.y>.42+.12*n1&&uGB>.3;',
      '    if(q.y<.46+.06*n1 && q.x>-.15 && q.x<1.15){',
      '      vec2 dc=(floor(p/4.)+.5)*4.; float b=0.; for(int i=0;i<8;i++){ float a=float(i)*.785398; vec2 u=vec2(cos(a),sin(a)); b+=mk(dc+u*16.).a; b+=mk(dc+u*30.).a; } b=max(b/16.,mk(dc).a);',
      '      float inside=step(.5,mk(dc).a); float l2=lumOf(sceneAt(dc)); float rr=inside>.5?(1.-clamp(l2*2.2,0.,1.))*2.1:b*1.7; float d=length(p-dc);',
      '      vec3 bg2=inside>.5?mix(vec3(.18,.27,.27),vec3(.7,.8,.78),clamp(l2*1.1,0.,1.)):col; vec3 dotc=inside>.5?vec3(.03,.05,.05):vec3(.5,.82,.74);',
      '      float cov=smoothstep(rr+.5,rr-.3,d); if(inside>.5||b>.05) col=mix(bg2,dotc,cov); }',
      '    if(blkL) col=vec3(0.);',
      '    if(plotAt(p)){ float li=floor(p.y/3.); float lc=(li+.5)*3.; float hg=lumOf(sceneAt(vec2(p.x,lc))); float dy=hg*26.;',
      '      float ln=step(mod(p.y-dy,3.),1.1); col=vec3(ln);',
      '      if(!plotAt(p+vec2(8.,0.))||!plotAt(p+vec2(0.,-8.))) col=mix(col,vec3(.26,.9,.63),.85); }',
      '    else if(plotAt(p+vec2(-5.,0.))) col=mix(col,vec3(.26,.9,.63),.6); }',
      // Minimal mood-harmonized wind-tunnel laminar wake (parts around car silhouette, zero spam)
      '  float spd=clamp(length(fVel)*2.2,0.,1.);',
      '  if(fDye>.005 || fEng>.005){',
      '    vec2 fTex=1.0/uFluidRes;',
      '    float bx=texture2D(tFluid,r2uv(p)+vec2(fTex.x,0.)).b, by=texture2D(tFluid,r2uv(p)+vec2(0.,fTex.y)).b;',
      '    float bx0=texture2D(tFluid,r2uv(p)-vec2(fTex.x,0.)).b, by0=texture2D(tFluid,r2uv(p)-vec2(0.,fTex.y)).b;',
      '    vec2 waveG=vec2(bx-bx0, by-by0);',
      '    float edge=clamp(length(waveG)*18.,0.,1.);',
      '    vec3 wNorm=normalize(vec3(-waveG.x*14., -waveG.y*14., 1.));',
      '    float spec=pow(max(dot(wNorm, normalize(vec3(-0.4, 0.6, 0.7))), 0.), 20.);',
      '    if(inCar>.5){ col+=vec3(1.0)*spec*0.09*fDye; }',
      '    else {',
      '      float mist=smoothstep(0.03, 0.85, fDye)*0.09*(0.55+0.45*spd);',
      '      float line=smoothstep(0.12, 0.72, edge)*smoothstep(0.04, 0.50, fDye)*0.17;',
      '      col=mix(col, uSmoke, mist);',
      '      col=mix(col, uHair, line);',
      '    }',
      '  }',
      // Inspection loupe (Space / LOUPE toggle): architectural normal/surface curvature window with crisp hairline ring
      '  if(uLoupe.z > 0.01){',
      '    float ld=distance(p, uLoupe.xy);',
      '    float rad=96.0;',
      '    float insideL=(1.0-smoothstep(rad-1.5, rad+0.5, ld))*uLoupe.z;',
      '    if(insideL > 0.001){',
      '      vec4 lp=texture2D(tLoupe, r2uv(p));',
      '      vec3 normCol=mix(vec3(0.09,0.12,0.14), vec3(0.88,0.92,0.95), dot(lp.rgb, vec3(0.28,0.55,0.17)));',
      '      vec2 g=abs(fract(p/14.0-0.5)-0.5)*14.0; float grid=1.0-smoothstep(0.35,0.9,min(g.x,g.y));',
      '      vec3 xRay=mix(normCol, vec3(0.45,0.84,0.73), grid*0.26*lp.a);',
      '      vec3 bgL=mix(uBgBase, uHair, 0.035)+vec3(grid*0.03);',
      '      vec3 lensCol=lp.a>0.05 ? mix(xRay, lp.rgb*0.72+normCol*0.28, 0.42) : bgL;',
      '      col=mix(col, lensCol, insideL);',
      '    }',
      '    float ring=smoothstep(1.3, 0.2, abs(ld-rad))*uLoupe.z;',
      '    col=mix(col, uHair, ring*0.68);',
      '  }',
      '  if(uIntro>=0. && uFxMix>.5) col=introLook(p,uIntro,col,lum,inCar);',
      '  gl_FragColor=vec4(col,1.); }'
    ].join('\n'),
    depthTest: false, depthWrite: false
  });
}
