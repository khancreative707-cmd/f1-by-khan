/* Single source of truth for asset manifest, CFG defaults, editorial COPY, scroll BEATS, and surface-safe FINISHES. */

export const MANIFEST = {
  posterAvif: './assets/poster.avif',
  posterWebp: './assets/poster.webp',
  proxy: './assets/car-lo.bb5bf314.glb',
  fullDesktop: './assets/car-hi.eed73934.glb',
  fullMobile: './assets/car-hi-mobile.dfe9c83b.glb'
};

export const CFG_DEFAULTS = {
  length: 4.1,
  nose: '+z',
  hookX: 0.065,
  alignNose: true,
  pivotZ: 0,
  env: 1.15,
  camDist: 12.6,
  camY: -0.02,
  LIVERY: 'original',         // 'original' | 'neutral' (URL override: ?livery=neutral)
  NEUTRAL_COLOR: '#101514',   // near-black studio paint base for neutral livery
  CONTACT_EMAIL: '',          // Leave empty to hide contact block (never invent an address)
  REPLY_PROMISE: '',          // Optional line shown under contact button only when filled in
  CONTACT_URL: ''             // Legacy optional Beat 5 CTA URL (empty = hidden)
};

export const COPY = {
  heroLine: 'Motion-first websites for automotive and product brands.', // Flagged for user confirmation
  ctaLabel: 'Start a project'
};

// Scroll story beats inside the 440vh sticky wrapper (range in normalized [0..1] scroll progress)
export const BEATS = [
  {
    id: 'hero',
    range: [0.00, 0.16],
    t: [0.5, 0.5],
    angleDeg: null, // autoplay at scroll 0
    cam: { x: 0, y: -0.02, dist: 12.6, fov: 24 },
    fx: 1,
    needsFull: false,
    caption: COPY.heroLine,
    isHero: true
  },
  {
    id: 'scrub',
    range: [0.16, 0.44],
    t: [0.5, 3.4], // scrubs side -> glitch -> scan -> contours -> roof
    angleDeg: null,
    cam: { x: 0, y: -0.02, dist: 12.6, fov: 24 },
    fx: 1,
    needsFull: false,
    caption: 'Real-time scan, tracking & silhouette shadows.'
  },
  {
    id: 'nose',
    range: [0.44, 0.64],
    t: [3.2, 3.2],
    angleDeg: 0,
    cam: { x: 0, y: 1.05, dist: 4.9, fov: 24 },
    fx: 0,
    needsFull: true,
    caption: 'Front wing & nose — 4K livery, lossless weave.'
  },
  {
    id: 'cockpit',
    range: [0.64, 0.84],
    t: [3.2, 3.2],
    angleDeg: 54,
    cam: { x: 0.04, y: 0.08, dist: 5.2, fov: 24 },
    fx: 0,
    needsFull: true,
    caption: 'Sidepod & cockpit — clearcoat surface response.'
  },
  {
    id: 'finish',
    range: [0.84, 1.00],
    t: [3.2, 3.2],
    angleDeg: 22,
    cam: { x: 0, y: -0.02, dist: 12.6, fov: 24 },
    fx: 0,
    needsFull: false,
    caption: 'Surface finish study — decals & livery preserved.',
    showCta: true
  }
];

/* Four model-space hotspot anchors (car-local coordinates: +Y nose, -Y rear wing, +Z roof, -X viewer-facing side in Side view).
   Copy is strictly generic & factual — no team or sponsor names. */
export const HOTSPOTS = [
  {
    id: 'front-wing',
    num: 1,
    mnum: 1,
    label: 'Front wing',
    detail: 'Multi-element flap profile feeding the underfloor and front brake ducts.',
    pos: [-0.22, 1.72, 0.06],
    normal: [-0.30, 0.0, 0.95],
    views: ['nose', '34', 'roof'],
    side: 'right',
    mobile: true
  },
  {
    id: 'halo',
    num: 2,
    mnum: 0,
    label: 'Halo',
    detail: 'Titanium cockpit protection hoop tied into the forward roll structure.',
    pos: [-0.02, 0.09, 0.57],
    normal: [-0.45, 0.0, 0.89],
    views: ['roof', '34', 'side'],
    side: 'left',
    mobile: false
  },
  {
    id: 'sidepod',
    num: 3,
    mnum: 2,
    label: 'Sidepod',
    detail: 'Undercut radiator inlet guiding airflow cleanly along the floor edge.',
    pos: [-0.42, -0.32, 0.30],
    normal: [-0.82, 0.0, 0.57],
    views: ['side', '34', 'roof'],
    side: 'right',
    mobile: true
  },
  {
    id: 'rear-wing',
    num: 4,
    mnum: 0,
    label: 'Rear wing',
    detail: 'Twin-element upper flap and endplate balancing drag and rear downforce.',
    pos: [-0.16, -1.85, 0.42],
    normal: [-0.55, 0.0, 0.83],
    views: ['side', '34', 'roof'],
    side: 'left',
    mobile: false
  }
];

/* Volumetric studio smoke / vapour aura configuration — every tunable value lives here.
   URL overrides: ?aura=mint|gold|crimson|on, ?auraT=<seconds> (freezes aura clock with ?t=). */
export const AURA = {
  preset: 'mint',                  // default colour preset ('mint' | 'gold' | 'crimson')
  presets: {
    mint: {
      lit: '#dcece7',              // key-lit smoke crests (cool gallery mist)
      mid: '#6e9f93',              // mid-density vapour (desaturated site mint)
      shadow: '#23423c',           // deep self-shadowed folds (reads crisply on white paper)
      rim: '#a6dcd0',              // subtle soft rim light tint on car edges
      emberA: '#6aa99a',           // 80% drifting vapour motes
      emberB: '#f38e26'            // 20% warm sparks (site scan-band orange)
    },
    gold: {
      lit: '#f4ead6',
      mid: '#b99357',
      shadow: '#543c1d',
      rim: '#f0cc80',
      emberA: '#c99b4f',
      emberB: '#f38e26'
    },
    crimson: {
      lit: '#f0d8d4',
      mid: '#a8534a',
      shadow: '#4a1b16',
      rim: '#e07a6e',
      emberA: '#b84c41',
      emberB: '#f38e26'
    }
  },
  reach: 0.27,                     // smoke plume height/spread in car lengths
  speed: 0.72,                     // upward smoke rise speed (calm, natural studio flow)
  density: 0.88,                   // peak smoke opacity on white paper (0..1)
  curl: 1.65,                      // domain-warp swirl strength (vortex curling off wings/wheels)
  rimStrength: 0.55,               // subtle car-edge rim light intensity
  darkenBg: 0.045,                 // very soft ambient haze behind plume (0..0.10)
  embersDesktop: 1500,             // GPU-animated surface motes on desktop
  embersMobile: 500,               // GPU-animated surface motes on mobile / low-end
  timings: {
    chargeSec: 0.70,               // mist gathers softly inward before release
    igniteSec: 0.25,               // pressure burst 1.15 -> settle to 1.0
    flashMs: 120,                  // single soft atmospheric flash (<= 18% opacity)
    shockwaveMs: 700,              // thin 1 px expanding vapour ring
    shakeMs: 150,                  // subtle 1-2 px micro-shake on ignite (desktop only)
    decaySec: 1.20                 // smoke lifts and dissipates cleanly to 0
  },
  stage: 'in-place',               // 'in-place' (no theme flip)
  trigger: 'A'                     // keyboard shortcut toggling smoke aura
};

/* Four neutral paint finishes. With LIVERY: 'neutral', body paint maps are replaced with NEUTRAL_COLOR (#101514)
   and separate decal/number meshes are hidden; Carbon applies a crisp procedural twill weave to the body panels.
   With ?livery=original, baked livery textures are left untouched and only surface parameters shift. */
export const FINISHES = [
  {
    id: 'gloss',
    label: 'Gloss',
    swatch: 'linear-gradient(135deg, #101514 0%, #4b555a 48%, #0a0d0d 100%)',
    paint: { metalness: 0.45, roughness: 0.12, clearcoat: 1.0, clearcoatRoughness: 0.04, env: 2.15 },
    carbon: { metalness: 0.22, roughness: 0.28, clearcoat: 0.65, clearcoatRoughness: 0.12, env: 1.75 },
    weave: false
  },
  {
    id: 'satin',
    label: 'Satin',
    swatch: 'linear-gradient(135deg, #222829 0%, #586164 50%, #1b2021 100%)',
    paint: { metalness: 0.26, roughness: 0.40, clearcoat: 0.20, clearcoatRoughness: 0.40, env: 1.32 },
    carbon: { metalness: 0.14, roughness: 0.44, clearcoat: 0.14, clearcoatRoughness: 0.46, env: 1.18 },
    weave: false
  },
  {
    id: 'matte',
    label: 'Matte',
    swatch: 'linear-gradient(135deg, #2f3435 0%, #424849 100%)',
    paint: { metalness: 0.04, roughness: 0.80, clearcoat: 0.0, clearcoatRoughness: 1.0, env: 0.72 },
    carbon: { metalness: 0.04, roughness: 0.76, clearcoat: 0.0, clearcoatRoughness: 1.0, env: 0.70 },
    weave: false
  },
  {
    id: 'carbon',
    label: 'Carbon',
    swatch: 'repeating-linear-gradient(45deg, #111516 0 3px, #2b3235 3px 6px)',
    paint: { metalness: 0.36, roughness: 0.22, clearcoat: 0.88, clearcoatRoughness: 0.09, env: 2.20 },
    carbon: { metalness: 0.38, roughness: 0.19, clearcoat: 0.94, clearcoatRoughness: 0.07, env: 2.25 },
    weave: true
  }
];
