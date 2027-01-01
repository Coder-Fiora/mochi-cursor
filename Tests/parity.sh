#!/bin/bash
# Run from the project directory. Pass x86_64 on Apple Silicon to test Rosetta.
set -euo pipefail
cd "$(dirname "$0")/.."
arch="${1:-$(uname -m)}"
case "$arch" in arm64|x86_64) ;; *) exit 2 ;; esac
work="$PWD/.build/replay-$arch"
mkdir -p "$work/cache"
cp Web/engine.js "$work/engine.js"
swiftc -module-cache-path "${CLANG_MODULE_CACHE_PATH:-$work/cache}" -swift-version 5 -O -target "$arch-apple-macosx13.0" \
  Native/Renderer.swift Native/Voice.swift Tests/NativeReplay.swift -o "$work/replay"
# Exercise JSCore with the same hardened runtime as the desktop app.
# An unsigned x86_64 helper can die at JSContext init under Rosetta.
codesign --force --options runtime --sign - --identifier local.mochi.replay "$work/replay"
MOCHI_REPLAY="$work/replay" node Tests/stage.cjs
