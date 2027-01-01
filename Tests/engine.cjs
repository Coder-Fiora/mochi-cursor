'use strict'
const assert=require('node:assert/strict');
require('../Web/engine.js');
const {Player,clips,draw}=Mochi;
const sample=(p,t,x=100,mask=0,down=0,scroll=0,vol=false)=>p.update(t,x,100,mask,down,scroll,vol,25);
for(const [mask,key] of [[1,'left'],[2,'right'],[3,'both'],[4,'both']]){
 const p=new Player(); sample(p,0);assert.equal(sample(p,.1,100,mask,mask).key,key);
 for(let j=1;j<60;j++)assert.equal(sample(p,.1+j/60,100,mask).key,key);
 assert.equal(sample(p,1.11,100,mask).t,.41);assert.equal(sample(p,1.13).key,key);assert.equal(sample(p,1.8).key,'idle');
 assert.equal(sample(p,2,100,0,mask).key,key);
}
{
 const p=new Player();sample(p,0);sample(p,.1,100,1);const s=sample(p,.15,120,1);
 assert.equal(s.key,'stretch');assert.ok(s.drag);assert.ok(!sample(p,.2,125,0).drag);
}
for(const sign of [1,-1]){
 const p=new Player();let s=sample(p,12345.15,100,0,0,sign);assert.equal(s.key,'roll');assert.equal(s.sign,sign);
 s=sample(p,12345.81);assert.equal(s.key,'idle')
}
{
 const p=new Player();let r=sample(p,1,100,0,0,0,true);assert.ok(r.sound);assert.equal(r.key,'meow');
 assert.ok(!sample(p,1.01,100,0,0,0,true).sound);
}
for(const [dist,k] of [[20,'purr'],[150,'dizzy']]){
 const p=new Player();sample(p,0);let s;for(let i=1;i<=5;i++)s=sample(p,.065*i,100+(i%2)*dist);
 assert.equal(s.key,k);
}
{
 const p=new Player();
 for(const [t,k] of [[0,'idle'],[5,'sit'],[23,'lie'],[25.1,'sleep'],[120,'sleep']])assert.equal(sample(p,t).key,k);
 assert.equal(sample(p,120.1,101).key,'wake');
 assert.equal(sample(p,122,105).key,'walk');
 assert.equal(sample(p,122.02,212).key,'run');
}
let tests=0,maxX=0,maxY=0;
for(const k of clips)for(let f=0;f<k.n;f++)for(let z=0;z<8;z++){
 let d=draw(k.key,f/k.n,z*Math.PI/4,z%8,true);
 assert.ok(d.every(Number.isFinite));
 for(let i=0;i<d.length;){
    let w=d[i+2],end=i+4+d[i+3];i+=4;
    while(i<end){
     const op=d[i++];assert.ok(op>=0&&op<=4);if(op===3)continue;
     for(let n=0;n<(op===2?3:1);n++){
       let x=Math.abs(d[i++])+w/2,y=Math.abs(d[i++])+w/2;
       if(op===4){x+=d[i++];y+=d[i++]}
       maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);
     }
    }
    assert.equal(i,end);
 }
 tests++;
}
assert.ok(maxX<68&&maxY<68);
assert.equal(tests,586*8);
for(let i=0;i<1200;i++){
 const n=nativeFrame(10001+i/60,i%100,200,Math.floor(i/12)%5,0,0,i%197===0,8,68,i%4,500,300,100,200,-1,false);
 assert.ok(n.every(Number.isFinite))
}
console.log('PASS desktop, paws, drag, roll, volume, shake, sprint, sleep, wake · '+tests+' poses · 1200 live frames');
{
  const p=new Player();sample(p,0)
  let k=sample(p,8.1).key;
  assert.ok(['scratch','knead','groom','yawn'].includes(k))
  assert.ok(['run','walk'].includes(sample(p,8.12,105).key))
  Mochi.configure({antics:false});const q=new Player();sample(q,0)
  assert.equal(sample(q,8.1).key,'sit')
  resetPlayer()
  const args=[99,105,100,0,0,0,false,8,68,1,500,300,100,200,-1,false,[1,3,2,1,100,120,1]];
  nativeFrame(...args);args[0]+=9
  assert.equal(nativeFrame(...args)[3],2)
  const state=restState();resetPlayer();restoreRest(state)
  args[0]+=23;args[1]+=1;assert.equal(nativeFrame(...args)[4],7)
  for(let i=0;i<Mochi.coats.length;i++)for(let pattern=0;pattern<6;pattern++)for(let acc=0;acc<5;acc++){
    Mochi.configure({pattern,accessory:acc,iris:pattern,band:pattern})
    const a=draw('idle',.4,-.7,i);assert.ok(a.every(Number.isFinite))
  }
  console.log('PASS trick selection and interruption, sleep snapshot, 420 style combinations')
}
Mochi.configure({pattern:0,iris:0,band:0,accessory:0})
assert.deepEqual(Mochi.coats.slice(8).map(c=>c[0]),['柴犬','柯基','垂耳兔','仓鼠','小狐狸','小熊猫'])
for(let coat=8;coat<14;coat++){
  for(const clip of clips)for(let j=0;j<clip.n;j++){
    const d=draw(clip.key,j/clip.n,j*Math.PI/7,coat)
    assert.ok(d.length<8186 && d.every(Number.isFinite))
  }
  for(let j=0;j<60;j++){
    const legs=Mochi.pose('run',j/60,0,1,coat).legs
    assert.ok(legs.every(l=>l.end[1]>=5.5))
    if(coat===10)assert.equal(legs[0].end[1],legs[1].end[1])
  }
}
console.log('PASS 3516 new pet frames, stride height and rabbit hop')

// The panda's thick strokes overlap. Their order must follow the skeleton,
// including when a side-on view reverses the joints' relative depths.
Mochi.configure({pattern:0,iris:0,band:0,accessory:0})
for(const key of ['walk','run','purr','roll'])for(let j=0;j<120;j++){
 const t=j/120, yaw=Math.PI/2+.5*Math.sin(t*2*Math.PI)
 const d=draw(key,t,yaw,13,false,1,null,{turn:.82*Math.sin(4*t*Math.PI),stop:0,earKick:0})
 const bands=[]
 for(let i=0;i<d.length;i+=4+d[i+3]){
   if(d[i+2]>=14 && d[i+3]===6 && (d[i]===0xffb560||d[i]===0x972f20)){
     bands.push([d[i],d[i+5],d[i+6],d[i+8],d[i+9]])
   }
 }
 assert.ok(bands.length>=12)
 for(let i=0;i<12;i++){
    assert.equal(bands[i][0],i%4>=2?0xffb560:0x972f20)
    if(i)assert.deepEqual(bands[i-1].slice(3),bands[i].slice(1,3))
 }
}
console.log('PASS 480 red panda tail frames across walk, run, turn and roll')

// P2-01 regression: screen-edge bounding box keeps solid strokes inside screen bounds for long-tailed pets.
for(const coat of [13,12,0]){
 resetPlayer()
 for(let i=0;i<120;i++){
  const x=1439,y=450+300*Math.cos(i/30*4.5)
  const a=nativeFrame(10+i/30,x,y,0,0,0,false,25,142,coat,x,y,1440-x,900-y,-1,false,[0,0,0,0,100,50,1])
  for(let k=6;k<a.length;k+=4+a[k+3]){
   if(a[k+1]<=.5||a[k+3]!==6||a[k+2]<4||a[k]===0xfffdf7)continue
   for(const j of [k+5,k+8]){
    const px=x+a[0]+a[j]*142/96
    assert.ok(px+a[k+2]/2*142/96<=1441,'P2-01 right-edge clip coat='+coat)
   }
  }
 }
}
// P2-04 regression: simultaneous volume + click/wheel preserves paw/roll and emits sound once; chord 1->3->1 returns to left immediately.
{
 const p=new Player(); sample(p,0)
 const r1=sample(p,.05,100,0,1,0,true)
 assert.equal(r1.key,'left'); assert.ok(r1.sound)
 const p2=new Player(); sample(p2,0)
 const r2=sample(p2,.05,100,0,0,1,true)
 assert.equal(r2.key,'roll'); assert.ok(r2.sound)
 const p3=new Player();
 assert.equal(sample(p3,1,100,1,1).key,'left')
 assert.equal(sample(p3,1.1,100,3,2).key,'both')
 assert.equal(sample(p3,1.2,100,1,0).key,'left')
 // R2-P2-03 regression: 3->2 release during drag ends drag immediately and switches to right paw (no sticky yarn ball)
 const p4=new Player(); sample(p4,0)
 assert.equal(sample(p4,1,100,3,3).key,'both')
 const d1=sample(p4,1.05,120,3,0)
 assert.equal(d1.key,'stretch'); assert.ok(d1.drag)
 const d2=sample(p4,1.08,125,2,0)
 assert.equal(d2.key,'right'); assert.ok(!d2.drag)
 // R2-P2-01 regression: left, top, bottom edge clamping keeps solid strokes inside bounds
 resetPlayer()
 for(const [x,y] of [[1,450],[720,1],[720,899]]){
  const a=nativeFrame(50+x*0.001+y*0.001,x,y,0,0,0,false,25,142,13,x,y,1440-x,900-y,-1,false,[0,0,0,0,100,160,1])
  assert.ok(a.every(Number.isFinite))
  assert.ok(x+a[0]>=60 && x+a[0]<=1380 && y+a[1]>=60 && y+a[1]<=840)
 }
}
console.log('PASS P2-01/R2-P2-01 4-edge clamping, P2-04 same-frame input, and R2-P2-03 drag chord release')

// Compare the projected joints that actually reach the renderer, including
// the last partial blend. The first 6 chains are tail, spine and four legs.
function joints(s,coat){
 const data=draw(s.key,s.t,s.yaw,coat,true,s.sign,s.transition,s.motion)
 const pts=[]
 for(let i=0;i<data.length && pts.length<32;i+=4+data[i+3]){
   if(data[i]!==0x52e1ec || data[i+2]!==1.08)continue
   for(let j=i+4;j<i+4+data[i+3];j+=3)pts.push([data[j+1],data[j+2]])
 }
 assert.equal(pts.length,32)
 return pts
}
{
 let worst=0,worstSwitch=0,changes=0
 const scenes=[
   // Fast movement, press, drag, wheel and a click halfway through the roll.
   t=>[Math.max(t-.65,0)*500,-950*t,t>.4&&t<.65?1:t>1.04&&t<1.25?2:0,t>.80&&t<.83?1:0],
   t=>[0,0,t>.1&&t<.25?1:t>=.25&&t<.49?3:t>=.49&&t<.6?2:0,0],
   // Interrupt a transition before it has finished, including same-paw retriggers.
   t=>[120*t,0,t>.20&&t<.25?1:t>=.25&&t<.30?3:t>=.30&&t<.35?2:t>.38&&t<.5?2:0,0],
   t=>[Math.min(1,t)*500,0,t>.1&&t<.85?1:0,0]
 ]
 for(const coat of [0,8,9,10,11,12,13])for(const scene of scenes){
    const p=new Player()
    let prev,key
    for(let i=0;i<96;i++){
      const [x,y,mask,wheel]=scene(i/60)
      const s=p.update(i/60,x,y,mask,0,wheel,false,25,-1,coat),cur=joints(s,coat)
      if(prev){
        const step=Math.max(...cur.map(([a,b],j)=>Math.hypot(a-prev[j][0],b-prev[j][1])))
        worst=Math.max(worst,step)
        if(key!==s.key){changes++;worstSwitch=Math.max(worstSwitch,step)}
      }
      if(scene===scenes[3] && i===51){assert.ok(!s.drag);assert.notEqual(s.key,'stretch')}
      prev=cur;key=s.key
    }
 }
 assert.ok(changes>=70)
 assert.ok(worstSwitch<10,'jump on change: '+worstSwitch)
 assert.ok(worst<22,'jump within a clip: '+worst)
 console.log('PASS interrupted motion, '+changes+' switches, peak switch displacement '+worstSwitch.toFixed(2))
}
{
 // Sudden reversals should not turn a full half-circle in a single sample.
 for(const fps of [30,60,120]){
   const p=new Player();let s=sample(p,0)
   for(let i=1;i<fps*2;i++){
      const next=sample(p,i/fps,100+Math.min(i,2*fps-i)*940/fps)
      assert.ok(Math.abs(next.yaw-s.yaw)<=12/fps+1e-6)
      s=next
   }
   assert.ok(Math.sin(s.yaw)<-.99)
 }
 // Hunting across the back view during a fall must not flip the rig.
 for(const yaw of [-3,-1.2,0,1.4,3]){
   let old=Mochi.pose('dizzy',0,yaw)
   for(let i=1;i<=360;i++){
     const cur=Mochi.pose('dizzy',i/360,yaw)
     for(const k of ['yaw','gaze'])assert.ok(Math.abs(cur[k]-old[k])<.22)
     old=cur
   }
 }
 console.log('PASS rate-independent turn limit and continuous fall')
}

{
 const p=new Player()
 const volume=(time,coat)=>p.update(time,0,0,0,0,0,true,25,-1,coat).sound
 assert.ok(volume(1,8))
 assert.ok(!volume(1.1,8))
 assert.ok(volume(1.15,9))
 assert.ok(!volume(1.2,9))
 assert.ok(volume(1.21,0))
 assert.ok(!volume(1.22,6))
 assert.ok(volume(1.51,6))
 console.log('PASS volume cooldown follows the pet and survives cat colour changes')
}
