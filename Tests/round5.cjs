'use strict';
const assert=require('node:assert/strict');
require('../Web/engine.js');
const {Player,Cue,byKey,draw}=Mochi;
const pets=[8,9,10,11,12,13],rates=[18,22.5,30,60,120];
const tau=2*Math.PI;
const command=s=>draw(s.key,s.t,s.yaw,s.coat,false,s.sign,s.transition,s.motion);
const bounds=(x,y)=>[x,y,960-x,640-y];

// Read the actual packed path independently of the engine's bounds code.
// Count the four paw fills separately from their white outlines and pads.
function verifyFrame(a,x,y,size){
 assert.ok(a.length<=8192&&a.every(Number.isFinite));
 const scale=size/96,cx=x+a[0],cy=y+a[1];
 let feet=0;
 for(let i=6;i<6+a[5];){
   const color=a[i],alpha=a[i+1],r=a[i+2]/2,end=i+4+a[i+3];i+=4;
   if(alpha<=.5){i=end;continue}
   while(i<end){
     const op=a[i++];
     if(op===3)continue;
     for(let j=0;j<(op===2?3:1);j++){
       const px=cx+a[i++]*scale,py=cy+a[i++]*scale;
       const rx=op===4?a[i++]:0,ry=op===4?a[i++]:0;
       if(rx===6.35&&ry===5.35&&!r&&color!==0xfffdf7)feet++;
       assert.ok(px-(r+rx)*scale>=0&&px+(r+rx)*scale<=960,'clipped horizontally');
       assert.ok(py-(r+ry)*scale>=0&&py+(r+ry)*scale<=640,'clipped vertically');
     }
   }
   assert.equal(i,end);
 }
 assert.equal(feet,4);
}

let count=0;
for(const coat of pets)for(const size of [44,142])for(const distance of [50,160])
 for(const [x,y] of [[0,0],[0,640],[960,0],[960,640],[0,320],[960,320],[480,0],[480,640]]){
   resetPlayer();
   const run=(t,x,y,mask)=>nativeFrame(t,x,y,mask,0,0,false,25,size,coat,...bounds(x,y),-1,true,[0,0,0,1,100,distance,1]);
   run(0,480,320,1);
   const cues=[];
   for(let i=1;i<=44;i++){
     const a=run(i/30,x,y,i<28?1:0);
     verifyFrame(a,x,y,size);count++;
     assert.equal(a[5]+6<a.length,i<28);
     if(a[2])cues.push(a[2]);
   }
   assert.deepEqual(cues,[Cue.lift,Cue.land]);
 }
console.log('PASS '+count+' bounded frames, 4 paw fills, both size/distance extremes, 4 edges and 4 corners');

for(const coat of pets)for(const fps of rates)for(const sign of [-1,1])for(const held of [0,1]){
 const p=new Player(),n=Math.round(fps),cues=[];
 let spins=0;
 resetPlayer();
 for(let i=0;i<=2*n;i++){
   const t=i/fps,angle=tau*sign*Math.min(i/n,1);
   const x=480+110*Math.cos(angle),y=320+110*Math.sin(angle),mask=i<=n?held:0;
   const s=p.update(t,x,y,mask,0,0,false,25,-1,coat);
   const a=nativeFrame(t,x,y,mask,0,0,false,25,96,coat,...bounds(x,y),-1,true);
   assert.equal(a[2],s.cue);assert.equal(a[4],byKey[s.key].id);
   if(s.cue)cues.push(s.cue);
   if(held&&i>2&&i<=n)assert.ok(s.drag&&s.carry);
   if(s.key==='dizzy'){
     assert.equal(s.sign,sign);
     if(held)assert.ok(t>=(n+1)/fps+.47);
     if(!s.t)spins++;
   }
 }
 assert.equal(spins,1);
 assert.deepEqual(cues,held?[4,5]:[]);
}
for(const stop of ['pause','straight','regrab','partial','slow']){
 const p=new Player(),n=stop==='slow'?240:60;
 let x,y;
 for(let i=0;i<=n;i++){
   const a=tau*i/n*(stop==='partial'?.68:1);
   x=480+110*Math.cos(a);y=320+110*Math.sin(a);
   p.update(i/60,x,y,1,0,0,false);
 }
 if(stop==='pause')p.update(n/60+.4,x,y,1,0,0,false);
 if(stop==='straight')for(let i=1;i<=24;i++){
   y+=8;p.update((n+i)/60,x,y,1,0,0,false);
 }
 const end=n/60+(stop==='pause'||stop==='straight'?.42:.016);
 for(let i=0;i<55;i++){
    const s=p.update(end+i/60,x,y,stop==='regrab'&&i>=3?1:0,0,0,false);
    assert.notEqual(s.key,'dizzy',stop);
 }
}
console.log('PASS 120 clockwise/counterclockwise circles, lifted and free, no queued fling after pause, straight exit, regrab, partial or slow arc');

// A settled grip falls quadratically. Inspect a layer derived from the
// rendered height as well as the transition and the contact sound.
for(const coat of pets)for(const [x,y] of [[0,0],[960,0],[0,640],[960,640]]){
 const p=new Player(),run=(t,b)=>({...p.update(t,x,y,b,0,0,false,25,-1,coat,false,
      {left:x,top:y,right:960-x,bottom:640-y}),coat});
 p.update(0,480,320,1,0,0,false,25,-1,coat);
 for(let i=1;i<=60;i++)run(i/60,1);
 const times=[0,.035,.07,.105,.141,.2,.34,.51],states=times.map(t=>run(1.1+t,0));
 const heights=states.slice(0,5).map(s=>command(s)[7]);
 const d=heights.slice(1).map((v,i)=>v-heights[i]);
 assert.ok(d[0]>0&&d.slice(1).every((v,i)=>v>d[i]));
 assert.ok(Math.abs(states[2].transition.fall-.25)<1e-6);
 assert.deepEqual(states.filter(s=>s.cue).map(s=>s.cue),[5]);
 assert.equal(states[4].cue,5);
 assert.ok(states[5].motion.land>.7&&states[6].motion.land<-.22&&states[6].motion.air>1);
 const m=states[2].motion;
 assert.ok(m.edgeKick*(x-480)>0&&m.edgeKickY*(y-320)>0);
 const [cx,cy]=Mochi.boundedCenter(x,y,960,640,1,command(states[2]),m);
 const [x0,y0]=Mochi.boundedCenter(x,y,960,640,1,command(states[2]),null);
 assert.ok((cx-x0)*Math.sign(480-x)>5&&(cy-y0)*Math.sign(320-y)>5);
 assert.equal(states.at(-1).motion,null);
}
console.log('PASS quadratic descent, one contact cue, independent corner recoil, compression, airborne rebound and settle');

for(const coat of pets){
 const p=new Player(),step=(t,b,x=0,down=0)=>p.update(t,x,0,b,down,0,false,8,-1,coat);
 step(0,1);step(.04,1,12);step(.08,0,12);
 assert.equal(step(.18,1,12).key,'left');
 step(.24,3,12);step(.25,0,12);
 assert.equal(step(.31,1,12).key,'left');
 step(.6,0,12);assert.equal(step(.65,1,12).key,'left');
 step(.7,0,12);assert.equal(step(.8,1,12).key,'roll');
 assert.equal(step(.83,0,12).cue,0);
 assert.equal(step(.91,1,12).key,'left');
 step(.95,0,12);assert.equal(step(1.05,0,62,1).key,'left');
 for(const nap of [8,15,25,60,180]){
   const q=new Player(),tick=(t,x=0,b=0)=>q.update(t,x,0,b,0,0,false,nap,-1,coat);
   tick(0);
   let yawns=0,prev='idle';
   for(let i=0;i<=nap*12;i++){
      const t=i/12,s=tick(t);
      if(t>=nap-4.75&&s.key==='yawn'&&prev!==s.key)yawns++;
      if(t>=nap-2.09&&t<nap)assert.equal(s.key,'lie');
      prev=s.key;
   }
   assert.equal(yawns,1);assert.equal(prev,'sleep');assert.equal(tick(nap+.1,12).key,'wake');
   assert.equal(tick(nap*2-4,12).key,'yawn');
   assert.equal(tick(nap*2-3.9,12,1).key,'left');
 }
}
console.log('PASS double tap exclusions, five nap lengths, yawn, lie, sleep, wake, rearm and interruption');
