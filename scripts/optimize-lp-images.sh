#!/bin/bash
# Makes phone-sized copies of the photos the ad landing pages use.
# The originals run up to 4032px and 4 MB; a phone needs about 640px.
# Output: public/images/lp/<folder>-<name>-{640,1280}.webp.
# Needs sips (macOS) and cwebp (brew install webp). Run from the repo root
# after adding a photo to src/data/landing-pages.ts, then commit the output.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=public/images/lp
mkdir -p "$OUT"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
grep -oE '"/images/[^"]+\.(jpe?g|png)"' src/data/landing-pages.ts | tr -d '"' | sort -u | while read -r SRC; do
  IN="public$SRC"
  [ -f "$IN" ] || { echo "missing: $IN" >&2; exit 1; }
  BASE=$(echo "${SRC#/images/}" | sed -E 's/\.(jpe?g|png)$//; s#/#-#g')
  for W in 640 1280; do
    [ -f "$OUT/$BASE-$W.webp" ] && continue
    sips -s format jpeg -Z "$W" "$IN" --out "$TMP/$BASE-$W.jpg" >/dev/null
    cwebp -quiet -q 72 "$TMP/$BASE-$W.jpg" -o "$OUT/$BASE-$W.webp"
  done
  echo "ok $BASE"
done
