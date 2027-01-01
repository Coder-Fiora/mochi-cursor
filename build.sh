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
if ! iconutil -c icns .build/Mochi.iconset -o "$app/Resources/Mochi.icns"; then
  # Some headless hosts cannot run iconutil. Pack the same ten PNGs in
  # ICNS records and reject incomplete iconsets or incorrect dimensions.
  echo "Using PNG iconset fallback" >&2
  python3 - "$app/Resources/Mochi.icns" <<'PY'
from pathlib import Path
from struct import pack, unpack
import sys

def record(tag, contents):
    return pack('>4sI', tag.encode(), len(contents) + 8) + contents

icons = []
for size, tags in [(16, ('icp4', 'ic11')), (32, ('icp5', 'ic12')),
                   (128, ('ic07', 'ic13')), (256, ('ic08', 'ic14')),
                   (512, ('ic09', 'ic10'))]:
    for scale, tag in enumerate(tags, 1):
        suffix = '@2x' if scale == 2 else ''
        path = Path('.build/Mochi.iconset') / f'icon_{size}x{size}{suffix}.png'
        png = path.read_bytes()
        if not png.startswith(b'\x89PNG\r\n\x1a\n') or unpack('>II', png[16:24]) != (size * scale,) * 2:
            raise SystemExit(f'Invalid icon: {path}')
        icons.append(record(tag, png))
Path(sys.argv[1]).write_bytes(record('icns', b''.join(icons)))
PY
fi
cp Native/Info.plist "$app/"
cp Assets/tray.png Assets/*.wav Web/engine.js "$app/Resources/"
cp .build/MochiDesktop.html "$app/Resources/Playground.html"
for platform in arm64 x86_64; do
  swiftc -swift-version 5 -O -target "${platform}-apple-macosx13.0" Native/*.swift -o ".build/Mochi-$platform"
done
lipo -create .build/Mochi-arm64 .build/Mochi-x86_64 -output "$app/MacOS/Mochi"
codesign --force --options runtime --sign - --identifier local.mochi.catcursor Mochi.app
codesign --verify --strict --all-architectures --verbose=2 Mochi.app
