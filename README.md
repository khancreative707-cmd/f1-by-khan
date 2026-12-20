# F1 by Khan

Interactive full-screen 3D automotive showcase built with Three.js ES modules, Lenis smooth scroll, and GLSL — zero bundler, zero build step.

## Run

```bash
npm start
```

Serves at `http://localhost:5173` (using `serve.json` with `Cache-Control: public, max-age=31536000, immutable` on hashed `.glb` tiers and `poster.avif`/`poster.webp`). Opening `index.html` over `file://` will not work.

## Structure

- `index.html` — Semantic shell, inline 2× AVIF/WebP hero poster (`fetchpriority="high"`), conditional proxy preload, sticky `.story-wrap`, importmap.
- `styles.css` — Full-screen sticky `100svh` stage, 3 lighting mood themes (`studio`, `carbon`, `tunnel`), beat caption, surface-finish swatch bar, hairline control bar, rolling F1 tire loader.
- `src/config.js` — Single source of truth: hashed asset `MANIFEST`, `CFG_DEFAULTS` (including `CONTACT_URL`), `COPY` (`heroLine`), 5 scroll `BEATS`, and 5 surface-only `FINISHES`.
- `src/shaders.js` — GLSL shaders: obstacle-aware incompressible fluid sim, separable Gaussian shadow blur, mode-native glitch/scan/contour/flash composite pass, inspection loupe.
- `src/rig.js` — Cached 3-mood PMREM environments, braided steel wire-rope rigging, dual real-time silhouette shadow projector, model placement (transform reuse) & material tuning, model disposal.
- `src/main.js` — Three-stage streaming (Poster → Proxy → idle Full with `initTexture`/`compileAsync` & close-up gate), Lenis `1.1.18` scroll beats, 600 ms finish lerp (`#finish=`), analytical damped hoist drop-in, idle-aware 7.5 s auto-turn, wheel/pinch/pan controls, context-loss recovery, off-screen pause.

## Assets

- `assets/poster.avif` (`17.1 KB`) & `assets/poster.webp` (`27.6 KB`) — 2× `t=0.5` hero frame (`1920×1200`), zero-CLS crossfade.
- `assets/car-lo.bb5bf314.glb` (`1.35 MiB`, `57,684` tris, ≤1024 px WebP, Meshopt, ~`24 MiB` est. VRAM) — immediate interactive proxy.
- `assets/car-hi-mobile.dfe9c83b.glb` (`3.21 MiB`, `186,057` tris, ≤2048 px WebP, Meshopt, ~`78 MiB` est. VRAM) — streamed on coarse pointers, `deviceMemory <= 4`, or `MAX_TEXTURE_SIZE < 8192`.
- `assets/car-hi.eed73934.glb` (`8.55 MiB`, `281,075` tris, 4K hero textures + lossless carbon weave WebP, Meshopt, ~`443 MiB` est. VRAM) — streamed on desktop.
- `assets/source/car-original.glb` (`35.78 MiB`) — untouched raw source (ignored in `.gitignore`, never deployed).

## Controls & URL params

- **Scroll** scrubs the 5-beat story (`hero`, `scrub`, `nose`, `cockpit`, `finish`) via Lenis `1.1.18` (`syncTouch: false`). Returning to top resumes the 4 s loop.
- **Drag** to rotate (`Shift`+drag when zoomed in to pan nose–diffuser). **Ctrl+scroll**, pinch, or **+/−** zooms. **Space** / **Loupe** opens the curvature lens. **R** / **0** resets.
- **Finish swatches** above the wordmark switch `Gloss`, `Satin`, `Matte`, `Metallic`, and `Carbon` with arrow keys and `#finish=` URL persistence. Because `redbull_paint.007` carries a baked livery texture, finishes adjust only roughness, clearcoat, metalness, and env intensity — never recolouring decals or text.
- **Deep links:** `?view=side|34|roof|nose`, `?mood=studio|carbon|tunnel`, `?angle=45`, `?cam=6`, `?pan=1`, `?t=3.2`, `?drop=1`, `?file=./assets/demo-coupe.glb`, `?debug`, `#finish=matte`.

## Hosting & caching notes

- `serve.json` (local `npx serve`) and `_headers` (Cloudflare Pages / Netlify) set `Cache-Control: public, max-age=31536000, immutable` on hashed `.glb` and poster assets.
- GitHub Pages ignores `_headers` and serves assets with GitHub's own default cache headers.
- KTX2 encoding (`toktx`) was unavailable in this build environment, so textures use WebP (with `KTX2Loader` lazy-loaded whenever `?file=` points at a `*ktx2*.glb`).
- To enable the single CTA button on Beat 5, set `CFG_DEFAULTS.CONTACT_URL` in `src/config.js` (currently empty and hidden).
