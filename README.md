# F1 by Khan

Interactive full-screen 3D automotive showcase built with Three.js ES modules, Lenis smooth scroll, and GLSL — zero bundler, zero build step.

## Run

```bash
npm start
```

Serves at `http://localhost:5173` (using `serve.json` with `Cache-Control: public, max-age=31536000, immutable` on hashed `.glb` tiers and `poster.avif`/`poster.webp`). Opening `index.html` over `file://` will not work.

## Structure

- `index.html` — Semantic shell, conditional proxy preload, top progress hairline, sticky `.story-wrap`, `#proof` measured section, importmap.
- `styles.css` — Full-screen sticky `100svh` stage, 3 lighting mood themes (`Studio`, `Night`, `Tunnel`), display hero hierarchy, surface-finish swatch bar, model-space hotspot callouts, spring-eased floating dock, responsive mobile/tablet/landscape rules.
- `src/config.js` — Single source of truth: hashed asset `MANIFEST`, `CFG_DEFAULTS` (`LIVERY`, `CONTACT_EMAIL`, `REPLY_PROMISE`), `COPY`, 5 scroll `BEATS`, 4 `HOTSPOTS`, `AURA` smoke config, and 4 `FINISHES` (`Gloss`, `Satin`, `Matte`, `Carbon`).
- `src/shaders.js` — GLSL shaders: obstacle-aware incompressible fluid sim, separable Gaussian shadow blur, half-res volumetric smoke aura & world-up motes, mode-native glitch/scan/contour/flash composite pass, inspection loupe.
- `src/rig.js` — Cached 3-mood PMREM environments, braided steel wire-rope rigging, dual real-time silhouette shadow projector, procedural 2×2 twill carbon weave, model placement (transform reuse) & material tuning, model disposal.
- `src/main.js` — Three-stage streaming (Poster → Proxy → idle Full with `initTexture`/`compileAsync` & close-up gate), first-visit entrance sequence (`ENTRANCE` timing table), Lenis `1.1.18` scroll beats, spring-eased finish switcher (`#finish=`), damped dock & compact extras popover, hotspot callouts, idle-aware 7.5 s auto-turn, wheel/pinch/pan controls, context-loss recovery, off-screen pause.
- `tools/measure.mjs` — Playwright CDP measurement script that writes `proof.json` from real asset sizes and Fast 4G timings (omits FPS on software renderers).

## Assets

- `assets/poster.avif` (`17.1 KB`) & `assets/poster.webp` (`27.6 KB`) — 2× `t=0.5` hero frame (`1920×1200`), zero-CLS crossfade.
- `assets/car-lo.bb5bf314.glb` (`1.35 MiB`, `57,684` tris, ≤1024 px WebP, Meshopt) — immediate interactive proxy.
- `assets/car-hi-mobile.dfe9c83b.glb` (`3.21 MiB`, `186,057` tris, ≤2048 px WebP, Meshopt) — streamed on coarse pointers, `deviceMemory <= 4`, or `MAX_TEXTURE_SIZE < 8192`.
- `assets/car-hi.eed73934.glb` (`8.55 MiB`, `281,075` tris, 4K hero textures + lossless carbon weave WebP, Meshopt) — streamed on desktop.
- `assets/source/car-original.glb` (`35.78 MiB`) — untouched raw source (ignored in `.gitignore`, never deployed).

## Controls & URL params

- **Dock** — Replay (`R`), camera views `1`–`4` (`Side`, `¾`, `Roof`, `Nose`), scene moods `5`–`7` (`Studio`, `Night`, `Tunnel`), and Detail lens (`D`). Automatically collapses to a compact pill with a popover when space is tight or in short mobile landscape.
- **Scroll** scrubs the 5-beat story (`hero`, `scrub`, `nose`, `cockpit`, `finish`) via Lenis `1.1.18` (`syncTouch: false`). Clicking any view button or returning to top hands control cleanly back to the stage.
- **Drag** to rotate (`Shift`+drag when zoomed in to pan nose–diffuser). **Ctrl+scroll**, pinch, or **+/−** zooms. **Space** opens the curvature lens. **0** / double-click resets. **Esc** closes open popovers or mobile hotspot cards.
- **Finish swatches** above the wordmark switch `Gloss`, `Satin`, `Matte`, and `Carbon` with arrow keys and `#finish=` URL persistence. With default `LIVERY: 'original'`, baked decals and lettering are preserved untouched; `?livery=neutral` strips paint/decal maps to `#101514` with procedural twill weave on `Carbon`.
- **Aura smoke** — Top-right `Aura` / `Aura off` chip (or **`A`** key) triggers the restrained volumetric studio smoke/vapour cycle (`charge` → `ignite` → `sustain` → `decay`) with world-up drifting motes and subtle rim light.
- **Deep links:** `?view=side|34|roof|nose`, `?mood=studio|carbon|tunnel`, `?livery=original|neutral`, `?aura=mint|gold|crimson|on`, `?auraT=1.2`, `?angle=45`, `?cam=6`, `?pan=1`, `?t=3.2`, `?drop=1`, `?file=./assets/demo-coupe.glb`, `?debug`, `#finish=matte`.

## Hosting, proof & contact

- `serve.json` (local `npx serve`) and `_headers` (Cloudflare Pages / Netlify) set `Cache-Control: public, max-age=31536000, immutable` on hashed `.glb` and poster assets. GitHub Pages ignores `_headers`.
- Run `node tools/measure.mjs` against a local server (ideally on a machine with a physical GPU) to refresh `proof.json` and enable the measured FPS readout in `#proof`.
- Set `CFG_DEFAULTS.CONTACT_EMAIL` (and optional `REPLY_PROMISE`) in `src/config.js` to reveal the `mailto:` chip in `#proof` (currently empty and hidden).
