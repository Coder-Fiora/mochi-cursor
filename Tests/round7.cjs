'use strict';
const assert=require('node:assert/strict');
require('../Web/engine.js');
const {Player,Cue}=Mochi;
let taps=0,rolls=0,holds=0;
for(let coat=0;coat<14;coat++){
 const p=new Player();
 const step=(t,x,buttons=0,down=0)=>p.update(t,x,250,buttons,down,0,false,8,-1,coat);
 let last=-1;
 for(let i=0;i<1000;i++){
   const t=i*.04;
   const s=step(t,410,0,1);
   assert.equal(s.key,i%2?'roll':'left');
   if(s.cue){assert.equal(s.cue,Cue.tap);assert.ok(t-last>=.86);last=t;taps++}
   if(i%2)rolls++;
 }
 // Native sampling can miss the release while observing both presses.
 step(41,410,1);
 assert.equal(step(41.01,410,1,1).key,'left');
 step(41.10,410);
 step(42,410,1,1);
 assert.equal(step(42.13,412,1,1).key,'roll');
 assert.equal(step(42.16,412).cue,0);
 step(43,412,1,1);
 assert.equal(step(43.4,412,1,1).key,'left');
 step(43.5,455,1);
 assert.equal(step(43.51,455,1,1).drag,false);
 step(44,455);
 // A long hold spanning a full day still responds immediately to a
 // reversal. Alternating sub-threshold movement never accumulates.
 step(60,400,1);
 for(let i=1;i<=1800;i++)assert.ok(!step(60+i/60,400+(i%2?4:-4),1).drag);
 assert.equal(step(91,410,1).cue,Cue.lift);
 for(let i=1;i<=7200;i++){
   const s=step(91+i*12,410,1);
   assert.ok(s.drag&&s.t>=0&&s.t<1&&Number.isFinite(s.carry.sway));
   assert.equal(s.cue,0);holds++;
 }
 const t=86491;
 step(t+.016,810,1);step(t+.032,700,1);
 const release=step(t+.048,350);
 assert.ok(!release.drag&&p.vx<0);
 assert.equal(step(t+.20,350).cue,Cue.land);
 assert.equal(step(t+.35,350).cue,0);
 assert.equal(step(t+30,350).key,'sleep');
 assert.equal(step(t+86400,360).key,'wake');
}
console.log('PASS 14000 taps, '+rolls+' paired rolls, '+taps+' throttled cues, missed releases, '+holds+' samples across 14 day-long virtual holds and reversals');

const settings=[0,0,0,0,100,160,1];
function sample(t,x,y,b,coat,screen,down=0){
 const [sx,sy,w,h]=screen,left=x-sx,top=y-sy;
 const f=nativeFrame(t,x,y,b,down,0,false,8,142,coat,left,top,w-left,h-top,-1,false,settings);
 assert.ok(f.length<=8192&&f.every(Number.isFinite));
 assert.ok(left+f[0]>=70&&left+f[0]<=w-70&&top+f[1]>=70&&top+f[1]<=h-66);
 return f;
}
const screens=[[0,0,1440,900],[-1920,-180,1920,1080],[120,-720,1280,720],[1440,20,1600,1000]];
let jumps=0,cycles=0;
for(let coat=0;coat<14;coat++){
 resetPlayer();
 const start=sample(0,600,450,1,coat,screens[0],1);
 assert.equal(start[4],8);
 // A real swipe across an adjacent seam should still lift exactly once.
 const seam=sample(.08,-1,450,1,coat,screens[1]);
 assert.equal(seam[2],Cue.lift);
 for(let i=0;i<160;i++){
    const screen=screens[i%4],x=screen[0]+(i&4?0:screen[2]),y=screen[1]+(i&8?0:screen[3]);
    const f=sample(.1+i/60,x,y,1,coat,screen);
    assert.ok(f[4]===13&&f.length>6+f[5]&&f[2]===0);jumps++;
 }
 const up=sample(3,1440,20,0,coat,screens[3]);
 assert.equal(up.length,6+up[5]);
 assert.equal(sample(3.16,1440,20,0,coat,screens[3])[2],Cue.land);
 resetPlayer();
 for(let i=0;i<120;i++){
    const j=i%2;
    const f=sample(i/60,j?-1300:600,500,0,coat,screens[j]);
    assert.ok(![11,12].includes(f[4])&&f[2]===0);jumps++;
 }
 resetPlayer();
 let time=0;
 sample(time,600,450,0,coat,screens[0]);
 for(let i=0;i<24;i++){
   time+=3600;
   assert.equal(sample(time,600,450,0,coat,screens[0])[3],2);
   const state=restState();
   assert.ok(state.length<512);
   resetPlayer();restoreRest(state);
   time+=3600;
   const f=sample(time,605,450,0,coat,screens[0]);
   assert.equal(f[4],7);assert.equal(f[2],0);
   sample(time+.1,600,450,0,coat,screens[0]);
   cycles++;
 }
}
console.log('PASS '+jumps+' virtual display switches, signed origins, seam drags, no false shake and '+cycles+' native sleep snapshot/wake cycles');

// A new pet must not inherit a completed tap or pending touchdown,
// including changes between cat coats that share the same recordings.
for(let coat=0;coat<14;coat++){
 const p=new Player(),next=(coat+1)%14;
 const step=(t,x,b,c)=>p.update(t,x,80,b,0,0,false,8,-1,c);
 step(0,20,1,coat);step(.05,20,0,coat);
 assert.equal(step(.10,20,1,next).key,'left');
 step(.14,20,0,next);
 assert.equal(step(1,20,1,next).key,'left');
 assert.equal(step(1.10,80,1,next).cue,Cue.lift);
 step(1.15,80,0,next);
 for(let i=1;i<=36;i++)assert.equal(step(1.15+i/60,80,0,coat).cue,Cue.none);
}
console.log('PASS 14 coat changes between clicks and during rebound, no stale roll or contact');
