'use strict';
const assert=require('node:assert/strict');
require('../Web/engine.js');
const {Player,draw,pose,Cue,voiceMix}=Mochi;
const range=xs=>Math.max(...xs)-Math.min(...xs);

// Read the actual painted paws. A moving shadow, head or yarn ball alone
// must not make a frozen-leg regression pass. Detect occlusion by later
// solid body ellipses and thick, round-capped strokes in the same stream.
// A grid estimates the area of each paw left visible. Include the yarn
// footprint conservatively even though it is now drawn behind the paws.
const grid=[];
for(let u=-6;u<=6;u+=2)for(let v=-5;v<=5;v+=2)
 if((u/6.35)**2+(v/5.35)**2<1)grid.push([u,v]);
function paws(a,bx,by){
 const feet=[];
 for(let i=0;i<a.length;i+=4+a[i+3]){
   const w=a[i+2],op=a[i+4],x=a[i+5],y=a[i+6];
   if(a[i+1]<.6||a[i]===0xfffdf7)continue;
   for(const f of feet){
     if(op===4&&a[i+7]>=6.3){
       f.points=f.points.filter(([u,v])=>((u-x)/a[i+7])**2+((v-y)/a[i+8])**2>1);
     }else if(op===0&&a[i+3]===6&&w>=10){
       const dx=a[i+8]-x,dy=a[i+9]-y;
       f.points=f.points.filter(([u,v])=>{
          const r=Math.max(0,Math.min(1,((u-x)*dx+(v-y)*dy)/(dx*dx+dy*dy||1)));
          return (u-x-r*dx)**2+(v-y-r*dy)**2>(w/2)**2;
       });
     }
   }
   if(op===4&&a[i+7]===6.35&&w===0){
     const points=grid.map(([u,v])=>[x+u,y+v]).filter(([u,v])=>(u-bx)**2+(v-by)**2>16**2);
     feet.push({x,y,points});
   }
 }
 assert.equal(feet.length,4);
 return feet;
}

let minSpan=Infinity,minVisible=1,frames=0;
let minSwing=1,swings=0;
const groups=[0,8,9,10,11,12,13],rates=[18,30,60,120];
for(const coat of groups)for(const fps of rates)for(const sign of [-1,1]){
 resetPlayer();
 const p=new Player(),cues=[],series=[[],[],[],[]],sway=[],landing=[];
 const tossed=[[],[],[],[]],still=[],fast=[];
 for(let j=0;j<fps;j++){
    const x=400-sign*(1-j/fps)*240;
    p.update(j/fps,x,350,0,0,0,false,25,-1,coat);
    nativeFrame(j/fps,x,350,0,0,0,false,25,68,coat,500,500,500,500,-1,true);
 }
 const dt=1/fps;
 for(let i=0;i<=6*fps;i++){
   const t=i*dt,buttons=t<5?1:0;
   // Hold the paw, lift, reverse repeatedly, then stop moving for 3 s.
   const x=400+(t>.5&&t<2?135*Math.sin((t-.5)*Math.PI*4):0);
   const y=350+(t>.5&&t<2?80*Math.sin((t-.5)*Math.PI*4):0);
   const s=p.update(1+t,x,y,buttons,0,0,false,25,-1,coat);
   const frame=nativeFrame(1+t,x,y,buttons,0,0,false,25,68,coat,500,500,500,500,-1,true);
   assert.equal(frame[2],s.cue);
   assert.equal(frame[4],Mochi.byKey[s.key].id);
   assert.equal(frame.length>6+frame[5],s.drag);
   if(s.cue)cues.push(s.cue);
   if(t>.7&&t<5){
     assert.ok(s.drag&&s.carry);
     assert.equal(frame[3],0);
     assert.ok(frame.length<=8192&&frame.every(Number.isFinite));
     sway.push(s.carry.sway);
     if(t>2.8||t>.85&&t<2){
       const d=draw(s.key,s.t,s.yaw,coat,false,s.sign,s.transition,s.motion);
       assert.deepEqual([...frame.subarray(6,6+frame[5])],d);
       const rig=pose(s.key,s.t,s.yaw,s.sign,coat,s.carry);
       const moving=t<2;
       (moving?fast:still).push(rig);
       assert.equal(Math.sign(s.yaw),sign);
       // Paint order is depth order, not fixed left/right anatomical order.
       const depth=l=>l.root[2]*Math.cos(rig.yaw)-l.root[0]*Math.sin(rig.yaw);
       const sorted=rig.legs.slice().sort((a,b)=>depth(a)-depth(b));
       paws(d,-frame[0]*96/68,-frame[1]*96/68).forEach((f,j)=>{
         const leg=sorted[j];
         (moving?tossed:series)[rig.legs.indexOf(leg)].push({y:f.y,visible:f.points.length>grid.length*.25,
                                              extension:leg.end[1]-leg.root[1]});
       });
       if(moving)swings++;else frames++;
     }
   }
   if(t>=5&&t<5.48){
      assert.ok(!s.drag&&s.key!=='dizzy'&&s.key!=='purr');
      landing.push(s.motion.land);
   }
   if(t>5.6)assert.ok(!s.motion&&s.key==='idle');
 }
 assert.ok(Math.min(...sway)<-.4&&Math.max(...sway)>.4&&Math.abs(sway.at(-1))<.01);
 assert.ok(Math.max(...landing)>.7&&Math.min(...landing)<-.22);
 assert.deepEqual(cues,[Cue.lift,Cue.land]);
 for(const rows of [fast,still]){
   for(const ear of [0,1])assert.ok(range(rows.map(r=>r.ears[ear]))>2,'each ear flutters');
   assert.ok(range(rows.map(r=>r.earDrift))>1.2,'ear swings sideways');
   assert.ok(range(rows.map(r=>r.tail.at(-1)[0]-r.hip[0]))>2,'tail moves relative to hip');
 }
 for(const foot of tossed){
   const fraction=foot.filter(p=>p.visible).length/foot.length;
   minSwing=Math.min(minSwing,fraction);
   assert.ok(fraction>.60&&range(foot.map(p=>p.extension))>4,'hidden or rigid paw during reversals '+coat);
 }
 for(const foot of series){
   const span=range(foot.map(p=>p.y));
   minSpan=Math.min(minSpan,span);
   assert.ok(span>4&&range(foot.map(p=>p.extension))>4,'Each foot kicks relative to its own root');
   const fraction=foot.filter(p=>p.visible).length/foot.length;
   minVisible=Math.min(minVisible,fraction);
   assert.ok(fraction>.75,'Paw hidden for coat '+coat+' at '+fps+' FPS '+fraction);
 }
}
console.log('PASS 7 pets × 4 frame rates × 2 headings, '+frames+' held frames, minimum projected vertical travel '+minSpan.toFixed(2)+', minimum visible '+(minVisible*100).toFixed(1)+'%');
console.log('PASS '+swings+' fast swing frames, minimum visible '+(minSwing*100).toFixed(1)+'%, ears and tail in both regimes');

// Measure the shape of each stroke independently of stride frequency.
function stroke(coat,leg,axis){
 return Array.from({length:180},(_,i)=>{
   const f=pose('stretch',i/180,-.86,1,coat,{wave:1,effort:0,sway:0,heave:0,blink:0}).legs[leg];
   return f.end[axis]-f.root[axis];
 });
}
const fore=(coat,axis=2)=>stroke(coat,2,axis);
assert.ok(Math.max(...fore(0))>17); // cat reaches
assert.ok(range(fore(8,1))>12&&range(fore(8))>23); // Shiba scoop
assert.ok(range(fore(9,0))>10&&range(fore(9))<16); // corgi paddles out
assert.ok(range(stroke(10,0,2))>1.7*range(fore(10))); // long hocks
const peaks=xs=>xs.filter((x,i)=>x>xs[(i+1)%xs.length]&&x>xs[(i+xs.length-1)%xs.length]).length;
assert.equal(peaks(fore(11)),2);
assert.equal(peaks(stroke(11,0,2)),1);
assert.ok(range(fore(12))>23&&range(stroke(12,0,2))>23); // fox scissors
assert.equal(peaks(fore(13,0)),2); // panda opens both arms
console.log('PASS distinct fore/hind stroke shapes across all seven rigs');

// Click bursts, petting, a drag interrupted by other inputs, a rapid regrab.
{
 const p=new Player(),taps=[],calls=[];
 for(let i=0;i<40;i++){
   if(p.update(i*.06,0,0,0,1,0,false).cue)taps.push(i*.06);
 }
 assert.equal(taps.length,3);
 for(let i=0;i<80;i++){
   if(p.update(4+i*.06,0,0,0,0,0,true).cue)calls.push(i*.06);
 }
 assert.ok(calls.length>1&&calls.slice(1).every((t,i)=>t-calls[i]>=.57));
 const pet=new Player(),events=[];
 for(let j=0;j<10;j++){
   const s=pet.update(.065*j,j%2*20,0,0,0,0,false);
   if(s.cue)events.push(s.cue);
 }
 assert.deepEqual(events,[Cue.pet]);
 const q=new Player();
 q.update(0,0,0,1,0,0,false);
 assert.equal(q.update(.1,24,0,1,0,0,false).cue,Cue.lift);
 assert.equal(q.update(.3,24,0,3,2,1,false).key,'stretch');
 assert.equal(q.update(.4,24,0,2,0,0,false).key,'right');
 assert.ok(!q.drag);
 q.update(1,24,0,1,0,0,false);
 q.update(1.1,54,0,1,0,0,false);
 q.update(2,54,0,0,0,0,false);
 q.update(2.04,54,0,1,0,0,false);
 assert.equal(q.update(2.18,74,0,1,0,0,false).cue,Cue.lift);
}
for(const coat of [0,8,9,10,11,12,13])for(const cue of [1,2,3,4,5]){
 const pitches=[];
 for(let i=0;i<32;i++){
   const [gain,rate,limit]=voiceMix(cue,coat,i%3);
   assert.ok(gain>.12&&gain<.58&&rate>.89&&rate<1.09);
   assert.equal(limit,[0,0,0,.22,.28,.31][cue]);
   pitches.push(rate);
 }
 assert.ok(range(pitches)>.01);
}
console.log('PASS cue priority, tap and volume cooldowns, petting, chord, regrab, 35 pitch and gain profiles');

// Sensor jitter must not add up to a drag. A short lift gets a single
// reply, even if mouse-up and contact both precede the lift cooldown.
for(const fps of rates){
 const p=new Player(),events=[];
 for(let i=0;i<=fps*2;i++){
   const s=p.update(i/fps,i%2*3,i%3*2,1,0,0,false);
   assert.equal(s.drag,false);assert.equal(s.cue,0);
 }
 for(let i=1;i<=fps;i++){
    const s=p.update(2+i/fps,50,0,i===1?1:0,0,0,false);
    if(s.cue)events.push([s.cue,i/fps]);
 }
 assert.deepEqual(events.map(e=>e[0]),[4,5]);
 assert.ok(events[1][1]-events[0][1]>=.29 && events[1][1]-events[0][1]<.36);
}
const leans=new Set();
for(const coat of groups){
 const peak=[];
 for(const fps of rates){
    const p=new Player(),swing=[];
    for(let i=0;i<=2*fps;i++){
       const t=i/fps,x=Math.min(1,t)*900;
       const s=p.update(t,x,-x*.6,1,0,0,false,25,-1,coat);
       if(!s.drag)continue;
       const rig=pose(s.key,s.t,s.yaw,s.sign,coat,s.carry);
       assert.ok(Math.abs(rig.flip)<.48);
       if(i===fps){
          peak.push(rig.flip);
          assert.ok(s.carry.heave>.5 && s.carry.sway>.9);
       }
       if(t>1)swing.push(s.carry.sway);
    }
    assert.ok(Math.min(...swing)<-.06 && Math.abs(swing.at(-1))<.002);
 }
 assert.ok(range(peak)<.05);
 leans.add(peak.at(-1).toFixed(3));
}
assert.equal(leans.size,7);
for(const coat of groups){
 const p=new Player();
 p.update(0,0,0,0,0,0,false,25,-1,coat);
 const s=p.update(1/60,4,-4,0,0,0,false,25,-1,coat);
 const {lookX,lookY,listen,follow}=s.motion;
 assert.ok(lookX>listen&&listen>follow&&follow>0&&lookY<0);
 for(const key of ['idle','sleep','walk','run']){
   const start=pose(key,0,-.71,1,coat),end=pose(key,1,-.71,1,coat);
   for(const name of ['head','chest','hip','ears','tail']){
     const pts=end[name].flat();
     assert.ok(start[name].flat().every((x,i)=>Math.abs(pts[i]-x)<1e-6),key+' loop '+name);
   }
 }
}
console.log('PASS long-press jitter, short drop, heave, rebound, gaze lag and pose seams');
