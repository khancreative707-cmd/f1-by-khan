# Prompt: plug my F1 car into the starter site

ROLE
You are a senior creative developer and web-graphics engineer. This folder is a finished, tested starter site ("Suspended"). I will attach one heavy GLB of a race car (about 40 MB, far too big for the web). Your job: shrink the car, plug it in, tune the look until it is premium, and prove it works. Do not rewrite the starter's shader, timeline, HUD or page layout. They are done and tested; only change them if something is actually broken, and say so.

WHAT THE STARTER ALREADY DOES
- A 4:5 stage, white studio. The car hangs from two wires at its nose and rolls about its own length axis from a side view to a roof view in a 4-second loop (index.html, `timeline(t)`).
- A single full-screen GLSL pass (`fx`) adds the intro flash, block and moire glitches, the orange scan band, the halftone and plot effects. A mint tracking box and readout follow the car.
- `placeCar()` auto-orients, scales, centres and hangs any GLB. `CFG` at the top of the car section holds every model-specific setting. All of them can be tried live from the URL: `?nose=-z&len=4.6&hook=.12&env=1.4&cam=13&pz=0.1&align=0`.
- `?t=0.5` freezes the loop at that time, so frames are reproducible. `tools/shots.mjs` screenshots frames. `tools/optimize.sh` is a starting point for compression. `assets/demo-coupe.glb` is a tiny stand-in that proves the pipeline: `?file=./assets/demo-coupe.glb&nose=-z`.
- It is static: ES modules + importmap from a CDN, no build step. Serve with `npx serve -l 5173 .` (a file:// URL will not work).

INPUT
My GLB (attached). Save the untouched original as `assets/source/car-original.glb` and never overwrite it.

TASKS, IN ORDER
1. INSPECT. Run `npx @gltf-transform/cli inspect` on the original. Report size split (geometry vs textures), triangle count, material and texture counts, texture resolutions, extensions used (transmission, volume, clearcoat, sheen), animations, cameras, lights. Choose the plan from those numbers.
2. OPTIMIZE to `assets/car.glb`. Targets: 8 MB or less (stretch: 5 MB), 350k triangles or fewer, textures 2048 px max (1024 for small parts) as WebP or KTX2, Meshopt geometry. Start from `tools/optimize.sh`, then go further if needed:
   - delete what no camera will ever see (engine bay and cockpit interior beyond what shows, underfloor detail, hidden fasteners), unused UV sets, animations, cameras and lights;
   - merge materials and atlas small textures where it does not change the look; dedup, prune, instance repeated parts (wheels, bolts);
   - simplify with an explicit error budget; size textures by on-screen importance;
   - replace KHR_materials_transmission and volume (they add extra render passes) with plain alpha transparency; keep clearcoat only if it looks good and runs well.
   Nothing visible from the side, roof or three-quarter view may be degraded. Keep a table: each step, size before and after.
3. PLUG IN. Set `CFG` (nose axis, length, hookX, pivotZ, camDist) until the car hangs from its nose cone by the two wires, is side-on at t=0.5, mid-turn at t=2.0, roof view at t=3.2, and sits fully inside the 4:5 frame at all three without clipping. Iterate with URL params, then bake the final values into `CFG` defaults. The tracking box must hug the car.
4. LOOK-DEV (lighting and materials only). Edit the studio environment (the box lights in `envScene`), `CFG.env`, the key light, and per-material values (roughness clamp, normalScale, envMapIntensity). Goal: white-studio premium look, crisp strip reflections on the bodywork, readable carbon and metal detail, no blown highlights, no flat grey. Do not touch the `fx` shader or `timeline`.
5. PERFORMANCE. Targets: 60 fps on a mid desktop GPU, 30 fps or better on a mid phone, loader visible during download. Add `<link rel="preload" as="fetch" crossorigin href="./assets/car.glb">`. The page already lowers render resolution when frames run slow. Report only numbers you measured, and say what hardware they came from. If you have no real GPU, say that instead of estimating.
6. QA. With `tools/shots.mjs`, capture t = 0.5, 1.1, 1.6, 2.0, 2.8, 3.2 and look at every frame. Check: console clean; no horizontal scroll at 390 px width; `?t=` works; `prefers-reduced-motion` shows a still roof view; if the GLB fails to load the fallback message appears.

RULES
- Keep it a static site. Do not add a framework or bundler. If you add one anyway, `npm start` must still work.
- Do not put team names, sponsor logos or livery text in the page copy. Leave the model itself as I made it.
- Do not claim a number you did not measure. Do not report a check as done unless you ran it.
- Before you start, state your plan in five lines. If the model has something unexpected (skinned animation, huge texture sets, multiple cars), tell me before you strip anything.

OPTIONAL ORCHESTRATION
If you can run parallel agents: A = optimizer (task 2), B = integrator (tasks 3, 4; waits for A's file), C = QA (tasks 5, 6). Use the strongest model for look-dev review and a fast one for scripted optimization.

FINAL REPORT (short)
Size table (original, final), final `CFG` values, where the screenshots are, measured fps with hardware, and anything risky or unfinished.
