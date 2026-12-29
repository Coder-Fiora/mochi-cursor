'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

// 1. Engine contract: 14 coats, 20 clips
const ctx = { console, Math, Date, Float64Array, Int32Array, Uint8Array, Array, Object, Number, String, Boolean, JSON };
ctx.window = ctx; ctx.globalThis = ctx;
vm.runInNewContext(read('Web/engine.js'), ctx);
assert.strictEqual(ctx.Mochi.coats.length, 14, 'Expected 14 coats in Web/engine.js');
assert.strictEqual(ctx.Mochi.clips.length, 20, 'Expected 20 animations in Web/engine.js');

// 2. Native macOS contract: 14 coats, 20 actions, 6 petVoices
const macMain = read('Native/main.swift');
const macCoats = macMain.match(/let colors=\[([^\]]+)\]/);
assert(macCoats && macCoats[1].split(',').length === 14, 'Expected 14 coats in Native/main.swift');
const macActions = macMain.match(/let actions=\[([^\]]+)\]/);
assert(macActions && macActions[1].split(',').length === 20, 'Expected 20 actions in Native/main.swift');
const macVoices = macMain.match(/let petVoices=\[([^\]]+)\]/);
assert(macVoices && macVoices[1].split(',').length === 6, 'Expected 6 petVoices in Native/main.swift');

// 3. Windows contract: 14 coats, 20 actions, 16 WAVs in resources.rc.in
const winSettings = read('Windows/settings.h');
const winCoats = winSettings.match(/\{L"Coat",L"宠物与毛色",0,\{([^}]+)\}\}/);
assert(winCoats && winCoats[1].split(',').length === 14, 'Expected 14 coats in Windows/settings.h');
const winActions = winSettings.match(/const wchar_t\* labels\[\]=\{([^}]+)\};/);
assert(winActions && winActions[1].split(',').length === 20, 'Expected 20 actions in Windows/settings.h');

const wavFiles = fs.readdirSync(path.join(root, 'Assets')).filter(f => f.endsWith('.wav')).sort();
assert.strictEqual(wavFiles.length, 16, `Expected 16 WAV files in Assets/, got ${wavFiles.length}`);
const rc = read('Windows/resources.rc.in');
for (const wav of wavFiles) {
  assert(rc.includes(`Assets/${wav}`), `Missing ${wav} in Windows/resources.rc.in`);
}

// 4. Version parity across Mac and Windows
const plist = read('Native/Info.plist');
const verMatch = plist.match(/<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/);
assert(verMatch, 'Missing CFBundleShortVersionString in Native/Info.plist');
const version = verMatch[1];
assert(read('Windows/build.ps1').includes(`Mochi-${version}-Windows-x64.zip`), 'Version mismatch in Windows/build.ps1');
assert(rc.includes(`VALUE "FileVersion", "${version}"`), 'FileVersion mismatch in Windows/resources.rc.in');
assert(rc.includes(`VALUE "ProductVersion", "${version}"`), 'ProductVersion mismatch in Windows/resources.rc.in');
assert(read('Windows/main.cpp').includes(`麻薯猫 ${version}`), 'About dialog version mismatch in Windows/main.cpp');
assert(winSettings.includes(`Mochi ${version}`), 'Menu version mismatch in Windows/settings.h');

// 5. Playground.html contains engine.js and app.js updates
const playground = read('Playground.html');
assert(playground.includes('function solidBounds'), 'Playground.html missing solidBounds (run python3 package_web.py)');
assert(playground.includes('function sanitizePrefs'), 'Playground.html missing sanitizePrefs (run python3 package_web.py)');

console.log(`PASS contract checks: version=${version}, coats=14, actions=20, wavs=16, Playground.html fresh`);
