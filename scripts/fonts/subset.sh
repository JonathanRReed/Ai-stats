#!/bin/sh
# Cuts the upright faces down to the characters the pages use, plus the accented letters common in names, so every page
# can wait for all five (src/styles/faces.css). Other letters still come from the full files (src/components/Layout.astro).
# Hinting stays, for Windows. Needs fonttools and brotli on the PATH.
# Both families are under the SIL Open Font License 1.1. The notices stay in each file's name table.
set -e
cd "$(dirname "$0")/../.."
RANGE='U+0020-007E,U+00A0,U+00B0-00B2,U+00B7,U+00BD,U+00C9,U+00D6-00D7,U+00DC,U+00E0-00EB,U+00ED,U+00EF,U+00F1,U+00F3-00F4,U+00F6-00F8,U+00FA,U+00FC,U+0151,U+2013-2014,U+2018-2019,U+201C-201D,U+2022,U+2026,U+2039-203A,U+20AC,U+2190-2193,U+2197,U+2212,U+2248,U+2264-2265'
cut() { # source, output, layout features
  pyftsubset "public/fonts/$1.woff2" --unicodes="$RANGE" --layout-features="$3" \
    --name-IDs=0,1,2,3,4,5,6,7,13,14 --flavor=woff2 --output-file="src/fonts/$2.woff2"
}
mkdir -p src/fonts
for face in Book Medium Semibold Bold; do cut "nebula-sans/NebulaSans-$face" "NebulaSans-$face" kern,liga,ccmp,locl,mark,mkmk,tnum; done
cut jetbrains-mono/JetBrainsMono-Variable JetBrainsMono-Variable kern,ccmp,locl,mark,mkmk
# The site never sets JetBrains Mono lighter than 400, so the small file holds only those weights.
mono=src/fonts/JetBrainsMono-Variable.woff2
fonttools varLib.instancer "$mono" wght=400:800 --quiet -o "$mono.tmp" && mv "$mono.tmp" "$mono"
