#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p .build/Mochi.iconset
app="Mochi.app/Contents"
mkdir -p "$app/MacOS" "$app/Resources"
python3 package_web.py
for n in 16 32 128 256 512; do
  sips -z $n $n Assets/icon.png --out ".build/Mochi.iconset/icon_${n}x${n}.png" >/dev/null
  sips -z $((n*2)) $((n*2)) Assets/icon.png --out ".build/Mochi.iconset/icon_${n}x${n}@2x.png" >/dev/null
done
iconutil -c icns .build/Mochi.iconset -o "$app/Resources/Mochi.icns"
cp Native/Info.plist "$app/"
cp Assets/tray.png Assets/*.wav Web/engine.js "$app/Resources/"
cp .build/MochiDesktop.html "$app/Resources/Playground.html"
for platform in arm64 x86_64; do
  swiftc -swift-version 5 -O -target "${platform}-apple-macosx13.0" Native/*.swift -o ".build/Mochi-$platform"
done
lipo -create .build/Mochi-arm64 .build/Mochi-x86_64 -output "$app/MacOS/Mochi"
codesign --force --options runtime --sign - --identifier local.mochi.catcursor Mochi.app
codesign --verify --strict --all-architectures --verbose=2 Mochi.app
