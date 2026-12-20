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
  CONTACT_URL: '' // Leave empty to hide CTA button (confirm before filling in)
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

/* Surface-only finish presets: redbull_paint.007 carries a baked livery texture (colours, numbers & sponsor art),
   so every preset adjusts ONLY roughness, clearcoat, metalness and envMapIntensity — never recolouring logos or text. */
export const FINISHES = [
  {
    id: 'gloss',
    label: 'Gloss',
    swatch: 'linear-gradient(135deg, #1b2230 0%, #525f76 48%, #0e131b 100%)',
    paint: { metalness: 0.50, roughness: 0.14, clearcoat: 1.0, clearcoatRoughness: 0.04, env: 1.90 },
    carbon: { metalness: 0.22, roughness: 0.30, clearcoat: 0.60, clearcoatRoughness: 0.14, env: 1.70 }
  },
  {
    id: 'satin',
    label: 'Satin',
    swatch: 'linear-gradient(135deg, #2b3138 0%, #5c6570 50%, #23282e 100%)',
    paint: { metalness: 0.28, roughness: 0.40, clearcoat: 0.18, clearcoatRoughness: 0.42, env: 1.22 },
    carbon: { metalness: 0.16, roughness: 0.44, clearcoat: 0.14, clearcoatRoughness: 0.48, env: 1.15 }
  },
  {
    id: 'matte',
    label: 'Matte',
    swatch: 'linear-gradient(135deg, #43484e 0%, #585e64 100%)',
    paint: { metalness: 0.08, roughness: 0.74, clearcoat: 0.0, clearcoatRoughness: 1.0, env: 0.80 },
    carbon: { metalness: 0.05, roughness: 0.70, clearcoat: 0.0, clearcoatRoughness: 1.0, env: 0.78 }
  },
  {
    id: 'metallic',
    label: 'Metallic',
    swatch: 'linear-gradient(135deg, #2f3b4f 0%, #98abc4 46%, #1f2735 100%)',
    paint: { metalness: 0.84, roughness: 0.19, clearcoat: 0.92, clearcoatRoughness: 0.07, env: 2.10 },
    carbon: { metalness: 0.42, roughness: 0.28, clearcoat: 0.55, clearcoatRoughness: 0.16, env: 1.85 }
  },
  {
    id: 'carbon',
    label: 'Carbon',
    swatch: 'repeating-linear-gradient(45deg, #16181a 0 3px, #2b3035 3px 6px)',
    paint: { metalness: 0.30, roughness: 0.28, clearcoat: 0.62, clearcoatRoughness: 0.14, env: 1.60 },
    carbon: { metalness: 0.34, roughness: 0.20, clearcoat: 0.90, clearcoatRoughness: 0.08, env: 2.15 }
  }
];
