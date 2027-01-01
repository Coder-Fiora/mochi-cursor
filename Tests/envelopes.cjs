'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
require('../Web/engine.js');
const {Cue,voiceWave,isReply}=Mochi;
const names=['meow','chirp','soft','shiba','corgi','bunny','hamster','fox','panda'];
function stats(data){
 const wav=Buffer.from(data);
 const begin=wav.indexOf('data')+8,hz=wav.readUInt32LE(24),n=(wav.length-begin)/2;
 assert.ok(begin>=44);
 assert.equal(wav.readUInt32LE(4),wav.length-8);
 assert.equal(wav.readUInt32LE(28),hz*2);
 assert.equal(wav.readUInt32LE(begin-4),2*n);
 assert.equal(wav.readInt16LE(begin),0);
 assert.equal(wav.readInt16LE(wav.length-2),0);
 let peak=0,energy=0,first=n;
 for(let i=0;i<n;i++){
   const v=wav.readInt16LE(begin+2*i)/32768;
   energy+=v*v;peak=Math.max(peak,Math.abs(v));
   if(Math.abs(v)>.002)first=Math.min(first,i);
 }
 return {duration:n/hz,level:10*Math.log10(energy/n),peak,first:first/hz};
}
let checks=0;
const files=new Set();
for(const noise of [0,.5,.999]){
 Math.random=()=>noise;
 const calls=[];
 for(const [i,base] of names.entries()){
   const coat=i<3?0:i+5,variant=i<3?i:0;
   let call,lift;
   for(const cue of [Cue.call,Cue.pet,Cue.tap,Cue.lift,Cue.land]){
     const name=isReply(cue)?(coat?base+'_reply':'purr'):base;
     files.add(name);
     const src=fs.readFileSync(__dirname+'/../Assets/'+name+'.wav');
     const backup=Buffer.from(src);
     const out=voiceWave(src,cue,coat,variant);
     assert.ok(src.equals(backup),'source modified');
     const s=stats(out);
     const label=name+' cue '+cue+' '+JSON.stringify(s);
     assert.ok(s.level>-46&&s.level<-35&&s.peak<.105,label);
     assert.ok(s.first<.08,label);
     const limit=[0,0,0,.22,.28,.31][cue];
     if(limit)assert.ok(s.duration<=limit+.0001&&s.duration>limit-.06,label);
     if(cue===Cue.call){call=s.level;calls.push(call)}
     else assert.ok(s.level<call-.35,label);
     if(cue===Cue.lift){lift=s.level;assert.ok(s.duration<.29)}
     if(cue===Cue.land)assert.ok(lift-s.level>1.4,label);
     assert.ok(Math.abs(stats(voiceWave(src,cue,coat,variant,50)).level-s.level+6.02)<.02);
     assert.equal(stats(voiceWave(src,cue,coat,variant,0)).peak,0);
     checks++;
   }
 }
 assert.ok(Math.max(...calls)-Math.min(...calls)<2.5);
}
assert.equal(files.size,16);
// Use a strong carrier so the extra low contact layer cannot mask crossings.
const tone=Buffer.from(fs.readFileSync(__dirname+'/../Assets/shiba.wav'));
for(let i=44;i<tone.length;i+=2)tone.writeInt16LE(Math.round(12000*Math.sin((i-44)*Math.PI/24)),i);
function crossings(cue){
 const wav=Buffer.from(voiceWave(tone,cue,12,0)),n=(wav.length-44)/2;
 const sections=[0,0,0,0];
 for(let i=1;i<n;i++){
   if(wav.readInt16LE(44+2*i)>0&&wav.readInt16LE(42+2*i)<=0)sections[Math.floor(4*i/n)]++;
 }
 return sections[3]-sections[0];
}
assert.ok(crossings(Cue.lift)>4&&crossings(Cue.land)<-4);
// Isolate the additions from the original recordings. Only the contact
// layer should have a strong initial thump. Breath lasts longer than a tap.
const silent=Buffer.from(tone);silent.fill(0,44);
for(const coat of [0,8,9,10,11,12,13]){
 const layers=[1,2,3,4,5].map(c=>Buffer.from(voiceWave(silent,c,coat,0)));
 const peaks=layers.map(w=>stats(w).peak);
 assert.equal(peaks[0],0);
 assert.ok(peaks.slice(1,4).every(p=>p>.003&&p<.009));
 assert.ok(peaks[4]>.011&&peaks[4]<.04);
 const tail=w=>w.subarray(44+2*Math.round(.17*w.readUInt32LE(24))).some(v=>v!==0);
 assert.deepEqual(layers.map(tail),[false,true,false,false,false]);
}
for(const volume of [-1,101,NaN,'50',null])assert.equal(voiceWave(tone,2,9,0,volume),null);
for(const src of [tone.subarray(0,40),tone.subarray(0,88),new Uint8Array(72)])assert.equal(voiceWave(src,1,10,0),null);
assert.equal(voiceWave(tone,6,10,0),null);
console.log('PASS '+checks+' envelopes across 16 WAVs, layer balance, 0/50/100% gain, headroom, pitch glides, fades and malformed buffers');
