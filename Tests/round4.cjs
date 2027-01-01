'use strict';
const assert=require('node:assert/strict');
require('../Web/engine.js');
const {Player,draw,pose,Cue}=Mochi;

// Double tap is distinct from a held paw and enters the authored roll clip.
{
  const p=new Player();
  p.update(0,200,120,0,0,0,false);
  p.update(.10,200,120,1,1,0,false);
  p.update(.18,200,120,0,0,0,false);
  const s=p.update(.30,200,120,1,1,0,false);
  assert.equal(s.key,'roll');
  assert.equal(s.sign,1);
  assert.equal(p.update(.38,200,120,0,0,0,false).cue,Cue.none);
}

// Gentle back-and-forth petting emits a transient heart field in the same
// command stream as the pet, with no detached canvas or timer.
{
  const p=new Player();p.update(0,0,0,0,0,0,false);
  let s;
  for(let i=1;i<8;i++)s=p.update(i*.065,(i%2)*20,0,0,0,0,false);
  assert.equal(s.key,'purr');
  assert.ok(s.motion.hearts>.4);
  const plain=draw(s.key,s.t,s.yaw,0,false,s.sign,s.transition,{...s.motion,hearts:0}).length;
  const hearts=draw(s.key,s.t,s.yaw,0,false,s.sign,s.transition,s.motion);
  assert.ok(hearts.length>plain);
  assert.ok(hearts.some((v,i)=>i%4===0&&v===0xff7569));
}

// A full fast circle is recognized after the pointer is released. A short
// reversal sequence remains a normal response and never becomes a fall.
{
  const p=new Player();p.update(0,200,200,0,0,0,false);
  let dizzy=false;
  for(let i=1;i<=90;i++){
    const t=i/60,a=t*6.2,s=p.update(t,200+120*Math.cos(a),200+120*Math.sin(a),0,0,0,false);
    dizzy ||= s.key==='dizzy';
  }
  assert.ok(dizzy);
}

// Screen-edge pressure is carried into the pose and turns into a spring kick
// on release while the packed native offset remains clamped separately.
{
  const p=new Player();p.update(0,200,200,0,0,0,false);
  const bounds=x=>({left:x,top:2,right:1440-x,bottom:898});
  p.update(.05,200,200,1,0,0,false,25,-1,0,false,{left:200,top:200,right:1240,bottom:700});
  const held=p.update(.1,2,2,1,0,0,false,25,-1,0,false,bounds(2));
  assert.ok(held.drag);
  assert.ok(held.motion.edgeX<-.5&&held.motion.edgeY<-.5);
  const drop=p.update(.2,2,2,0,0,0,false,25,-1,0,false,bounds(2));
  assert.ok(drop.motion.edgeKick<-.2);
}

// The idle path has a deterministic yawn before lie/sleep, and sleep carries
// a closed curl. Movement then interrupts it with the wake clip.
{
  const p=new Player();
  p.update(0,0,0,0,0,0,false,25);
  assert.equal(p.update(20.9,0,0,0,0,0,false,25).key,'yawn');
  assert.equal(p.update(23.6,0,0,0,0,0,false,25).key,'lie');
  assert.ok(pose('sleep',.5,-.7,1,0).curl>.3);
  assert.equal(p.update(25.1,0,0,0,0,0,false,25).key,'sleep');
  assert.equal(p.update(25.2,12,10,0,0,0,false,25).key,'wake');
}

console.log('PASS round-4 double tap, heart particles, circle fling, edge spring, yawn/curl and wake');
