#!/bin/sh
# Cuts the preloaded faces down to the characters the pages use, so a slow connection fetches 5 small files.
# Other characters a full file holds still come from it, by unicode-range (src/components/Layout.astro).
# Needs fonttools and brotli, with fonttools' own python3 first on the PATH (or named in PYTHON).
# Both families are under the SIL Open Font License 1.1. The notices stay in each file's name table.
set -e
cd "$(dirname "$0")/../../public/fonts"
RANGE='U+0020-007E,U+00A0-00FF,U+2009,U+2013,U+2014,U+2018-201E,U+2020,U+2022,U+2026,U+2032,U+2033,U+2039,U+203A,U+20AC,U+2122,U+2190-2193,U+2212,U+2248,U+2260,U+2264,U+2265'
for face in nebula-sans/NebulaSans-Book nebula-sans/NebulaSans-Medium nebula-sans/NebulaSans-Semibold nebula-sans/NebulaSans-Bold jetbrains-mono/JetBrainsMono-Variable; do
  pyftsubset "$face.woff2" --unicodes="$RANGE" --layout-features=kern,liga,calt,ccmp,locl,mark,mkmk,tnum \
    --name-IDs=0,1,2,3,4,5,6,7,13,14 --name-languages='*' --flavor=woff2 --output-file="$face-latin.woff2"
done
# The site never sets JetBrains Mono lighter than 400, so the small file holds only those weights.
mono=jetbrains-mono/JetBrainsMono-Variable-latin.woff2
fonttools varLib.instancer "$mono" wght=400:800 --quiet -o "$mono.tmp" && mv "$mono.tmp" "$mono"

# The unicode-range of each full file, for Layout.astro and fonts.css. The small files' range is RANGE above.
"${PYTHON:-python3}" ../../scripts/fonts/ranges.py "$RANGE" nebula-sans/NebulaSans-Book.woff2 nebula-sans/NebulaSans-Medium.woff2 \
  nebula-sans/NebulaSans-Semibold.woff2 nebula-sans/NebulaSans-Bold.woff2 jetbrains-mono/JetBrainsMono-Variable.woff2
