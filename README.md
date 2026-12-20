# F1 by Khan

Interactive full-screen 3D studio showcase built with Three.js ES modules and GLSL — zero bundler, zero build step.

## Run

```bash
npm start
```

Serves at `http://localhost:5173` (using `serve.json` with immutable `.glb` cache headers). Opening `index.html` over `file://` will not work.

## Structure

- `index.html` — Semantic shell, metadata, conditional preload, importmap.
- `styles.css` — Full-screen studio layout, 3 lighting mood themes (`studio`, `carbon`, `tunnel`), hairline control bar, rolling F1 tire loader.
- `src/shaders.js` — GLSL shaders: obstacle-aware incompressible fluid sim, separable Gaussian shadow blur, composite glitch/scan/wake pass, inspection loupe.
- `src/rig.js` — Cached 3-mood PMREM environments, braided steel wire-rope rigging, dual real-time silhouette shadow projector, model placement & material tuning.
- `src/main.js` — Hardware tiering, lazy Draco/KTX2 loaders, analytical damped hoist drop-in, idle-aware 7.5 s auto-turn, wheel/pinch/pan controls, context-loss recovery, off-screen pause.
- `assets/car-hd.glb` — Default 3.72 MiB build (4K hero paint/decals, lossless carbon weave, 186k Meshopt tris).
- `assets/car.glb` — Ultra-light mobile build (`?file=./assets/car.glb`, ~79 MB VRAM).
- `assets/source/car-original.glb` — Untouched raw source (ignored in `.gitignore`, never deploy).

## Controls & URL params

- **Drag** to rotate (`Shift`+drag when zoomed in to pan nose–diffuser). **Scroll** browses the page normally; **Ctrl+scroll**, pinch, or **+/−** zooms. **Space** / **Loupe** opens the normal-curvature inspection lens. **R** / **0** resets.
- **Auto-turn:** Pauses immediately on interaction (clearing glitches so only the car shows) and glides back after 7.5 s idle.
- **Deep links:** `?view=side|34|roof|nose`, `?mood=studio|carbon|tunnel`, `?angle=45`, `?cam=6`, `?pan=1`, `?t=3.2`, `?drop=1`, `?file=./assets/car.glb`, `?debug`.

## Notes

- KTX2 / Basis encoding requires `toktx`/`basisu` CLI tools (not bundled here). `KTX2Loader` is lazy-loaded automatically whenever `?file=` references a `*ktx2*.glb`.
- `serve.json` and `_headers` configure immutable caching for `.glb` assets on `serve`, Netlify, and Cloudflare Pages.
