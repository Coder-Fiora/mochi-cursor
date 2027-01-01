'use strict';
// Check each animal at its own cadence, including a switch halfway through
// a grip. Advance synthetic time without a desktop or an output device.
const assert=require('node:assert/strict');
require('../Web/engine.js');
const {coats,Player,Cue,pose}=Mochi;
const names=['柴犬','柯基','垂耳兔','仓鼠','小狐狸','小熊猫'];
const hz=[1.82,1.92,1.60,2.25,1.77,1.48];
const phaseDistance=(a,b)=>Math.abs(((a-b+1.5)%1)-.5);
const step=(p,t,coat,x=400,b=1,grab=false)=>p.update(t,x,250,b,0,0,false,8,-1,coat,grab);
let switches=0;
for(let coat=8;coat<14;coat++){
 const name=names[coat-8];
 assert.equal(coats[coat][0],name);
 const p=new Player();
 step(p,0,coat);
 const start=step(p,.18,coat,400,1,true);
 assert.equal(start.cue,Cue.lift);
 const feet=[[],[],[],[]];
 let cycles=0,phase=start.t;
 // Each of the four paws must keep moving long after a normal nap deadline.
 for(let i=1;i<=12*60;i++){
   const s=step(p,.18+i/60,coat);
   assert.ok(s.drag&&s.key==='stretch'&&s.cue===Cue.none);
   const advance=(s.t-phase+1)%1;
   assert.ok(advance>.02&&advance<.043,name+' missed a beat');
   cycles+=advance;phase=s.t;
   if(i>11*60){
     const rig=pose(s.key,s.t,s.yaw,s.sign,coat,s.carry);
     rig.legs.forEach((leg,j)=>feet[j].push(leg.end[1]-leg.root[1]));
   }
 }
 assert.ok(Math.abs(cycles/12-hz[coat-8])<.01);
 const travel=Math.min(...feet.map(f=>Math.max(...f)-Math.min(...f)));
 assert.ok(travel>4,name+' stopped kicking');
 step(p,12.2,coat,400,0);
 assert.equal(step(p,12.35,coat,400,0).cue,Cue.land);
 assert.equal(step(p,12.8,coat,400,0).cue,Cue.none);
 assert.equal(step(p,21,coat,400,0).key,'sleep');
 const wake=step(p,22,coat,401,0);
 assert.equal(wake.key,'wake');assert.equal(wake.cue,Cue.none);
 console.log('PASS '+name+' '+(cycles/12).toFixed(2)+' Hz, min paw travel '+travel.toFixed(2)+', lift/land and silent wake');
}
for(let coat=0;coat<14;coat++)for(let next=0;next<14;next++)if(next!==coat){
 const p=new Player();
 step(p,0,coat);assert.equal(step(p,.04,coat,430).cue,Cue.lift);
 const held=step(p,3600.44,coat,430);
 const changed=step(p,3600.441,next,430);
 assert.ok(changed.drag&&changed.cue===Cue.none);
 assert.ok(phaseDistance(changed.t,held.t)<.004,'kick jumped '+coat+' -> '+next);
 assert.ok(phaseDistance(step(p,3600.51,next,430).t,changed.t)>.08);
 step(p,3600.52,next,430,0);
 assert.equal(step(p,3600.68,next,430,0).cue,Cue.none,'stale land');
 assert.equal(step(p,3601.3,next,430).key,'left');
 assert.equal(step(p,3601.34,next,430,0).cue,Cue.tap);
 const q=new Player();
 step(q,0,coat);step(q,.02,next);
 assert.equal(step(q,.05,next,400,0).cue,Cue.none,'stale tap');
 assert.equal(step(q,.11,next).key,'left');
 assert.equal(step(q,.15,next,400,0).cue,Cue.tap);
 switches++;
}
console.log('PASS '+switches+' directed coat switches during a held click and drag, continuous phase, no inherited replies');
