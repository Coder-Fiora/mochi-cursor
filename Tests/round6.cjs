'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
require('../Web/engine.js');
const {Player,pose,draw,Cue,voiceWave,isReply}=Mochi;
const pets=['shiba','corgi','bunny','hamster','fox','panda'];
const rates=[18,22.5,24,30,32,60,120];
const span=xs=>Math.max(...xs)-Math.min(...xs);
const phases=new Set(),bounces=new Set();
let peak=0,latest=0,gestures=0;
const first40=Array.from({length:5},()=>[]);
for(let coat=8;coat<=13;coat++){
 const step=(p,t,x,b=1,vol=false,grab=false)=>p.update(t,x,300,b,0,0,vol,25,-1,coat,grab);
 const samples=[],eyes=[],ears=[],tails=[];
 for(const fps of rates){
   // Lift an already stationary toy. Miss several repaints in mid-cycle.
   const p=new Player(),q=new Player();
   step(p,0,300);
   const lift=step(p,.5,300,1,false,true);
   assert.ok(lift.drag&&lift.t===0&&lift.cue===Cue.lift);
   let last;
   for(let i=1;i<=8*fps;i++){
     if(i>2*fps&&i<2.3*fps)continue;
     last=step(p,.5+i/fps,300);
     assert.equal(last.cue,0);assert.ok(last.drag);
   }
   samples.push(last.t);
   // The three linked filters should have the same step response, even
   // when rates do not divide an exact number of frames per second.
   step(q,0,300,0);
   let m;
   for(let i=1;i<=Math.ceil(.12*fps);i++){
     const t=Math.min(.12,i/fps);
     m=step(q,t,300+320*t,0).motion;
   }
   assert.ok(m.lookX>m.listen&&m.listen>m.follow&&m.follow>0);
   eyes.push(m.lookX);ears.push(m.listen);tails.push(m.follow);
   // Last pointer sample can be coalesced into mouse-up. Run the same
   // trajectory with the last move delivered separately for comparison.
   for(const dir of [-1,1]){
     const throws=[];
     for(const separate of [true,false]){
       const drag=new Player(),cues=[];
       const send=(t,x,b,volume)=>{
         const s=step(drag,t,x,b,volume);
         if(s.cue)cues.push(s.cue);
         return s;
       };
       send(0,300,1,false);
       for(let i=1;i<=Math.floor(fps*2);i++)send(i/fps,300+dir*18,1,true);
       const t=(Math.floor(fps*2)+1)/fps,x=300+dir*(18+900/fps);
       if(separate)send(t,x,1,true);
       send(t,x,0,true);
       const contact=send(t+.141,x,0,true);
       const squash=send(t+.20,x,0,true),bounce=send(t+.35,x,0,true);
       assert.deepEqual(cues,[Cue.lift,Cue.land]);
       assert.equal(contact.key,'idle');
       assert.ok(contact.motion.slide*dir>1);
       assert.ok(squash.motion.land>.7&&bounce.motion.land<-.22);
       throws.push(contact.motion.slide);
       for(let i=1;i<=fps;i++){
         const settled=send(t+.35+i/fps,x,0,false);
         if(i/fps>.14)assert.ok(!settled.motion?.settle&&!settled.motion?.land);
       }
       assert.equal(send(t+1.4,x,0,false).motion,null);
       assert.deepEqual(cues,[Cue.lift,Cue.land]);
       gestures++;
     }
     assert.ok(span(throws)<1e-8);
   }
 }
 for(const values of [samples,eyes,ears,tails])assert.ok(span(values)<1e-8,JSON.stringify(values));
 phases.add(samples[0].toFixed(4));
 const quiet=new Player();
 step(quiet,0,300);step(quiet,.02,320);step(quiet,.8,320);step(quiet,1,320,0);
 bounces.add(step(quiet,1.35,320,0).motion.land.toFixed(3));

 // Eyes visible through the greeting, then two closed beats. Test the
 // actual pupil commands as well as independent ear and tail articulation.
 for(const dir of [-1,1]){
   const poses=[],closed=[];
   for(let i=0;i<=120;i++){
     const t=i/120,yaw=dir*2.4;
     const r=pose('purr',t,yaw,dir,coat);
     const d=draw('purr',t,yaw,coat,false,dir);
     let pupils=0;
     for(let k=0;k<d.length;k+=4+d[k+3])if(d[k]===0x12121b&&d[k+4]===4)pupils++;
     if(i===17||i===90)assert.equal(pupils,2);
     if(i===25||i===101)assert.equal(pupils,0);
     if(i>0&&r.blink>.68&&poses.at(-1).blink<=.68)closed.push(i);
     poses.push(r);
   }
   assert.equal(closed.length,2);
   for(const ear of [0,1])assert.ok(span(poses.map(p=>p.ears[ear]))>2.5);
   assert.ok(span(poses.map(p=>p.earDrift))>1);
   assert.ok(span(poses.map(p=>p.tail.at(-1)[0]-p.hip[0]))>2);
 }
 // Click and volume bursts must be bounded with no deferred reply.
 for(const mode of ['click','volume']){
   const p=new Player(),events=[];
   for(let i=0;i<600;i++){
     const t=i/120;
     const s=p.update(t,200,300,0,mode==='click'?1:0,0,mode==='volume',25,-1,coat);
     if(s.cue)events.push([s.cue,t]);
   }
   assert.ok(events.length>=4&&events.length<=7);
   assert.ok(events.every(([cue,t],i)=>cue===(mode==='click'?3:1)&&(!i||t-events[i-1][1]>=.8)));
   assert.equal(step(p,6,200,0).cue,0);
 }
 for(let cue=1;cue<=5;cue++){
   const file=pets[coat-8]+(isReply(cue)?'_reply':'');
   const src=fs.readFileSync(__dirname+'/../Assets/'+file+'.wav');
   for(const jitter of [0,.5,.999]){
     Math.random=()=>jitter;
     const w=Buffer.from(voiceWave(src,cue,coat,0)),hz=w.readUInt32LE(24),start=w.indexOf('data')+8;
     let first=Infinity,early=0,prev=0;
     const n=Math.floor(hz*.04);
     for(let k=start;k<w.length;k+=2){
       const v=w.readInt16LE(k)/32768,i=(k-start)/2;
       peak=Math.max(peak,Math.abs(v));
       if(Math.abs(v)>.002)first=Math.min(first,i/hz);
       if(i<n)early+=v*v;
       assert.ok(Math.abs(v-prev)<.05,'sample discontinuity '+file);
       prev=v;
     }
     assert.equal(prev,0);latest=Math.max(latest,first);
     if(jitter===.5)first40[cue-1].push(10*Math.log10(early/n));
   }
 }
}
assert.equal(phases.size,6);assert.equal(bounces.size,6);
assert.ok(peak<.08&&latest<.023);
const spread=first40.map(span);
assert.ok(spread.every((v,i)=>v<[6,7,4,4,3][i]),JSON.stringify(spread));
console.log('PASS six independent cadences and rebounds, 7 rates, missed repaints, gaze/ear/tail timing, 2 blinks and '+gestures+' throws with competing volume notifications');
console.log('PASS six-pet bursts, peak '+peak.toFixed(4)+', latest onset '+(latest*1000).toFixed(1)+' ms, first 40 ms range in dB by cue '+spread.map(v=>v.toFixed(2)).join('/'));
