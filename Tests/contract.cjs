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
const macVoices = read('Native/Voice.swift').match(/let petVoices=\[([^\]]+)\]/);
assert(macVoices && macVoices[1].split(',').length === 6, 'Expected 6 petVoices in Native/Voice.swift');

// 3. Windows contract: 14 coats, 20 actions, 16 WAVs in resources.rc.in
const winSettings = read('Windows/settings.h');
const winCoats = winSettings.match(/\{L"Coat",L"宠物与毛色",0,\{([^}]+)\}\}/);
assert(winCoats && winCoats[1].split(',').length === 14, 'Expected 14 coats in Windows/settings.h');
const winActions = winSettings.match(/const wchar_t\* labels\[\]=\{([^}]+)\};/);
assert(winActions && winActions[1].split(',').length === 20, 'Expected 20 actions in Windows/settings.h');

const wavFiles = fs.readdirSync(path.join(root, 'Assets')).filter(f => f.endsWith('.wav')).sort();
assert.strictEqual(wavFiles.length, 16, `Expected 16 WAV files in Assets/, got ${wavFiles.length}`);
const rc = read('Windows/resources.rc.in');
const expectedWavOrder = [
  [110, 'meow.wav'], [111, 'chirp.wav'], [112, 'soft.wav'], [113, 'purr.wav'],
  [114, 'shiba.wav'], [115, 'shiba_reply.wav'], [116, 'corgi.wav'], [117, 'corgi_reply.wav'],
  [118, 'bunny.wav'], [119, 'bunny_reply.wav'], [120, 'hamster.wav'], [121, 'hamster_reply.wav'],
  [122, 'fox.wav'], [123, 'fox_reply.wav'], [124, 'panda.wav'], [125, 'panda_reply.wav']
];
for (const [id, wav] of expectedWavOrder) {
  assert(wavFiles.includes(wav), `Missing Assets/${wav}`);
  const re = new RegExp(`^${id}\\s+WAVE\\s+"@ROOT@/Assets/${wav.replace('.', '\\.')}"`, 'm');
  assert(re.test(rc), `WAV resource ID/order mismatch for ${id} -> Assets/${wav} in Windows/resources.rc.in`);
}

// All six pairs are short mono PCM clips with quiet endpoints.
// First-difference energy catches a return of the very shrill squeaks
// without requiring an audio device or an external FFT dependency.
const speciesOrder=['shiba','corgi','bunny','hamster','fox','panda'];
assert.deepStrictEqual(JSON.parse('['+macVoices[1]+']'),speciesOrder);
const webPairs=Array.from(read('Web/app.js').matchAll(/\['([A-Z]+)_WAV','\1_REPLY_WAV'\]/g),m=>m[1].toLowerCase());
assert.deepStrictEqual(webPairs,speciesOrder);
for(const species of speciesOrder){
  let callLevel;
  for(const suffix of ['', '_reply']){
    const name=species+suffix+'.wav';
    const wav=fs.readFileSync(path.join(root,'Assets',name));
    assert.equal(wav.toString('ascii',0,4),'RIFF');
    assert.equal(wav.toString('ascii',8,12),'WAVE');
    assert.equal(wav.readUInt16LE(20),1);
    assert.equal(wav.readUInt16LE(22),1);
    assert.equal(wav.readUInt32LE(24),24000);
    assert.equal(wav.readUInt16LE(34),16);
    assert.equal(wav.toString('ascii',36,40),'data');
    assert.equal(wav.readUInt32LE(40),wav.length-44);
    const count=(wav.length-44)/2;
    assert(count>9600 && count<=20400,name+' duration');
    let sum=0,high=0,peak=0,prev=0;
    for(let i=44;i<wav.length;i+=2){
      const x=wav.readInt16LE(i)/32768;
      peak=Math.max(peak,Math.abs(x));sum+=x*x;high+=(x-prev)**2;prev=x;
    }
    assert(wav.readInt16LE(44)===0 && prev===0,name+' endpoints');
    const level=10*Math.log10(sum/count);
    assert(level>=-36 && level<=-28 && peak<.18,name+' headroom');
    assert(high/sum<.16,name+' high frequency content');
    if(suffix)assert(level<callLevel,name+' response should be quieter');
    else callLevel=level;
  }
}
console.log('PASS 6 pet call/reply pairs: routing, duration, headroom, relative volume and spectral balance');

// 4. Version parity across Mac, Windows, CMake, and user docs
const plist = read('Native/Info.plist');
const verMatch = plist.match(/<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/);
assert(verMatch, 'Missing CFBundleShortVersionString in Native/Info.plist');
const version = verMatch[1];
assert(read('Windows/build.ps1').includes(`Mochi-${version}-Windows-x64.zip`), 'Version mismatch in Windows/build.ps1');
assert(read('Windows/CMakeLists.txt').includes(`project(MochiCursor VERSION ${version}`), 'Version mismatch in Windows/CMakeLists.txt');
assert(rc.includes(`VALUE "FileVersion", "${version}"`), 'FileVersion mismatch in Windows/resources.rc.in');
assert(rc.includes(`VALUE "ProductVersion", "${version}"`), 'ProductVersion mismatch in Windows/resources.rc.in');
assert(read('Windows/main.cpp').includes(`麻薯猫 ${version}`), 'About dialog version mismatch in Windows/main.cpp');
assert(winSettings.includes(`Mochi ${version}`), 'Menu version mismatch in Windows/settings.h');
assert(read('Windows/README.txt').includes(`Mochi Cursor ${version}`), 'Version mismatch in Windows/README.txt');
assert(read('安装与使用.txt').includes(`Mochi 麻薯猫 ${version}`), 'Version mismatch in 安装与使用.txt');

// 5. Byte-for-byte Playground.html freshness check (matches package_web.py)
let expectedPlayground = read('Web/index.html')
  .replace('/*STYLE*/', read('Web/style.css'))
  .replace('/*ENGINE*/', read('Web/engine.js'))
  .replace('/*APP*/', read('Web/app.js'));
for (const wav of wavFiles) {
  const token = wav.slice(0, -4).toUpperCase() + '_WAV';
  const b64 = fs.readFileSync(path.join(root, 'Assets', wav)).toString('base64');
  expectedPlayground = expectedPlayground.split(token).join(b64);
}
const actualPlayground = read('Playground.html');
assert.strictEqual(actualPlayground, expectedPlayground, 'Playground.html is stale; run python3 package_web.py');

console.log(`PASS contract checks: version=${version}, coats=14, actions=20, wavs=16 (IDs 110..125), Playground.html byte-for-byte fresh`);
