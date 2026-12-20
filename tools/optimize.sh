#!/usr/bin/env bash
# Usage: bash tools/optimize.sh assets/source/car-original.glb assets/car.glb [textureSize] [simplifyRatio]
# Shrinks a heavy glTF/GLB for the web: dedupe, prune, weld, simplify, Meshopt geometry, WebP textures.
# Check `npx @gltf-transform/cli optimize --help` first: flag names can change between CLI versions.
set -euo pipefail
IN="${1:?input glb}"; OUT="${2:?output glb}"; TEX="${3:-2048}"; RATIO="${4:-0.5}"
mkdir -p "$(dirname "$OUT")"
echo "before:"; ls -lh "$IN" | awk '{print $5, $9}'
npx --yes @gltf-transform/cli optimize "$IN" "$OUT" \
  --compress meshopt \
  --texture-compress webp --texture-size "$TEX" \
  --simplify true --simplify-ratio "$RATIO" --simplify-error 0.001
echo "after:"; ls -lh "$OUT" | awk '{print $5, $9}'
npx --yes @gltf-transform/cli inspect "$OUT" | head -60
