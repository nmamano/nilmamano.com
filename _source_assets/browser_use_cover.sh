#!/bin/sh
# Renders the cover for the "Browser and Computer Use for Cloud Agents" blog post.
# Run from the repo root: sh _source_assets/browser_use_cover.sh
set -e
mkdir -p public/blog/browser-use
google-chrome --headless --disable-gpu --hide-scrollbars \
  --window-size=1200,630 --force-device-scale-factor=2 \
  --virtual-time-budget=4000 \
  --screenshot=public/blog/browser-use/cover.png \
  "file://$(pwd)/_source_assets/browser_use_cover.html" 2>/dev/null
echo "wrote public/blog/browser-use/cover.png"
