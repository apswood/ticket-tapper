#!/usr/bin/env sh
# Trim the heading font to the characters the site uses (TICK-P11-07 P5).
# Needs fonttools and brotli: pip install fonttools brotli
# The full font stays in fonts-src/; public/fonts/ ships the subset. Characters outside the
# subset fall back to the system font through unicode-range in app.css, so keep the two lists
# in step.
set -eu
cd "$(dirname "$0")/.."
pyftsubset fonts-src/SchibstedGrotesk-wght.woff2 \
  --unicodes="U+0020-007E,U+00A3,U+00A7,U+00B7,U+00D7,U+00E9,U+2013-2014,U+2018-201D,U+2022,U+2026" \
  --layout-features="kern,liga,tnum,pnum" \
  --flavor=woff2 \
  --output-file=public/fonts/SchibstedGrotesk-wght.woff2
ls -l public/fonts/SchibstedGrotesk-wght.woff2
