// Mochi • geometry and motion shared by JavaScriptCore / Canvas 2D.
// Coordinates are lateral, height above floor, distance along spine.
(function(root){
'use strict';
const clips=[
 ['idle','待机','Idle',32,4],['walk','散步','Walk',16,.72],['run','奔跑','Run',12,.44],['sit','坐下','Sit',32,4],
 ['load','加载','Loading',32,3.2],['lie','趴下','Lie down',32,2.1],['sleep','睡觉','Sleep',32,3.6],['wake','醒来','Wake up',42,2.8],
 ['left','左爪','Left paw',16,.42],['right','右爪','Right paw',16,.42],['both','双爪','Both paws',20,.52],
 ['dizzy','转晕摔倒','Spin and fall',48,3.6],['purr','轻晃转身','Happy turn',40,2.6],
 ['stretch','伸懒腰','Stretch',24,2.8],['meow','叫声','Call',28,1.1],['roll','打滚','Roll',24,.64],
 ['groom','舔毛','Groom',36,2.6],['scratch','挠耳朵','Scratch',32,2.2],
 ['yawn','打哈欠','Yawn',32,2.65],['knead','踩奶','Knead',40,3.2]
].map(([key,name,en,n,d],id)=>({key,name,en,n,d,id}));
const byKey=Object.fromEntries(clips.map(c=>[c.key,c]));
const coats=[
 // fur, shaded fur, deep shadow, ear, iris, muzzle, stripes, collar
 ['黑芝麻',0x21212a,0x171720,0x101018,0xf28f80,0xffc448,0xffedde,0x393942,0xef5442],
 ['焦糖橘',0xf89838,0xe57627,0xb85222,0xffc1a1,0x513322,0xfff1ce,0xc55922,0x348980],
 ['奶油白',0xfff6e4,0xf1dfc9,0xd9bfa8,0xffacaa,0x71492e,0xe7908b,0xeacbae,0xe6534b],
 ['蓝莓灰',0x8290ad,0x64708c,0x41485f,0xf1a4aa,0xb5f8d2,0xffecdc,0x4f5d7a,0xee605b],
 ['海盐布偶',0xffeedd,0xead5c8,0x8b7067,0xec9d98,0x79d0ff,0xfff9ed,0x77554d,0x699ab3],
 ['焦糖三花',0xfff6e7,0xefdecb,0x734037,0xf79a89,0x76ac7f,0xfff9ec,0x353039,0xca4c44],
 ['奶牛牛',0xfffdf3,0xebe2db,0x34303c,0xeb9c9b,0xffbc38,0xfffaf5,0x272633,0x549aa5],
 ['银虎斑美短',0xbcc1c6,0x999da3,0x555564,0xf78e8f,0xa8d77c,0xfff7e6,0x515259,0x375f85],
 ['柴犬',0xe68c3b,0xc86528,0x422821,0xfc9b85,0x503025,0xfff2d9,0x903f1f,0x247f77],
 ['柯基',0xf2ae50,0xd87a31,0x392621,0xffaba3,0x593122,0xfffaef,0xa9572a,0xe75147],
 ['垂耳兔',0xfff2e6,0xe7c5b2,0x744a49,0xf993a4,0x914a55,0xffffff,0xd09e86,0xe45e94],
 ['仓鼠',0xe7af72,0xc18452,0x66372c,0xfb9990,0x4b2b27,0xfff1d8,0xb16d40,0x61a986],
 ['小狐狸',0xf36a27,0xc44120,0x44282a,0xffac83,0x783a21,0xfff5dd,0x982a1a,0x388279],
 ['小熊猫',0xc94b28,0x972f20,0x36212a,0xf69a86,0x513224,0xfff1d6,0x84321f,0x34978e]
];
let style={iris:0,pattern:0,band:0,accessory:0,sensitivity:100,distance:100,antics:true};
function configure(p){
 if(!p)return;
 if(Array.isArray(p)){
    [style.iris,style.pattern,style.band,style.accessory,style.sensitivity,style.distance,style.antics]=p;
 }else for(let key of Object.keys(style))if(p[key]!==undefined)style[key]=p[key];
}
const irises=[0,0xffbf38,0x98e6b5,0x80c8ff,0xba9cff,0x964e34];
const bands=[0,0xea5545,0x44a48e,0x4487d7,0xad7ac9,0xf3ae38];
const isPaw=k=>k==='left'||k==='right'||k==='both';
const isTrick=k=>['groom','scratch','yawn','knead'].includes(k);
const pi=Math.PI,tau=pi*2,{cos,sin,abs,max,min,sqrt,atan2,hypot}=Math;
const clamp=(v,a=0,b=1)=>min(b,max(a,v)),mix=(a,b,t)=>a+(b-a)*t,sm=(a,b,t)=>{t=clamp((t-a)/(b-a));return t*t*(3-2*t)},
pulse=(a,b,c,d,t)=>sm(a,b,t)*(1-sm(c,d,t)),delta=(a,b)=>atan2(sin(b-a),cos(b-a));
const vadd=(a,b)=>a.map((x,i)=>x+b[i]),lerp=(a,b,t)=>a.map((x,i)=>mix(x,b[i],t));
const ink=0x26212b,gold=0xffb72b,cream=0xfffdf7,rose=0xff7569;
function faceVisible(a){return cos(a) > -.25}
// Cycles/s, stride, clearance, shoulder/hip phase offset (radians),
// outer paw sweep, pendulum response, lean and rebound. All eight cats share a rig.
const builds=[
 {hz:1.72,reach:1,    lift:11,lag:.64,spread:2.6,response:1,   lean:.30,rebound:.39},
 {hz:1.82,reach:1.04, lift:11,lag:.45,spread:2.9,response:1.07,lean:.28,rebound:.41}, // Shiba
 {hz:1.92,reach:.86,  lift:12,lag:.82,spread:3.7,response:.96, lean:.26,rebound:.35}, // corgi
 {hz:1.60,reach:1.12, lift:13,lag:1.2,spread:2.4,response:1.1, lean:.32,rebound:.50}, // lop
 {hz:2.25,reach:.76,  lift:14,lag:.33,spread:3.3,response:1.18,lean:.24,rebound:.46}, // hamster
 {hz:1.77,reach:1.06, lift:11,lag:.94,spread:2.2,response:1.04,lean:.35,rebound:.43}, // fox
 {hz:1.48,reach:.98,  lift:12,lag:1.1,spread:3.5,response:.81, lean:.33,rebound:.31}  // red panda
];
const buildFor=coat=>builds[coat<8?0:coat-7]||builds[0];
// Local strokes in shoulder/hip space. Positive sweep reaches forward,
// rise folds the joint, fan separates the toes across the line of sight.
// Only use periodic functions of the stride so that wraps are seamless.
function heldStroke(coat,front,phase,wave,side,effort){
 const build=buildFor(coat);
 const k=phase+(front?.5:-.5)*build.lag+.13*sin(wave+side);
 const cycle=k+.13*sin(2*k),s=sin(cycle),c=cos(cycle);
 let sweep=(front?8:10)*s,rise=4.5*(1+c),fan=build.spread*sin(cycle+.7);
 switch(coat){
   case 8: // Shiba: reach, scoop down, pull back under the chest.
     if(front){
       sweep=10.6*s+1.7*sin(2*k-.4);
       rise=5.1*(1+c)+1.3*sin(2*k);
       fan+=2.3*(1-c*c);
     }else sweep-=2.4*max(0,-s);
     break;
   case 9: // Corgi: wide, short outward circles and tucked heels.
     fan=4.8*cos(k-.4)+(front?1.7:0);
     sweep=(front?7.6:8.6)*s+1.6*cos(2*k);
     rise=5.1*(1+c)+(front?0:1.5*max(0,s));
     break;
   case 10: // Lop: keep wrists under the chin, snap long hocks back.
     if(front){
       sweep=5.4*s-1.6;rise=2+3.8*(1+c);fan=1.6*cos(k-.6);
     }else{
       const push=k+.34*sin(2*k);
       sweep=12*sin(push)-3.4*max(0,-sin(push))**2;
       rise=5*(1+cos(push));fan+=1.8*max(0,-sin(push));
     }
     break;
   case 11: // Hamster: flutter forepaws in two little strokes per pedal.
     if(front){
       const flutter=2*k+side*pi/2+.23*sin(wave);
       sweep=5.7*sin(flutter)+1.7*s;
       rise=4.7*(1+cos(flutter))+1.1*(1+c);
       fan=2.7*sin(flutter+.5)+1.3;
     }else {rise=5*(1+c);sweep=7*s}
     break;
   case 12: // Fox: point a toe and open a long diagonal scissor.
     sweep=(front?11:12)*s+(front?1.8:-1.8);
     rise+=1.7*max(0,-s);
     fan+=2.2*s;
     break;
   case 13: // Red panda: open both arms, then gather one at a time.
     if(front){
       fan=2.1+4.3*cos(2*k-.3)+2*s;
       sweep=7.2*s-2.3*c;
       rise=5.4*(1+c);
     }else {sweep=9*sin(k-.35);fan+=1.6*cos(k)}
     break;
   default: // Cat: extend the wrist, hook it back, then bicycle the hind feet.
     if(front){
       const hook=max(0,s)**2;
       sweep+=4.1*hook;rise+=2.2*hook;fan+=1.5*hook;
     }else sweep+=1.7*sin(2*k-.35);
 }
 const scale=build.reach*(1+.19*effort+.08*sin(wave));
 return {sweep:sweep*scale,rise:rise*scale,fan:fan*(1+.18*effort)};
}
function pose(key,t,yaw,sign=1,coat=0,carry=null){
 const corgi=coat===9,bunny=coat===10,ham=coat===11;
 const build=buildFor(coat),reachScale=build.reach;
 const held=key==='stretch'&&carry;
 const wave=held?carry.wave:0, sway=held?carry.sway:0;
 const effort=held?carry.effort:0, recoil=held?carry.recoil||0:0;
 const low=corgi?5.8:ham?7.8:bunny?4:0;
 const a=t*tau, beat=sin(a), run=key==='run', gait=run||key==='walk';
 const fall=key==='dizzy', roll=key==='roll', purr=key==='purr', waking=key==='wake';
 let lie=key==='lie'?sm(.05,.72,t):key==='sleep'?1:waking?1-sm(.2,.58,t):0;
 let sit=(key==='load'||key==='sit')?1:key==='lie'?1-lie:waking?pulse(.31,.54,.66,.91,t):0;
 let trick=isTrick(key)?pulse(.01,.2,.81,.99,t):0;
 let groom=key==='groom'?trick:0,scratch=key==='scratch'?trick:0,yawn=key==='yawn'?pulse(.09,.44,.63,.94,t):0,knead=key==='knead'?trick:0;
 sit=max(sit,groom,scratch,yawn);
 let stretch=key==='stretch'&&!held?pulse(0,.34,.68,1,t):0;
 let pa=isPaw(key)?pulse(0,.28,.51,1,t):0;
 let yell=key==='meow'?pulse(.025,.23,.57,.95,t):0;
 let tum=fall?pulse(.27,.4,.79,.98,t):0, curl=roll?pulse(0,.26,.74,1,t):key==='sleep'?.42+.10*sin(a-.4):0;
 let joy=purr?pulse(.02,.15,.79,.99,t):0;
 let spin=fall?sm(.04,.4,t):purr?sm(.24,.78,t):0;
 // One extended flight and a shorter gathered flight per stride.
 const flight=u=>sin(pi*clamp(u))**2;
 let bounce=run?(bunny?11:ham?3:corgi?4:6)*flight((t-.78+(t<.2?1:0))/.25)+2*flight((t-.33)/.13):gait?1.2*(1-cos(2*a)):fall?11*pulse(.18,.26,.27,.38,t):roll?9*sin(pi*t)**2:0;
 const relaxed=key==='idle'?1:sit;
 // A short inhale, longer release and a small delay from ribs to chin.
 const sleeping=key==='sleep',resting=key==='idle'||key==='sit'||sleeping;
 const inhale=beat+.19*sin(2*a-.28);
 let breath=sleeping?.85*inhale:relaxed?inhale*(ham?.86:1.05):
            beat*(gait?.43:held?.28:.74);
 let headTilt=(.072*sin(a-.32)+.024*sin(2*a))*relaxed;
 let flip=roll?sign*tau*(t-.68*sin(a)/tau):fall?-1.57*tum+.13*sin(a*5)*tum:0;
 // Blend in the resting direction before turning. Applying the shortest
 // arc to an already spinning body can reverse it mid-fall at +/- pi.
 const turnAngle=spin*tau*sign;
 if(trick)yaw+=delta(yaw,-.3)*trick*.9;
 // A stroke often finishes with a sideways or rear-facing heading. Meet
 // the hand before the turn, then give the heading back as joy fades.
 if(purr)yaw+=delta(yaw,0)*.84*joy;
 let neckTurn=(gait?.06*beat:.22*beat*relaxed)+joy*.19*sin(a*5);
 // The head follows the same arc as the spine, including rear views.
 if(pa)yaw+=delta(yaw,0)*pulse(0,.41,.50,1,t)*.95;
 if(tum)yaw+=delta(yaw,-1.05)*tum;
 yaw+=turnAngle;
 const gaze=yaw+neckTurn+1.05*tum+(held?.24*sway-.24*sin(yaw)+.06*sin(wave):0);
 headTilt+=sin(8*a)*joy*.13 + sin(5*a)*tum*.16 + (key==='right'?1:-1)*pa*.1 + lie*-.13;
 headTilt+=groom*(-.27+.12*sin(3*a))+scratch*(.26+.09*sin(7*a))+knead*.1*sin(3*a)-yawn*.12;
 let hip=[0,27+breath-sit*13-lie*14+stretch*6-5*curl, -16+sit*4+lie*4+curl*7];
 let chest=[0,29+breath-sit-lie*16-stretch*16+pa*5+yell*3,14-sit*12-lie*4+stretch*2-curl*5];
 const standing=(1-lie)*(1-sit)*(1-tum)*(1-curl);
 const reach=(corgi?3:ham?-5:bunny?-2:0)*standing;
 hip[2]-=reach;chest[2]+=reach;
 hip[1]-=low*standing;chest[1]-=low*standing;
 if(held){
   // The shoulders lead, the hips hang below them. Screen-space rotation
   // lets the feet trail a horizontal pull even when facing the camera.
   // Positive heave is an upward pull. The hindquarters trail the grip.
   bounce=build.lift+1.1*sin(a+.3)-2.8*carry.heave;
   flip=build.lean*sway+.041*sin(wave)+.021*sin(a-.5);
   headTilt-=flip*.62+.042*recoil;
   hip[1]-=1.3+1.2*sin(a)-low*.36+1.6*carry.heave;
   hip[0]-=1.8*sway+.9*recoil;
   chest[0]+=sin(a-.4)*(coat===8?2.1:ham?.6:1.2);
   chest[1]+=1.2+.8*cos(a);
   hip[2]+=3;chest[2]-=2;
 }else if(gait){
   hip[0]-=1.2*beat;chest[0]+=1.05*beat;
   chest[1]+=.8*sin(2*a-.5);
   // A walk has no flight phase. Raise the torso, keeping the stance
   // paws on the floor; running still lifts the whole skeleton.
   if(!run){hip[1]+=bounce;chest[1]+=bounce;bounce=0}
 }else{
   chest[1]+=.59*breath*relaxed+(sleeping?.67*sin(a+.34):0);
   chest[0]+=1.3*joy*sin(3*a);
   chest[1]+=joy*1.35*sin(3*a-.7);
 }
 if(run){
   const pitch=sin(a+.45);
   hip[1]+=pitch*3;chest[1]-=pitch*3;
   hip[2]-=cos(a*2)*1.7;chest[2]+=cos(a*2)*1.7;
 }
 let head=[sin(a*6)*joy*1.35,49+breath*1.4+sit*2-lie*30-stretch*25+pa*6+yell*8-15*curl,22-sit*15+lie-stretch*1.5+curl*1.5];
 head[1]-=low*standing;head[2]+=reach;
 if(held){head[1]+=.85*cos(a-.4);head[2]-=3;head[0]-=1.4*sway}
 head[1]+=relaxed*.64*sin(a-.68)+1.6*pa*sin(2*a)+joy*2*sin(3*a-1.1);
 if(sleeping){head[1]+=.5*sin(a-.84);headTilt+=.024*sin(a-.55)}
 if(run){
   head[1]-=5+sin(a+.1)*2.6;head[2]+=5+cos(a*2-.4)*1.6;
   headTilt+=sin(a)*.054;
   // Shift into the supporting side and compress on each footfall.
   const load=flight((t-.02)/.24)+flight((t-.46)/.24);
   chest[1]-=1.55*load;hip[1]-=1.2*load;
   head[0]+=(bunny?.2:1.2)*sin(a-.48);head[1]-=.9*load;
 }else if(gait){head[1]+=1.4*cos(a*2)-1;head[2]+=2;}
 if(waking) head[1]+=pulse(.05,.22,.26,.55,t)*6;
 head[1]+=yawn*6-groom*(5+2*sin(3*a))-scratch*4-knead*(9+1.6*cos(6*a));
 head[0]+=-groom*3+scratch*4+knead*1.7*sin(3*a);
 chest[1]-=knead*5;chest[0]+=knead*2.7*sin(3*a);
 let blink= (key==='sleep'||key==='lie')?sm(.55,.89,t)*(key==='lie'?1:0)+(key==='sleep'?1:0):waking?1-sm(.06,.29,t):held?carry.blink:gait?0:pulse(.718,.746,.764,.793,t);
 if(purr){
   // Keep the pupils visible between two contented squeezes.
   blink=max(joy*(.34+.08*sin(3*a)),pulse(.15,.20,.23,.285,t),pulse(.77,.83,.86,.93,t));
 }else blink=max(blink,trick,yell,stretch,roll?curl:0);
 let legs=[];
 for(const front of [false,true]) for(const side of [-1,1]){
   let root=vadd(front?chest:hip,[side*7,0,0]);
   const phase=a+(side<0?pi:0)+(front?0:pi);
   let swing=gait?sin(phase)*8*reachScale:0;
   // Round the toe-off and touchdown while keeping a planted stance.
   let lift=gait?max(0,cos(phase))**2*6*reachScale:0;
   if(run){
     // Loaded paw sweeps backwards on the ground. Fold on recovery and
     // extend before landing. Stagger left/right landings except in a hop.
     const u=(t+1-(front?0:.44)-side*(bunny?0:.042))%1;
     const v=clamp((u-.295)/.705), stride=ham?6:corgi?9:bunny?10:12;
     // Keep the foot moving back through touchdown and toe-off.
     swing=stride*(u<.295?1-2*u/.295:-cos(pi*v)-(.705/(pi*.295))*sin(tau*v));
     lift=(ham?5:corgi?7:10)*sin(pi*v)**2;
   }
   let end=[side*(8.3+sit*(front?-1:2)),5.5+lift,(front?16+reach:-14-reach)+swing];
   if(front)end[2]+=-sit*11+lie*9+stretch*22;
   else end[2]+=sit*8-lie-stretch*6;
   const active=front&&(key==='both'||(side<0?key==='left':key==='right'));
   if(active)end=lerp(end,[side*34,48+(key==='both'?4:1),33],pa);
   else if(front)end=lerp(end,[side*13,6,20],pa);
   if(active)end[1]+=pa*2.5*sin(2*a-.45);
   if(held){
     const stroke=heldStroke(coat,front,phase,wave,side,effort);
     const far=sm(0,.64,side*sin(yaw));
     lift=stroke.rise;
     end[0]=side*(11.5+stroke.fan)-sway*3-recoil*(front?1.2:2.2);
     // Keep the far hock visible under the belly instead of crossing the
     // near leg. Ease the correction away as the pet turns straight on.
     const tuck=front?0:far*(bunny?.28:.12);
     end[1]=lift*(1-tuck)+(front?1.7:-1-far*(16+2*effort))-1.5*carry.heave;
     end[2]=root[2]+(front?6+low*.35:-8-low*.65-far*(1.6+4*effort))+stroke.sweep*(1-tuck);
   }
   if(tum)end=lerp(end,[side*16,front?23:18,front?29:-18],tum);
   end=lerp(end,[side*11,16,front?14:-6],curl);
   if(joy)end[1]+=max(0,sin(5*a+pi*(side+1)/2))*joy*4;
   let cleaning=front&&side===-1?groom:!front&&side===1?scratch:0;
   if(cleaning)end=lerp(end,front?[-9,34+3*sin(3*a),26]:[24,52+5*sin(a*7),8],cleaning);
   if(knead&&front){
       end[1]+=knead*max(0,sin(3*a)*side)*9;
       end[2]+=knead*(7+side*2.5*cos(3*a));end[0]*=1+.25*knead;
   }
   let mid=lerp(root,end,.52);
   mid[2]+=(front?-1:1)*(3+lift*.28+(front?1:5)*sit)*(1-(active?pa:0));
   mid[1]+=lie*2+stretch*1.6;
   mid[0]+=side*(1.5+lie*2);
   if(held){
     mid[0]+=side*1.1;mid[1]+=lift*.19;
     mid[2]+=(front?-1:1)*lift*(bunny&&!front?.42:.17);
   }
   if(cleaning)mid=lerp(mid,front?[-17,21,20]:[22,22,-2],cleaning);
   legs.push({root,mid,end,front,side,pad:active?pa:0,cleaning});
 }
 // An articulated chain. Each segment follows the bend with a phase delay.
 const tail=[vadd(hip,[0,3,-7])];
 let floor=max(sit,lie,tum);
 for(let i=1;i<=12;i++){
    let u=i/12;
    const wag=held?wave:a;
    let bend=.34+1.22*sm(0,.68,u)+.46*sin(wag-u*4)*u;
    if(gait)bend-=.47+.19*sin(a-u*3);
    bend=mix(bend,-.91+.99*sm(.1,.73,u),floor);
    bend=mix(bend,1.3+3.6*u,curl);
    let side=.15+.51*sin(wag-u*2)*u+floor*(1.35-u*.17);
    let prev=tail[i-1],len=3.98;
    if(coat===8){len=2.65;bend=.22+u*5.15;side=.48+.28*sin(wag-u);}
    if(corgi||bunny||ham){len=ham?.61:1.25;bend=.32+.28*sin(wag);side=.42*sin(wag*2-u);}
    if(coat>=12){
      len=coat===13?2.64:2.98;side+=.23*sin(wag-2*u);
      bend=mix(bend,.15+.75*sin(u*2.5)+.3*sin(wag-u*3),1-floor);
      if(coat===13)bend-=.46*(1-floor);
    }
    if(purr){
       const short=corgi||bunny||ham,brush=coat>=12;
       const wagPhase=(short?6:brush?3:4)*a-(brush?3:1.5)*u;
       const weight=short?.7+.3*u:u;
       side+=weight*joy*(short?.58:coat===8?.64:.43)*sin(wagPhase);
       bend+=weight*joy*(coat===13?.31:.19)*cos(wagPhase-.65);
    }
    side+=u*(.21*pa-.52*sway);
    if(sleeping){side+=.12*u*u*sin(a-u*2);bend+=.10*u*pulse(.58,.65,.67,.78,t)}
    if(held){
       // Short tails flick from the base. A brush trails the turn and
       // travels in a wider, slower arc than the Shiba's curled tail.
       const short=corgi||ham||bunny,brush=coat>=12;
       const beat=short?a-.9*u:coat===8?a-1.4*u:wave-(brush?3.8:2.6)*u;
       const weight=short?1:.22+.78*u;
       side+=weight*((short?.45:coat===8?.58:.31)*sin(beat)*(1+.45*effort)-recoil*.27);
       bend+=weight*(.21*cos(beat-.6)-carry.heave*(brush?.42:.24))-.42*u;
    }
    let next=vadd(prev,[len*cos(bend)*sin(side),len*sin(bend),-len*cos(bend)*cos(side)]);
    next[1]=max(4,next[1]); tail.push(next);
 }
 const twitch=held?2*sin(wave-.6):gait?0:sleeping?1.4*pulse(.6,.65,.67,.76,t):3*pulse(.02,.06,.06,.12,t);
 const glance=held?.65*sway:relaxed*.57*sin(2*a-.28)+pa*.55*sin(a);
 // Blend actual ear displacements, not wrapped phases. A stride may
 // cross zero in the middle of a walk/run or held/released transition.
 const ears=[-1,1].map(s=>{
   const flick=s===1?twitch:0;
   if(held){
     const lag=a-.55+s*.38,flutter=1+.42*effort;
     if(bunny)return flutter*3.5*sin(lag)+1.4*sin(2*lag)+3*carry.heave+s*recoil;
     if(ham||coat===13)return flutter*(ham?1.45:1.8)*sin((ham?2:1)*lag+s)+flick*.48+s*sway;
     const flap=corgi?2.7:coat===8?1.8:coat===12?2.2:1.75;
     return flutter*flap*sin(lag)+flick*.7+1.6*carry.heave+s*1.5*recoil;
   }
   if(purr){
     const lag=(ham?6:bunny||coat===13?3:4)*a+s*.62-.7;
     const amplitude=bunny?4.2:corgi?3.2:ham?1.6:coat===13?1.9:2.5;
     return sin(2*a+s)*.85+joy*(amplitude*sin(lag)+1.6*blink)+flick;
   }
   if(bunny)return sin(a*2-.65+s*.28)*(run?4:sleeping?.55:1.25)+flick*.5;
   if(ham||coat===13)return sin(2*a+s)*(sleeping?.25:.9)+flick*.5;
   return sin(a*3+s)*(sleeping?.26:resting?.85:1.4)+sin(a*5+s)*joy*3+flick;
 });
 const earDrift=(held?.65*sin(wave-.8)-sway-.52*recoil:joy*.76*sin(3*a-1))*(bunny?4.2:corgi?2.5:1.55);
 return {key,t,a,ears,earDrift,glance,head,headTilt,hip,chest,legs,tail,gaze,yaw,blink,flip,joy,pa,yell,tum,bounce,lie,stretch,curl,yawn,groom,knead,scratch};
}
// Resolve the body once in rig space. Interrupted blends capture this pose,
// including gaze, rotation and paw pads, rather than the target keyframe.
// A transition owns just one source pose, even under rapid repeated clicks.
function sampledPose(key,t,yaw,sign,coat,transition,carry){
 const m=pose(key,t,yaw,sign,coat,carry);
 if(!transition)return m;
 const q=transition.amount;
 const old=transition.gait?pose(transition.gait,t,yaw,sign,coat):transition.from;
 for(const k of ['head','chest','hip','ears'])m[k]=lerp(old[k],m[k],q);
 for(const k of ['headTilt','bounce','lie','blink','curl','joy','pa','yell','tum',
                  'stretch','yawn','groom','knead','scratch','glance','earDrift']){
   m[k]=mix(old[k],m[k],k==='bounce'&&transition.fall!=null?transition.fall:q);
 }
 if(isPaw(key)){
   // A paw clip already eases from its starting direction to the front.
   m.gaze+=(old.gaze-old.yaw)*(1-q);
 }else{
   m.yaw=mix(old.yaw,m.yaw,q);
   m.gaze=mix(old.gaze,m.gaze,q);
 }
 m.flip=mix(delta(0,old.flip),m.flip,q);
 m.a=mix(old.a,m.a,q);
 m.legs.forEach((leg,i)=>{
   const prior=old.legs[i];
   for(const k of ['root','mid','end'])leg[k]=lerp(prior[k],leg[k],q);
   leg.pad=mix(prior.pad,leg.pad,q);
   leg.cleaning=mix(prior.cleaning,leg.cleaning,q);
 });
 m.tail=m.tail.map((point,i)=>lerp(old.tail[i],point,q));
 return m;
}
// Commands: RGB, opacity, stroke width (0 = solid), path length, path.
// 0 move, 1 line, 2 cubic, 3 close, 4 ellipse. Coordinates use a 128-unit square.
function draw(key,t,yaw=-.78,coat=0,bones=false,sign=1,transition=null,motion=null){
 const dog=coat===8||coat===9, bunny=coat===10, ham=coat===11, fox=coat===12, panda=coat===13;
 const m=sampledPose(key,t,yaw,sign,coat,transition,motion?.carry);
 let hearts=0;
 if(motion){
    const {turn=0,stop=0,earKick=0,land=0,lookX=0,lookY=0,listen=0,follow=0,
           edgeX=0,edgeY=0,edgeKick=0,edgeKickY=0,edgePhase=0,air=0,hearts:motionHearts=0}=motion;
    m.bounce+=air;
    hearts=motionHearts;
    m.glance+=lookX;
    m.lookY=lookY;
    m.gaze+=.085*lookX+.07*turn;
    m.headTilt+=lookX*.044;
    m.head[1]-=lookY*1.25;
    m.ears[0]+=listen*1.55+.55*land;
    m.ears[1]-=listen*1.55-.55*land;
    // Compress above planted feet. Keep the tail base and all four leg
    // roots attached through the squash and the smaller rebound.
    if(land){
       m.head[1]-=6.4*land;m.chest[1]-=5.5*land;m.hip[1]-=4.6*land;
       m.blink=max(m.blink,clamp(land*.9));
       for(const l of m.legs){
          l.root[1]-=(l.front?5.5:4.6)*land;
          l.mid[1]-=3.3*land;l.mid[2]+=(l.front?-3:3)*land;
       }
       for(let i=0;i<m.tail.length;i++)m.tail[i][1]-=land*4.6*(1-i/12);
    }
    // Bank about the planted feet, with less roll than a suspended pet.
    const bank=motion.carry?0:turn*1.85;
    m.headTilt+=turn*.08+stop*.07;
    m.head[0]+=bank*1.25;m.chest[0]+=bank;m.hip[0]-=bank*.3;
    m.head[1]-=stop*3.4;m.chest[1]-=stop*2.1;m.hip[1]+=stop*.85;
    for(const l of m.legs){
       const dx=l.front?bank:-bank*.3,dy=l.front?-stop*2.1:stop*.85;
       l.root[0]+=dx;l.root[1]+=dy;l.mid[0]+=.52*dx;l.mid[1]+=.52*dy;
    }
    m.head[2]+=stop*2.6;m.earKick=earKick;
    // A window can be clamped by a display edge while the cursor keeps
    // moving. Lean into the pressure and spring back after release without
    // moving the actual hot spot.
    if(edgeX||edgeY||edgeKick||edgeKickY){
       const ex=edgeX-edgeKick*edgePhase,ey=edgeY-edgeKickY*edgePhase;
       m.headTilt+=ex*.13;
       m.head[0]+=ex*2.2;m.chest[0]+=ex*1.35;m.hip[0]-=ex*.42;
       m.head[1]+=ey*2.3;m.chest[1]+=ey*1.7;m.hip[1]+=ey*.9;
       for(const l of m.legs){
          l.root[0]+=ex*(l.front?1.1:-.55);l.mid[0]+=ex*(l.front?.58:-.28);
          l.root[1]+=ey*(l.front?1.1:.72);l.mid[1]+=ey*(l.front?.62:.4);
       }
    }
    // Propagate turn inertia along the chain while preserving bone length.
    let orig=m.tail[0];
    m.tail[0]=[orig[0]-bank*.3,orig[1]+stop*.85,orig[2]];
    for(let i=1;i<m.tail.length;i++){
        let p=m.tail[i],dx=p[0]-orig[0],dz=p[2]-orig[2],u=i/12;
        let q=turn*u*.84-follow*u*u*.23,old=m.tail[i-1],lift=(stop*.85+.48*land)*u;
        let xx=dx*cos(q)-dz*sin(q)+turn*u*1.25,zz=dz*cos(q)+dx*sin(q),yy=p[1]-orig[1]-lift;
        let len=hypot(dx,dz,p[1]-orig[1])/max(.01,hypot(xx,yy,zz));
        m.tail[i]=[old[0]+len*xx,max(4,old[1]+len*yy),old[2]+len*zz];orig=p;
    }
 }
 const {a,hip,chest,head,legs,tail,gaze,blink,headTilt,flip,joy,yell,tum,bounce,lie,curl}=m;
 const [,fur,shade,dark,ear,naturalEye,muzzle,stripe,naturalBand]=coats[coat]||coats[0];
 const eye=irises[style.iris]||naturalEye,collar=bands[style.band]||naturalBand;
 const pattern=style.pattern||[2,2,1,2,5,4,3,2][coat]||1;
 const black=coat===0?0xafb0bd:0x2a2833,patch=pattern===5?(coat===4?stripe:0x735249):black;

 const charm=style.accessory;
 const out=[],border=[],parts=[],rig=[],effects=[];
 const add=(arr,col,w,path,alpha=1)=>arr.push(col,alpha,w,path.length,...path);
 const ellipse=(p,rx,ry=rx)=>[4,p[0],p[1],rx,ry];
 const line=(p,...ps)=>{
    const path=[0,p[0],p[1]];
    for(let i=0;i<ps.length;i++)path.push(1,ps[i][0],ps[i][1]);
    return path;
 };
 const dot=(arr,p,r,c,ry=r)=>add(arr,c,0,ellipse(p,r,ry));
 const stroke=(arr,c,w,...pts)=>add(arr,c,w,line(...pts));
 const angle=m.yaw, cy=cos(angle),sy=sin(angle),sf=sin(flip),cf=cos(flip);
 const slide=motion?.slide||0;
 const spin=(x,y)=>[x*cf-y*sf+slide,x*sf+y*cf-bounce+tum*12+curl*5];
 function P(p){
    const [x,h,z]=p,depth=z*cy-x*sy;
    const point=spin(x*cy+z*sy,32-h*.92+.392*depth);point.push(depth);return point;
 }
 const H=P(head), C=P(chest), B=P(hip);
 const outline=bones?1.5:2.8;
 const part=(z,paint)=>{let buf=[];paint(buf);parts.push({z,buf})};
 const bone=(...pts)=>rig.push(pts);
 function shape(buf,c,path,w=0,outer=true){
   if(outer){if(!w)add(border,cream,0,path);add(border,cream,w+outline*2,path)}
   add(buf,c,w,path);
 }
 function sphere(buf,p,r,col,ry=r){shape(buf,col,ellipse(p,r,ry))}
 function limb(buf,p,q,r,col){shape(buf,col,line(p,q),r*2)}
 const ground=(p,rx,ry,alpha)=>{
    for(let i=1;i<=12;i++)add(out,0x332339,0,ellipse(p,rx*(.49+i*.073),ry*(.37+i*.092)),alpha*(13-i)/78);
 };
 ground([slide,32+curl*1.5],32+abs(sy)*8-bounce*.55,8+abs(cy)*7,.115-bounce*.003);
 const pts=tail.map(P);
 bone(...pts);
 // The round caps overlap by several joints. Keep the colour bands in
 // anatomical order even when a bent segment changes camera depth.
 const tailLayer=[],nearTail=[];
 for(let i=1;i<pts.length;i++){
   const t0=pts[i-1],t1=pts[i];
   let col=pattern>=3?(pattern===4&&i>8?0xe69039:patch):pattern===2&&coat?(i>=10?muzzle:i%4<2?stripe:shade):shade;
   let width=4.5-2.0*(i/12)**2;
   if(coat===8){width=5.5;col=i>=8?muzzle:fur;}
   if(coat===9||bunny||ham){width=ham?4:6.8;col=muzzle;}
   if(fox){width=4+7*sin(pi*i/13);col=i>8?muzzle:fur;}
   if(panda){width=7+2*sin(pi*i/13);col=Math.floor((i-1)/2)%2?0xffb560:shade;}
   const path=line(t0,t1);
   shape(tailLayer,col,path,width*2);
   // Ease only the overlap with the body as the pet turns its back.
   const front=sm(.04,.32,-cy-.025*(12-i));
   if(front>0)add(nearTail,col,width*2,path,front);
 }
 // The spine is covered by a continuous rounded silhouette between hips and shoulders.
 bone(B,C,H);
 part((B[2]+C[2])/2,buf=>{
    limb(buf,B,C,ham?17:14.35,fur);sphere(buf,B,ham?19:16.2,fur,ham?17:15.25);sphere(buf,C,ham?17:14.9,fur,14.3);
    const chestAlpha=sm(-.08,.14,cy);
    if((ham||coat===9||panda)&&chestAlpha>0)add(buf,panda?dark:muzzle,0,ellipse([C[0],C[1]+4],12,10),chestAlpha);
    if(pattern===3||pattern===4){
       dot(buf,B,11,patch,10.5);
       dot(buf,lerp(B,C,.61),8.1,pattern===4?0xf19741:patch,9.1);
    }
    if(pattern===2&&coat){
       for(let j=0;j<3;j++){let p=lerp(B,C,.22+j*.2);stroke(buf,coat===2?0xd0a678:stripe,3.6,[p[0],p[1]-11],[p[0]-3*sy,p[1]-5]);}
    }
 });
 part(C[2]+.1,buf=>{
    limb(buf,C,H,12.3,fur);
    let band=lerp(C,H,.09);
    if(charm!==4&&lie<.66&&curl<.6&&faceVisible(gaze)){
      shape(buf,collar,line([band[0]-10,band[1]-1],[band[0],band[1]+1.4],[band[0]+10,band[1]-1]),4.8,false);
      if(cos(gaze)>-.04){
        let bell=[band[0]+6*sin(gaze),band[1]+5.35];
        let [x,y]=bell;
        if(charm===1){
          for(let s of [-1,1]){
            add(buf,collar,0,[0,x,y,2,x+10*s,y-8,x+10*s,y+8,x,y+1,3]);
            stroke(buf,collar,2.7,[x,y],[x+s*5,y+5]);
          }
          dot(buf,bell,2.15,gold);
        }else if(charm===3){
          add(buf,collar,0,[0,x-9,y-3,1,x+8,y-3,1,x-2,y+7,3]);
          stroke(buf,cream,1,[x-4,y],[x+3,y])
        }else if(charm===0){
          dot(buf,bell,3.55,dark);dot(buf,bell,2.94,gold);
          dot(buf,[x-.9,y-1.1],.8,cream);
        }
      }
    }
 });
 for(let l of legs){
   const p=P(l.root),q=P(l.mid),r=P(l.end),near=p[2]+l.pad*60+l.cleaning*65;
   const high=near>=(l.front?C:B)[2]-.1, col=panda?dark:high?fur:shade;
   bone(l.front?C:B,p,q,r);
   part(near+1,buf=>{
      limb(buf,p,q,l.front?5.65:7.85,col);
      limb(buf,q,r,l.front?5.15:5.85,fox?dark:col);
      sphere(buf,r,6.35,fox?dark:dog?muzzle:ham?0xffc1a9:col,5.35+l.pad*1.2);
      if(l.pad>.48){
        dot(buf,[r[0],r[1]+1.45],2.52,ear,2.05);
        for(let j=-1;j<2;j++)dot(buf,[r[0]+j*2.85,r[1]-2.5+abs(j)*.8],1.07,ear);
      }else if(pattern===5)dot(buf,r,6.12,patch,5.11);else if(coat===1||coat===3||coat===7)dot(buf,r,5.85,muzzle,4.92);
   });
 }
 const ct=cos(headTilt+flip),st=sin(headTilt+flip);
 function F(x,y){return [H[0]+x*ct-y*st,H[1]+x*st+y*ct]}
 const face=cos(gaze),sx=sin(gaze);
 const fx=12.8*sx,fy=4.4*face-3*yell-4.1*m.yawn;
 const look=abs(atan2(sx,face));
 function earShape(s,inside){
    const twitch=m.ears[s>0?1:0]+(m.earKick||0)*(s===1?3.6:1.5);
    const x=s*(11+3*abs(face))-sx*3;
    const high= (fox?-31+4*tum:coat===9?-30+3*tum:coat===8?-25:-28)+lie*4+sx*s*3+twitch;
    const tip=x+s*(2.4+lie*5+joy*2)+m.earDrift;
    if(!inside)bone(H,F(x,-9),F(tip,high));
    if(dog||fox){
       const base=inside?5:10,top=high+(inside?6:0),u=tip+s*(coat===9?4:1);
       return [0,...F(x-s*base,-9),2,...F(x-s*base,top+9),...F(u-s*3,top-2),...F(u,top),
         2,...F(u+s*4,top+1),...F(x+s*base,-12),...F(x+s*base*.5,-5),3];
    }
    return inside?
     [0,...F(x-s*4,-12),1,...F(tip,-21+lie*2+twitch),2,...F(x+s*3,-20),...F(x+s*4,-15),...F(x+s*3,-10),3]:
     [0,...F(x-s*11,-11),2,...F(tip-s*9,high+8),...F(tip-s*2,high-3),...F(tip,high),
      2,...F(tip+s*2.2,high+1),...F(x+s*6,-10),...F(x+s*5,-3),3];
 }
 part(H[2]+5,buf=>{
    for(let s of [-1,1]){
       if(ham||panda){
         const p=F(s*14-sx*3+m.earDrift,-13+m.ears[s>0?1:0]+(m.earKick||0)*2);
         bone(H,p);sphere(buf,p,panda?9:7,panda?muzzle:fur);
         dot(buf,p,panda?6:4.7,panda?dark:ear);
         continue;
       }
       if(bunny)continue;
       if(fox)shape(buf,dark,earShape(s,false),2);
       shape(buf,pattern>=3?(s>0&&pattern===4?0xf19741:patch):fur,earShape(s,false));
       if(face>-.25)add(buf,ear,0,earShape(s,true));
    }
    function floppyEars(behind){
      for(const s of [-1,1]){
        const fl=m.ears[s>0?1:0]+(m.earKick||0)*3.6;
        const root=F(s*13,-11),mid=F(s*21-sx*5+.38*m.earDrift,-6);
        const end=F(s*(23+fl*.6)-sx*10+m.earDrift,14+fl-6*lie);
        if((s*sx>.36)!==behind)continue;
        bone(root,mid,end);
        const path=[0,...root,2,...F(s*19,-16),...mid,...end];
        shape(buf,shade,path,11);add(buf,0xffdccc,9,path);
        stroke(buf,0xf9a8ae,3.9,F(s*21-sx*6+.38*m.earDrift,-2),end);
      }
    }
    if(bunny)floppyEars(true);
    const hp=[0,...F(-20,0),2,...F(-20,-11),...F(-12,-16.2),...F(0,-16.2),2,...F(13,-16.2),...F(20,-10),...F(20,0),
      2,...F(23,13),...F(12,17),...F(0,17),2,...F(-12,17),...F(-23,13),...F(-20,0),3];
    add(buf,shade,1.8,hp);
    shape(buf,fur,hp);
    if(pattern>=3){
      for(let s of [-1,1]){
        if(pattern===3&&s===1)continue;
        let color=pattern===4&&s>0?0xee903d:patch;
        const vis=cos(gaze+s*.55);
        if(vis<.02)continue;
        const w=clamp(vis*1.3,.2,1);
        let x=clamp(16.3*sin(gaze+s*.55),-18+7*w,18-7*w),y=fy*.72-3;
        const patchPoint=(u,v)=>F(x+s*u*w,y+v);
        add(buf,color,0,[0,...patchPoint(-6,-9),2,...patchPoint(1,-14),...patchPoint(11,-6),...patchPoint(7,4),
          2,...patchPoint(5,11),...patchPoint(-5,11),...patchPoint(-5,3),3]);
      }
    }
    if(bunny)floppyEars(false);
    const markAlpha=coat>=8?sm(-.14,.08,face):0;
    if(markAlpha>0){
      const mx=fx*1.18,my=fy+3;
      const mdot=(p,r,c,ry=r,a=markAlpha)=>add(buf,c,0,ellipse(p,r,ry),a);
      const mstroke=(c,w,a,...pts)=>add(buf,c,w,line(...pts),a);
      if(coat===9) add(buf,muzzle,0,[0,...F(mx-5,my),1,...F(fx*.5,-15),1,...F(mx+5,my),3],markAlpha);
      for(const s of [-1,1]){
        const vis=cos(gaze+s*.455);
        const sideAlpha=markAlpha*sm(0,.16,vis);
        if(sideAlpha<=0)continue;
        const ex=17.3*sin(gaze+s*.455);
        if(fox){
          const foxAlpha=markAlpha*sm(.22,.40,vis);
          if(foxAlpha>0){
            const edge=mx+(s*20-mx)*min(1,vis*1.5),base=mx+(edge-mx)*.48;
            add(buf,muzzle,0,[0,...F(base,my+5),2,...F(edge,my+6),...F(edge,fy),...F(edge,-1),
              2,...F(edge,fy+5),...F(base,fy+1),...F(mx,my),3],foxAlpha);
          }
        }
        if(ham||fox||panda||dog){
          const cx=clamp(mx+s*(dog?6:9)*vis,-14,14);
          mdot(F(cx,my+1),min(19-abs(cx),dog?9:10),muzzle,ham?8:6.5,sideAlpha);
        }
        if(panda){
          mdot(F(ex,fy-1.2),6.5*vis,0x622d25,6.5,sideAlpha);
          mdot(F(ex*.91,fy-8),3.4*vis,muzzle,2.1,sideAlpha);
          mstroke(muzzle,2.8,sideAlpha,F(ex+s*4,fy+.5),F(ex+s*6,fy+4));
        }
        if(coat===8)mdot(F(ex*.88,fy-9),2.8*vis,muzzle,1.7,sideAlpha);
        if(ham)mdot(F(s*14+sx*2,fy+3),3.8,0xffb3a0,2.1,sideAlpha);
      }
      mdot(F(mx,my+1.5),min(20-abs(mx),ham?9:7),muzzle,5.6,markAlpha);
      if(ham&&look<1)for(const s of [-1,1])mstroke(cream,1.8,markAlpha,F(mx+s,fy+4),F(mx+s,fy+7));
    }
    if(charm===2){
      let star=[];
      for(let i=0;i<10;i++){
       let a=i*pi/5-pi*.5,r=i%2===0?5.3:2.5;
       star.push(F(14+cos(a)*r,-12+sin(a)*r));
      }
      const path=[...line(...star),3];add(buf,cream,1.7,path);add(buf,collar,0,path);
    }
    if(pattern===2&&face>.17){
      for(let i=-1;i<=1;i++){let x=fx*.64+i*5.6;stroke(buf,stripe,2.5,F(x,-13),F(x-i*.9,-9.9+(i===0?1.9:0)))}
    }
    for(let s of [-1,1]){
       let ang=gaze+s*.455, vis=cos(ang);
       if(vis<-.09)continue;
       let ex=17.3*sin(ang),ey=fy-1.6-s*sx*2;
       let width=clamp(vis*1.6,.33,1);
       if(tum>.56){
          for(let k of [-1,1])stroke(buf,eye,1.8,F(ex-2.6,ey-k*2.6),F(ex+2.6,ey+k*2.6));
       }else if(blink>.68){
         let h=joy>.2||yell>.3||m.stretch>.1?-3.6:2.6;
         add(buf,eye,1.65,[0,...F(ex-3.4*width,ey),2,...F(ex-2*width,ey+h),...F(ex+2*width,ey+h),...F(ex+3.4*width,ey)]);
       }else{
         let ry=(1-.89*blink)*5.15;
         dot(buf,F(ex,ey),4.45*width,eye,ry);
         const pupil=ex+clamp(.42*sx+m.glance,-1.8,1.8)*width;
         const py=ey+(m.lookY||0)*ry*.14;
         dot(buf,F(pupil,py),2.28*width,0x12121b,ry*.83);
         dot(buf,F(pupil-.95*width,py-ry*.44),1.04*width,cream,1.04*(1-blink));
       }
       if(vis>.33&&look<1.43)stroke(buf,ear,1.55,F(ex+s*3.3,ey+6),F(ex+s*5.3,ey+5.5));
    }
    if(look<1.73){
       if(bunny&&look<1.1)stroke(buf,cream,2.7,F(fx*1.32,fy+4),F(fx*1.32,fy+6));
       let nx=fx*1.32,ny=fy+2.4;
       if(m.yawn>.05){
         let z=m.yawn;
         dot(buf,F(nx,ny+1+z*4.9),4.45*z,0x5d2235,6*z);
         dot(buf,F(nx,ny+1+z*8.1),3.15*z,rose,2.3*z);
       }else if(m.groom>.45){
         stroke(buf,rose,2.9,F(nx,ny+.5),F(nx-2,ny+4+1.6*cos(a*3)));
       }else if(yell>.05){dot(buf,F(nx,ny+2+yell*2.5),3.45*yell,0x701e34,5.3*yell);dot(buf,F(nx,ny+2+yell*5),2.55*yell,rose,2.2*yell)}
       else if(look<1.27)for(let s of [-1,1])add(buf,coat===2||coat>=8?dark:muzzle,1.04,[0,...F(nx,ny+.35),2,...F(nx,ny+2),...F(nx+s*1.45,ny+3.4),...F(nx+s*2.86,ny+1.7)]);
       if(dog||fox||panda)dot(buf,F(nx,ny-.65),dog?3:2.6,ink,1.96);
       else add(buf,coat===2?stripe:ear,1.48,line(F(nx-1.1,ny-.6),F(nx+1.1,ny-.6),F(nx,ny+.5),F(nx-1.1,ny-.6)));
    }
 });
 parts.sort((a,b)=>a.z-b.z);
 out.push(...border,...tailLayer);
 for(let p of parts)out.push(...p.buf);
 out.push(...nearTail);
 function glitter(x,y,r,c){
    let pp=[];for(let i=0;i<8;i++){let k=i%2?.35:1;pp.push([x+r*k*cos(i*pi/4),y+r*k*sin(i*pi/4)])}
    add(effects,c,0,[...line(...pp),3]);
 }
 function zzz(x,y,k,opacity){const path=line([x-k,y-k*.75],[x+k*.8,y-k*1.15],[x-k*.65,y+k],[x+k,y+k*.65]);add(effects,cream,3.1,path,opacity);add(effects,ink,1.5,path,opacity)}
 function heart(x,y,s,opacity){
    const path=[0,x,y+s*.9,2,x-s*1.55,y-s*.10,x-s*1.02,y-s*1.38,x,y-s*.45,
                2,x+s*1.02,y-s*1.38,x+s*1.55,y-s*.10,x,y+s*.9,3];
    add(effects,cream,2.6,path,opacity);add(effects,rose,0,path,opacity);
 }
 if(key==='sleep'||(key==='lie'&&t>.78))for(let i=0;i<2;i++){
   let u=(t+i/2)%1;
   zzz(H[0]+14+u*9+2*sin(tau*u),H[1]-24-21*u,1.5+2.4*sin(pi*u),
       pulse(0,.14,.72,1,u)*(key==='lie'?sm(.78,1,t):1));
 }
 if(tum>.3)for(let i=0;i<3;i++)glitter(H[0]+16*cos(2*a+i*2.09),H[1]-23+5*sin(2*a+i*2.09),3.9+cos(5*a+i),gold);
 if(joy>.3)for(let s of [-1,1])for(let k=0;k<2;k++){
    let x=s*(33+5*k+1.7*sin(8*a));
    add(effects,ink,1.45,[0,x,-8,2,x+s*2,-5,x+s*2,4,x,8],.62);
 }
 if(yell>.23)for(let i=-1;i<=1;i++){
    let s=sx<0?-1:1, x=H[0]+23*s,y=H[1]-4;
    const path=line([x,y+6*i],[x+s*(3+6*yell),y+i*13]);
    add(effects,cream,4.2,path);add(effects,0xf69228,2.6,path);
 }
 if(key==='load')for(let i=0;i<8;i++){
   let q=a*4+tau*i/8;dot(effects,[H[0]+sin(q)*5,H[1]-33-5*cos(q)],1.75,i<4?gold:0x918c89);
 }
 if(hearts>.01&&!['sleep','lie'].includes(key)){
    const phase=a*1.7;
    for(let i=0;i<3;i++){
       const u=(phase+i*2.094)%tau, rise=9+11*((u+tau)%tau)/tau;
       const alpha=hearts*(.24+.62*(1-((u+tau)%tau)/tau));
       heart(H[0]+(i-1)*9+sin(phase+i)*2.8,H[1]-24-rise,2.2+.65*sin(phase+i),alpha);
    }
 }
 out.push(...effects);
 if(bones){
   const all=new Map();
   for(let chain of rig){
      stroke(out,0x173152,2.05,...chain);stroke(out,0x52e1ec,1.08,...chain);
      for(let j of chain)all.set(j[0]+','+j[1],j);
   }
   for(let j of all.values()){dot(out,j,1.83,0x123954);dot(out,j,1.12,0xffe068)}
   dot(out,H,2.25,rose);
 }
 return out;
}
const hex=n=>'#'+n.toString(16).padStart(6,'0');
function paint(ctx,commands){
 ctx.save();ctx.lineCap=ctx.lineJoin='round';
 for(let i=0;i<commands.length;){
   let color=hex(commands[i++]),alpha=commands[i++],w=commands[i++],end=commands[i++]+i;
   ctx.globalAlpha=alpha;ctx.beginPath();
   while(i<end){
     switch(commands[i++]){
      case 0:ctx.moveTo(commands[i++],commands[i++]);break;
      case 1:ctx.lineTo(commands[i++],commands[i++]);break;
      case 2:ctx.bezierCurveTo(commands[i++],commands[i++],commands[i++],commands[i++],commands[i++],commands[i++]);break;
      case 3:ctx.closePath();break;
      case 4:ctx.ellipse(commands[i++],commands[i++],commands[i++],commands[i++],0,0,tau);break;
     }
   }
   if(w){ctx.strokeStyle=color;ctx.lineWidth=w;ctx.stroke()}
   else {ctx.fillStyle=color;ctx.fill()}
 }
 ctx.restore();
}

// Slot 2 in a native frame carries one event, never a "play every frame" flag.
const Cue=Object.freeze({none:0,call:1,pet:2,tap:3,lift:4,land:5});
const isReply=cue=>cue===Cue.pet||cue===Cue.tap||cue===Cue.land;
// Compensate for the level of each recording. The pitch bias, inflection
// and smoothing are in coat order (cat followed by the six other pets).
const levels=[[1,.84,.58,.86],[.85,1.03],[.78,.92],[1.08,1.17],
              [1.17,1.23],[1.01,1.12],[1.095,1.09]];
const register=[0,-.013,-.022,.01,.026,.019,-.029];
const inflection=[1,.9,.72,1.07,1.18,1.36,.68];
const softness=[.10,.08,.36,.27,.31,.12,.39];
// Match the leading syllable separately from the overall recording.
// Call/lift onset, reply onset, accent frequency, breath pulses per second
// and second partial. A short bright chirp needs less edge than a low hum.
const timbres=[
 {call:1,   reply:1,   hz:205,beats:25, harmonic:.25},
 {call:1.22,reply:1.46,hz:177,beats:4.5,harmonic:.32}, // Shiba
 {call:1.14,reply:1.40,hz:156,beats:3.7,harmonic:.17}, // corgi
 {call:1.60,reply:1.07,hz:356,beats:5.6,harmonic:.12}, // lop
 {call:1.17,reply:1.28,hz:445,beats:8.2,harmonic:.09}, // hamster
 {call:.56, reply:.43, hz:328,beats:6.8,harmonic:.21}, // fox
 {call:.43, reply:1.08,hz:134,beats:3.1,harmonic:.15}  // red panda
];
// The first 280 ms vary in level more than the full calls.
const liftGain=[[.43,.27,.40],[.28],[.34],[.46],[.34],[.28],[.305]];
function voiceMix(cue,coat,variant){
 const group=coat<8?0:coat-7;
 const track=group?+isReply(cue):isReply(cue)?3:variant;
 const gain=(cue===Cue.lift?liftGain[group][track]:[0,.46,.34,.24,0,.22][cue])*levels[group][track];
 const pitch=[1,1,.979,1.035,1.022,.946][cue]+register[group];
 return [gain*(.96+Math.random()*.07),pitch+(Math.random()-.5)*.036,
         [0,0,0,.22,.28,.31][cue]];
}
// Add the contact or breath to the same mono buffer as the recording.
// No extra players, timers or audio contexts. Keep work on short accents
// bounded even when the source is a long purr.
function accent(samples,hz,cue,group){
 if(cue===Cue.call)return;
 const soft=cue===Cue.pet,land=cue===Cue.land,lift=cue===Cue.lift;
 const color=timbres[group];
 const length=soft?min(.82,samples.length/hz):land?.139:lift?.108:.155;
 const n=min(samples.length,Math.round(length*hz));
 const baseHz=color.hz;
 const pitch=land?87+baseHz*.15:lift?baseHz*1.78:soft?baseHz:baseHz*1.45;
 const slide=land?-.52:lift?.46:soft?-.12:.28;
 const level=land?570:lift?188:soft?175:209;
 let phase=0,noise=0,seed=37;
 for(let i=0;i<n;i++){
   const u=i/(n-1),time=i/hz;
   phase+=tau*pitch*(1+slide*u)/hz;
   let tone=sin(phase);
   if(land){
     // Two pads hitting the ground a few milliseconds apart, with a
     // low resonant body and a much shorter, filtered contact sound.
     seed=(seed*16807)%2147483647;
     noise+=.21*(seed/1073741824-1-noise);
     tone=tone*(1-u)+noise*1.7*(1-sm(.05,.28,u))+.32*sin(phase*1.44)*pulse(.12,.19,.23,.54,u);
   }else if(soft){
     // Rolling purr, little answering chirps, or a breathy low hum.
     tone*=.66+.34*cos(tau*color.beats*time);
   }else if(lift)tone+=color.harmonic*sin(phase*2.03);
   else tone*=.7+.3*cos(tau*(group?6+color.beats:10)*time);
   const envelope=sm(0,soft?.09:.045,u)*(1-sm(soft?.53:.24,1,u));
   samples[i]+=Math.round(level*envelope*tone);
 }
}
// Render only when a cue fires. A private PCM16 buffer keeps the envelope
// independent of display rate, timer throttling and device mixer settings.
// Mac, Windows and the offline page all play these same WAV bytes.
function voiceWave(bytes,cue,coat,variant,volume=100){
 if(!(bytes instanceof Uint8Array)||bytes.length<44||bytes.length>262144||
    !Number.isInteger(cue)||cue<1||cue>5||!Number.isInteger(coat)||!coats[coat]||
    !Number.isInteger(variant)||variant<0||variant>2||
    !Number.isInteger(volume)||volume<0||volume>100)return null;
 if(bytes.byteOffset%2)bytes=new Uint8Array(bytes);
 const src=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const word=i=>src.getUint32(i,true);
 if(word(0)!==0x46464952||word(8)!==0x45564157||word(12)!==0x20746d66||
    word(20)!==0x00010001||word(32)!==0x00100002||word(4)!==bytes.length-8)return null;
 const hz=word(24);
 if(hz!==16000&&hz!==24000)return null;
 // The original meow has an extra chunk before its PCM payload.
 let chunk=12;
 while(chunk+8<=bytes.length&&word(chunk)!==0x61746164){
    const n=word(chunk+4);chunk+=8+n+(n&1);
 }
 if(chunk+8>bytes.length)return null;
 const size=word(chunk+4),start=chunk+8;
 if(size<4||size%2||size>bytes.length-start)return null;
 const [gain,rate,limit]=voiceMix(cue,coat,variant);
 const group=coat<8?0:coat-7,outHz=Math.round(hz*rate);
 const pcm=new Int16Array(bytes.buffer,bytes.byteOffset+start,size/2);
 // Leave a little air before the onset. In particular the corgi reply
 // would otherwise spend half the short tap in near silence.
 let first=0;
 while(first<pcm.length-1&&first<hz*.16&&abs(pcm[first])<260)first++;
 first=max(0,first-Math.round(hz*.012));
 const count=min(pcm.length-first,limit?Math.round(limit*outHz):pcm.length);
 if(count<2)return null;
 const result=new Uint8Array(start+2*count);
 result.set(bytes.subarray(0,start));
 const header=new DataView(result.buffer);
 header.setUint32(4,result.length-8,true);header.setUint32(chunk+4,count*2,true);
 header.setUint32(24,outHz,true);header.setUint32(28,outHz*2,true);
 const samples=new Int16Array(result.buffer,start,count);
 const attack=outHz*[0,.012,.033,.008,.009,.039][cue];
 const release=outHz*[0,.066,.098,.061,.078,.103][cue];
 // Integrate a linear pitch glide. Both ends stay at their original
 // sample positions. Lift rises, landing settles, petting falls gently.
 const bend=[0,.016,.026,-.046,-.082,.056][cue]*inflection[group];
 const smooth=softness[group]+(cue===Cue.pet||cue===Cue.land?.095:0);
 const color=timbres[group],onset=cue===Cue.land?1:isReply(cue)?color.reply:color.call;
 const hold=outHz*.024,fade=outHz*.085;
 let low=0;
 for(let i=0;i<count;i++){
    const pos=first+i+bend*i*(1-i/(count-1)),j=Math.floor(pos);
    const raw=pcm[j]+(pcm[min(j+1,pcm.length-1)]-pcm[j])*(pos-j);
    low=raw+smooth*(low-raw);
    const v=min(1,i/attack,(count-1-i)/release);
    const trim=i<fade?mix(onset,1,sm(hold,fade,i)):1;
    const signal=low*gain*trim*v*v*(3-2*v);
    // Bend isolated crests before converting to PCM16. Keep headroom for
    // the mono contact layer and leave quieter samples exactly linear.
    const excess=abs(signal)-1800;
    samples[i]=excess<=0?signal:Math.sign(signal)*(1800+850*excess/(850+excess));
 }
 accent(samples,outHz,cue,group);
 // Windows PlaySound has no per-player gain. Web and Mac use live gain.
 if(volume!==100)for(let i=0;i<count;i++)samples[i]=Math.round(samples[i]*volume/100);
 return result;
}
// Exact damped spring response to a constant target over one sample.
// It rings slightly after a stop, independent of input reporting frequency.
function followSpring(s,target,dt){
 const x=s.value-target,v=s.speed,d=Math.exp(-12*dt),c=cos(16*dt),b=sin(16*dt)/16;
 s.value=target+d*(x*c+(v+12*x)*b);
 s.speed=d*(v*c-(12*v+400*x)*b);
 return clamp(s.value,-1.15,1.15);
}
const contactTime=.14,settleTime=.47;
// A turn has to be continuous, fast and nearly closed. A reversal is a
// separate gesture. Use null for no sample since heading zero is valid.
class Circle {
 constructor(){this.clear()}
 clear(){this.dir=null;this.angle=this.travel=0;this.sign=0;this.last=-10}
 sample(now,x,y,dx,dy,len,speed){
   if(speed<=220){this.clear();return}
   const dir=atan2(dy,dx),turn=this.dir===null?0:delta(this.dir,dir);
   if(now-this.last>.14||abs(turn)>1.25||(!this.sign&&now-this.start>1.65)||
      (this.sign&&now-this.curvedAt>.16)||
      (abs(turn)>.16&&turn*this.angle<0)){
      this.clear();
   }
   if(this.dir===null){
      this.start=now;this.x=x-dx;this.y=y-dy;
   }else this.angle+=turn;
   this.travel+=len;this.dir=dir;this.last=now;
   if(!this.sign&&abs(this.angle)>=.89*tau&&this.travel>=180&&hypot(x-this.x,y-this.y)<this.travel*.18){
      this.sign=Math.sign(this.angle);
      this.curvedAt=now;this.curvedDir=dir;
   }else if(this.sign&&delta(this.curvedDir,dir)*this.sign>.14){
      this.curvedAt=now;this.curvedDir=dir;
   }
 }
}
// Live input is separate from clip sampling. Time units = seconds, pointer positions = points.
// DOM buttons and macOS button masks both use 1 left, 2 right, 4 middle here.
class Player{
 constructor(){
    this.x=0;this.y=0;this.yaw=-.76;this.aim=this.yaw;this.last=-1;
    this.press=0;this.observedDown=0;this.moved=-10;this.start=0;this.key='idle';this.end=0;this.sign=1;
    this.turns=[];this.cool=0;this.speed=0;this.dx=0;this.dy=0;this.volumeAt=-2;this.idleNext=6+Math.random()*2;this.trick=-1;
    this.lastSpeed=0;this.yawSpeed=0;this.tailLag=0;this.stopTime=-20;this.earTime=-20;this.impulse=0;
    this.lastClick=-20;this.tapStart=null;
    this.circle=new Circle();this.fling=0;
    this.yawned=false;this.heartAt=-20;this.heartBeat=-20;
    this.edgeX=0;this.edgeY=0;this.kickX=0;this.kickY=0;
    this.vx=0;this.vy=0;
    this.drag=false;this.travel=0;this.landAt=-10;this.contact=false;
    this.lookX=0;this.lookY=0;this.listen=0;this.follow=0;this.weight=1;
    this.sway={value:0,speed:0};this.heave={value:0,speed:0};
    this.voiceReady=-1;this.nextTap=-1;this.liftSound=-1;
 }
 play(key,now,hold=byKey[key].d,sign=1){
   this.restarted=true;this.start=now;this.key=key;this.end=now+hold;this.sign=sign;this.cycles=1;
 }
 selectCoat(coat){
   if(coat===this.coat)return;
   const sameVoice=this.coat<8&&coat<8;
   this.coat=coat;
   // Keep a live grip and its phase, but never complete the previous
   // pet's tap, circle or deferred contact with the new pet's voice.
   this.lastClick=-20;this.tapStart=null;
   this.turns=[];this.stroke=0;this.circle.clear();this.fling=0;
   if(!sameVoice){this.volumeAt=-2;this.voiceReady=this.nextTap=this.liftSound=-1}
   this.silentRelease=!!this.press;
   this.contact=false;this.blend=this.transition=null;
 }
 // Smooth the cursor-relative offset only. Smoothing the absolute stage
 // position adds a second lag on top of the suspended body's inertia.
 followOffset(now,s,size){
   const step=clamp(now-(this.at??now),0,.09);this.at=now;
   const reach=size*.53*style.distance/100;
   let tx=-sin(s.yaw)*reach,ty=-cos(s.yaw)*reach*.68+size*.115;
   const grip=s.drag?1:s.motion?.settle||0;
   if(grip){
      const [gx,gy]=gripOffset(this.facing,style.distance);
      tx=mix(tx,size*gx,grip);ty=mix(ty,size*gy,grip);
   }
   const q=1-Math.exp(-step*(11+.06*style.sensitivity));
   this.offX=mix(this.offX??tx,tx,q);this.offY=mix(this.offY??ty,ty,q);
   return [this.offX,this.offY];
 }
 update(now,x,y,buttons,click,wheel,volume,nap=25,manual=-1,coat=0,grab=false,bounds=null){
   this.selectCoat(coat);
   if(this.last<0){this.last=this.rest=now;this.x=x;this.y=y;this.start=now;}
   const gap=now-this.last;
   let dt=clamp(gap,.001,.09),dx=x-this.x,dy=y-this.y,len=hypot(dx,dy),before=this.key;
   this.last=now;this.x=x;this.y=y;
   let moving=len>.25,sensitivity=style.sensitivity/100;
   // A missing input sample is common on high-refresh displays. Wait for
   // a real stop before adding the small settling motion.
   if(!moving&&now-this.moved>=.035&&now-this.moved<.12&&this.lastSpeed>220&&this.stopTime<this.moved){
      this.stopTime=now;this.impulse=clamp(this.lastSpeed/1300);
   }
   if(moving||buttons||click||wheel||volume){this.idleNext=6+Math.random()*2;this.yawned=false}
   if(moving&&isTrick(before)&&!this.forced)this.end=now;
   this.speed=mix(this.speed,len/dt*sensitivity,1-Math.exp(-dt*15));
   const prevPress=this.press;
   // Polling may see the button before the native down notification.
   // Count a second down only if we actually observed the first one.
   const pressedAgain=click&prevPress&this.observedDown&1;
   this.observedDown=(this.observedDown|click)&buttons;
   let down=(click&~prevPress)|pressedAgain|(buttons&~prevPress);
   const released=prevPress&&!buttons;
   const partialRelease=(prevPress&~buttons)!==0&&buttons!==0;
   this.press=buttons;
   if(moving||down||wheel||volume||buttons)this.rest=now;
   if(released&&isPaw(before)){
      const d=byKey[before].d;
      this.start=Math.max(this.start,now-.41*d);this.end=this.start+d;
   }
   // Native button polling may observe two downs with the intervening up
   // entirely between ticks. The second down starts a fresh grip.
   if(pressedAgain){
      if(this.tapStart&&now-this.tapStart.now<=.24){
         const a=this.tapStart;
         this.lastClick=a.now;this.lastClickX=a.x;this.lastClickY=a.y;
      }
      this.drag=false;this.pressX=this.pressY=undefined;
   }
   const wasDrag=this.drag;
   if(!(buttons&1)||manual>=0){this.travel=0;this.drag=false;this.pressX=this.pressY=undefined}
   if((buttons&1)&&manual<0){
      // Ignore accumulated sensor jitter during a stationary long press.
      if(this.pressX===undefined){this.pressX=x;this.pressY=y}
      if(this.drag)this.travel+=len;
      else this.travel=hypot(x-this.pressX,y-this.pressY);
      if(this.travel>9||grab)this.drag=true;
   }
   const pickup=this.drag&&!wasDrag,drop=wasDrag&&!this.drag&&manual<0;
   // A grip can survive a costume change. Its old mouse-up is still
   // needed for the landing pose, but cannot speak for the new pet.
   if(down||pickup)this.silentRelease=false;
   const silentRelease=this.silentRelease;
   if(!buttons)this.silentRelease=false;
   // Pair completed single-button taps only. A drag, chord, long press
   // or consumed double tap cannot seed the next roll.
   let doubleTap=false;
   if(this.drag||wheel||manual>=0||(buttons|down)&6){
      this.lastClick=-20;this.tapStart=null;
   }else if(down===1){
      doubleTap=now-this.lastClick<=.38&&now>=this.lastClick&&hypot(x-this.lastClickX,y-this.lastClickY)<=28;
      this.tapStart=doubleTap?null:{now,x,y};
      this.lastClick=-20;
   }
   if(!buttons&&this.tapStart){
      const a=this.tapStart;this.tapStart=null;
      if(now-a.now<=.24&&hypot(x-a.x,y-a.y)<=9){
         this.lastClick=a.now;this.lastClickX=a.x;this.lastClickY=a.y;
      }
   }
   if(down||wheel||volume||manual>=0||pickup||buttons&6){
      this.circle.clear();this.fling=0;
   }
   if(pickup){
      this.effortTime=0;this.liftAt=now;this.earTime=now;
      this.facing=sin(this.yaw)<0?-.86:.86;
      this.turns=[];this.stroke=0;
      this.sway.value=this.sway.speed=this.heave.value=this.heave.speed=0;
      this.vx=this.vy=0;
   }
   // A final move can arrive together with mouse-up. Include it in the
   // throw, without treating a stationary release as a braking frame.
   if(this.drag||drop&&moving&&gap<=.14){
      const q=1-Math.exp(-dt*24);
      this.vx=mix(this.vx,clamp(dx/dt/1050,-1,1),q);
      this.vy=mix(this.vy,clamp(dy/dt/1050,-1,1),q);
   }
   if(drop){
      this.landAt=buttons?-10:now;this.contact=!buttons&&!silentRelease;
      if(!buttons&&now-this.circle.last<=.14&&now>=this.cool)this.fling=this.circle.sign;
      this.circle.clear();
      if((!moving&&now-this.moved>.14)||gap>.14)this.vx=this.vy=0;
      this.weight=clamp(.94+.24*clamp(this.speed/1100)-.12*this.heave.value,.81,1.18);
      this.stopTime=-20;this.speed=0;this.lastSpeed=0;
   }else if(buttons||manual>=0){
      this.contact=false;this.landAt=-10;this.kickX=this.kickY=0;
   }
   if(bounds&&(this.drag||drop)){
      const edge=48;
      const left=clamp((edge-bounds.left)/edge),right=clamp((edge-bounds.right)/edge);
      const top=clamp((edge-bounds.top)/edge),bottom=clamp((edge-bounds.bottom)/edge);
      const tx=right-left,ty=bottom-top;
      const q=1-Math.exp(-dt*18);
      this.edgeX=mix(this.edgeX,tx,q);this.edgeY=mix(this.edgeY,ty,q);
      if(drop){this.kickX=this.edgeX;this.kickY=this.edgeY}
   }else{
      this.edgeX*=Math.exp(-dt*12);this.edgeY*=Math.exp(-dt*12);
   }
   const sinceDrop=now-this.landAt;
   if(sinceDrop>.65)this.fling=0;
   const paired=this.liftSound===this.liftAt;
   const impact=this.contact&&sinceDrop>=contactTime;
   if(impact&&sinceDrop<.36&&this.earTime<this.landAt+contactTime)this.earTime=now;
   // Reserve one response for this lift. A very short drag can end
   // inside its own cooldown. Wait briefly, but never replay a stale drop.
   const reply=impact&&(!paired||now-this.liftSound>=.29);
   if(reply)this.contact=false;
   let carry=null;
   if(this.drag){
      const effort=clamp(this.speed/1250),age=now-this.liftAt;
      const wave=age*4.8;
      const build=buildFor(coat);
      // Phase starts at pickup, never at the preceding mouse-down sample.
      // Integrate the tempo modulation exactly so a held pose keeps time
      // through timer changes, missed repaints and long stationary holds.
      if(!pickup)this.effortTime+=clamp(gap,0,.09)*(this.lastEffort+effort)*.5;
      this.lastEffort=effort;
      // Only the time since the last sample belongs to the current rig.
      // Changing pets must not rescale all the preceding hours of a hold.
      const beat=age+.24*this.effortTime+.105*(1-cos(wave))/4.8;
      this.kick=pickup?0:(this.kick+build.hz*(beat-this.lastBeat))%1;
      this.lastBeat=beat;
      carry={wave,effort,blink:pulse(2.3,2.36,2.4,2.49,age%3.4),
             sway:followSpring(this.sway,clamp(dx/dt/920,-1,1),dt*build.response),
             heave:followSpring(this.heave,clamp(-dy/dt/920,-1,1),dt*build.response),
             recoil:clamp(this.sway.speed/19,-1,1)};
   }
   if(moving){
      this.moved=now;this.lastSpeed=this.speed;
      this.aim=atan2(dx,dy);
      // Detect reversals of sustained strokes instead of interpreting a fast swipe as shaking.
      let ux=dx/len,uy=dy/len;
      const velocity=len/dt*sensitivity;
      if(!drop&&!down&&!wheel&&manual<0&&now>=this.cool&&(!buttons||this.drag&&buttons===1))
         this.circle.sample(now,x,y,dx,dy,len,velocity);
      if(!buttons&&!wasDrag&&velocity>125){
        if(this.dx*ux+this.dy*uy<-.42 && this.stroke>10){
          this.turns.push([now,min(this.stroke,280)]);this.stroke=0;
        }
        this.stroke=(this.stroke||0)+len;
        this.dx=ux;this.dy=uy;
      }
   }
   if(this.drag||drop){
      // Do not reinterpret back-and-forth dragging as a shake on release.
      this.aim=this.facing+(carry?.sway||0)*.18;
   }
   if(now-this.moved>.14){this.stroke=0;this.circle.clear()}
   this.turns=this.turns.filter(p=>now-p[0]<.64);
   let power=this.turns.reduce((n,p)=>n+p[1],0)*sensitivity;
   if(!moving&&now-this.moved>.64&&Math.cos(this.aim)<.28&&this.key!=='roll'){
      this.aim=Math.sin(this.aim)<0?-.86:.86;
   }
   // After a suspended render loop the last turn has already settled.
   // Do not spend several wake-ups replaying the old gaze and tail lag.
   if(gap>=nap&&now-this.rest>=nap&&!wasDrag&&manual<0){
      this.yaw=this.aim;this.yawSpeed=this.tailLag=this.speed=this.lastSpeed=0;
      this.lookX=this.lookY=this.listen=this.follow=0;
   }
   const previousYaw=this.yaw;
   // Critically damped angular response. Limit the first turn after a quiet
   // frame and keep the same turn direction around the back of the circle.
   // A swat or a spin has its own authored turn. Remember pointer input
   // without steering the base of this turn through the opposite heading.
   const locked=isPaw(before)||before==='dizzy'||before==='purr'||isTrick(before);
   const step=moving&&gap>.06?1/30:dt;
   if(locked)this.yawSpeed=0;
   let error=locked?0:delta(this.yaw,this.aim);
   if(abs(error)>pi-.16&&error*this.yawSpeed<0)error-=Math.sign(error)*tau;
   const rate=now-this.moved>.64?9:29,decay=Math.exp(-rate*step);
   const drive=this.yawSpeed-rate*error;
   const angleStep=error+(drive*step-error)*decay;
   this.yaw+=clamp(angleStep,-12*step,12*step);
   this.yawSpeed=clamp((this.yawSpeed-rate*drive*step)*decay,-12,12);
   this.tailLag=clamp(this.tailLag*Math.exp(-dt*5.6)+delta(previousYaw,this.yaw)*.69,-1.35,1.35);
   if(down||volume||abs(this.tailLag)>.95&&now-this.earTime>.32)this.earTime=now;
   let playSound=false;
   // A volume notification during a drag must not replace the lift or
   // consume its contact reply. Discard it here, never queue it for later.
   const wantVolume=volume&&!this.drag&&!drop&&sinceDrop>=settleTime&&now-this.volumeAt>.27;
   let asleep=['lie','sleep'].includes(before);
   if(manual>=0&&clips[manual]){
      let k=clips[manual].key;
      this.play(k,now);this.rest=now;this.aim=-.72;
      playSound=k==='meow';this.forced=true;
   }else if(this.drag){
      if(pickup||before!=='stretch')this.play('stretch',now);
      this.forced=false;
   }else if(drop&&!buttons){
      // Blend the last airborne pose into a planted stance, then yield to
      // walking again. A new click can interrupt this immediately.
      this.play('idle',now,this.fling?settleTime:.23);this.forced=false;
   }else if(doubleTap){
      this.play('roll',now,.64,this.dx<0?-1:1);this.forced=false;
      if(wantVolume){this.volumeAt=now;playSound=true;}
   }else if(down){
      let mask=buttons|down;
      this.play(mask&4||(mask&3)===3?'both':mask&1?'left':'right',now);
      this.forced=false;
      if(wantVolume){this.volumeAt=now;playSound=true;}
   }else if(wheel){
      if(this.key!=='roll'||now>=this.end)this.play('roll',now,.64,Math.sign(wheel));
      else if(this.end-now<.15)this.end=this.start+.64*(++this.cycles);
      this.forced=false;
      if(wantVolume){this.volumeAt=now;playSound=true;}
   }else if(partialRelease&&!this.drag&&(wasDrag||isPaw(before))){
      this.play(buttons&4||(buttons&3)===3?'both':buttons&1?'left':'right',now);
      this.forced=false;
      if(wantVolume){this.volumeAt=now;playSound=true;}
   }else if(wantVolume&&!this.drag){
      this.volumeAt=now;this.play('meow',now);this.aim=sin(this.aim)<0?-.62:.62;playSound=true;this.forced=false;
   }else if(!buttons&&(this.circle.sign||this.fling&&sinceDrop>=settleTime)&&now>=this.cool&&this.key!=='dizzy'){
      this.play('dizzy',now,byKey.dizzy.d,this.fling||this.circle.sign);
      this.cool=now+3.7;this.circle.clear();this.fling=0;this.turns=[];this.forced=false;
   }else if(!buttons&&this.turns.length>=3&&power>=290&&now>=this.cool&&this.key!=='dizzy'){
      this.play('dizzy',now);this.cool=now+3.7;this.turns=[];this.forced=false;
   }else if(!buttons&&this.turns.length>=3&&power>=36&&now>=this.cool&&this.key!=='purr'&&this.key!=='dizzy'){
      this.play('purr',now,byKey.purr.d,this.dx<0?-1:1);this.forced=false;
   }else if(asleep&&moving){this.play('wake',now,1.35);this.forced=false;this.yawned=false;}
   else if(now>=this.end){
      const wasPreview=this.forced;
      this.forced=false;
      let rest=now-this.rest,k='idle';
      if(buttons)k=buttons&4||(buttons&3)===3?'both':buttons&1?'left':'right';
      else if(now-this.moved<.1)k=this.speed>(this.key==='run'?550:800)?'run':'walk';
      else if(rest>=nap)k='sleep';
      else if(rest>=nap-2.1)k='lie';
      else if(rest>=nap-byKey.lie.d-byKey.yawn.d&&!this.yawned){k='yawn';this.yawned=true;}
      else if(style.antics&&rest>=this.idleNext&&rest<nap-byKey.lie.d-byKey.yawn.d-byKey.knead.d){
         this.trick=(this.trick+1+Math.floor(Math.random()*3))%4;
         k=clips[16+this.trick].key;this.idleNext=rest+6+Math.random()*4;
      }else if(rest>min(4,nap*.28))k='sit';
      if(k!==this.key||(wasPreview&&isPaw(k)))this.play(k,now,isTrick(k)?byKey[k].d:0);
      if(k==='yawn'&&this.yawned)this.end=min(this.end,this.rest+nap-byKey.lie.d);
   }
   let key=this.key, elapsed=now-this.start, t=(elapsed/byKey[key].d)%1;
   if(buttons&&!this.forced&&isPaw(key))t=min(.41,elapsed/byKey[key].d);
   if((key==='walk'||key==='run')&&!this.forced){
      if(before!==key && before!=='run' && before!=='walk')this.stride=0;
      const tempo=key==='run'?clamp(this.speed/950,.87,1.32):clamp(this.speed/360,.65,1.28);
      this.stride=((this.stride||0)+dt*tempo*(.62+.22*buildFor(coat).hz)/byKey[key].d)%1;
      t=this.stride;
   }
   if(key==='wake'&&!this.forced)t=clamp(elapsed/1.35);
   if(key==='lie')t=clamp(elapsed/byKey.lie.d);
   if(carry)t=this.kick;

   if(this.restarted){
      this.restarted=false;
      const p=this.prev,source=this.transition;
      this.blend=null;
      if(p&&(gap<.45||before==='sleep'&&key!=='sleep')){
         const paw=isPaw(key);
         const gait=(key==='run'||key==='walk')&&(before==='run'||before==='walk');
         const duration=drop&&!buttons?contactTime:key==='sit'?.44:isTrick(key)||key==='sleep'||key==='load'?.30:
            before==='roll'||before==='dizzy'?.21:paw?.105:key==='roll'?.12:gait?.14:.18;
         // Let the outgoing gait keep stepping during a speed change. When
         // interrupted mid-blend, start exactly from the last visible pose.
         const running=gait&&!source&&key!==before&&!this.forced;
         const from=running?null:sampledPose(p.key,p.t,p.yaw,p.sign,coat,source,p.carry);
         if(from){
            // Choose the turn once. Re-evaluating shortest arcs each frame
            // can flip the pet 180 degrees halfway through an interruption.
            const shift=tau*Math.round((this.yaw-from.yaw)/tau);
            from.yaw+=shift;from.gaze+=shift;
            from.a=t*tau+delta(t*tau,from.a);
            // On a chord change the pet is already looking forward. Swat
            // from there, without turning the whole body back between paws.
            if(paw)this.yaw=from.yaw;
         }
         const turning=from?abs(this.yaw-from.yaw):0;
         const falling=drop&&!buttons;
         this.blend={gait:running?before:null,start:now,duration:falling?contactTime:max(duration,turning*.075),from,falling};
      }
   }
   let transition=null;
   if(this.blend){
     const v=(now-this.blend.start)/this.blend.duration;
     if(v>=1)this.blend=null;
     else transition={from:this.blend.from,gait:this.blend.gait,amount:sm(0,1,v),
                      fall:this.blend.falling?v*v:undefined};
   }
   this.transition=transition;
   this.prev={key,t,yaw:this.yaw,sign:this.sign,carry};
   const stopT=now-this.stopTime,kickT=now-this.earTime;
   const rebound=buildFor(coat).rebound;
   const land=this.weight*(pulse(contactTime,.20,.21,.298,sinceDrop)-rebound*pulse(.27,.34,.36,settleTime,sinceDrop));
   // Gravity acts on the whole rig, separate from the leg blend. Vertical
   // release velocity bends the path while keeping the same contact instant.
   // Carry a little horizontal momentum, then damp it against the floor.
   const u=clamp(sinceDrop/contactTime),v=clamp((sinceDrop-.245)/.19);
   const air=-this.vy*14*u*(1-u)+rebound*this.weight*18*v*(1-v);
   const settle=1-sm(contactTime,settleTime,sinceDrop);
   const slide=12*this.vx*u*(2-u)*settle;
   const kick=settle*Math.exp(-7*sinceDrop);
   // Eyes lead a turn. The pinnae catch up next, then the tail tip. Decay
   // to the authored idle pose so the idle/sleep renderers can slow down.
   const track=!this.forced&&['idle','sit','walk','run','purr','stretch'].includes(key);
   const amount=track&&moving?clamp(len/dt/240)*(carry?.55:1):0;
   // Solve the three cascaded first-order filters over the same interval.
   // Feeding each final value into the next would shorten the ear and
   // tail delays at low frame rates. Rates are 21, 13 and 8 per second.
   const lag=dt*buildFor(coat).response;
   const eyes=Math.exp(-21*lag),ears=Math.exp(-13*lag),tail=Math.exp(-8*lag);
   const target=amount?amount*dx/len:0;
   const eyeDelta=this.lookX-target,earDelta=this.listen-target;
   const fast=-13/8*eyeDelta,slow=earDelta-fast;
   this.lookX=target+eyeDelta*eyes;
   this.lookY=mix(this.lookY,amount?amount*dy/len:0,1-eyes);
   this.listen=target+fast*eyes+slow*ears;
   this.follow=target+(this.follow-target)*tail+8*(fast*(tail-eyes)/13+slow*(tail-ears)/5);
   const looking=max(abs(this.lookX),abs(this.lookY),abs(this.listen),abs(this.follow))>.008;
   if(key==='purr'&&before!=='purr')this.heartAt=now;
   if(key==='purr'&&now-this.heartBeat>.34)this.heartBeat=now,this.heartAt=now;
   const hearts=now-this.heartAt<1.7?clamp(1-(now-this.heartAt)/1.7):0;
   const motion=carry||looking||sinceDrop<.48||stopT<.54||kickT<.35||abs(this.tailLag)>.005||hearts>.01?{
       lookX:this.lookX,lookY:this.lookY,listen:this.listen,follow:this.follow,
       carry,land,turn:this.tailLag,stop:carry?0:this.impulse*Math.exp(-8*stopT)*sin(stopT*22),
       earKick:Math.exp(-9*kickT)*sin(kickT*32),edgeX:this.edgeX,edgeY:this.edgeY,
       edgeKick:this.kickX*kick,edgeKickY:this.kickY*kick,edgePhase:settle?sin(22*sinceDrop):0,
       air,slide,settle,hearts
   }:null;
   // Defer clicks until release, so the press that starts a drag is silent.
   // A drop has a single reply at contact, never a second mouse-up call.
   const tap=!silentRelease&&!buttons&&!drop&&!doubleTap&&(down||released&&isPaw(before));
   const call=playSound&&(manual>=0||now>=this.voiceReady);
   let cue=call?Cue.call:pickup?Cue.lift:reply&&sinceDrop<.36?Cue.land:
           key==='purr'&&before!==key?Cue.pet:tap&&now>=this.nextTap?Cue.tap:Cue.none;
   if(cue&&cue!==Cue.call&&now<this.voiceReady&&!(cue===Cue.land&&paired))cue=Cue.none;
   if(cue){
      this.voiceReady=now+[0,.80,.9,.36,.49,.54][cue];
      this.liftSound=cue===Cue.lift?now:-1;
      if(cue===Cue.tap)this.nextTap=now+.86;
   }
   return {...this.prev,motion,transition,drag:this.drag,cue,sound:playSound,moving:now-this.moved<.12};
 }
}
// Keep the yarn off the leading paw, even at the shortest follow setting.
// In native views the yarn's centre must remain at the actual cursor.
function gripOffset(facing,distance){
 const extra=(distance-100)/100;
 return [-Math.sign(facing)*(.48+.17*extra),-.31-.10*extra];
}
function yarn(angle){
 const add=(arr,c,w,p)=>arr.push(c,1,w,p.length,...p),dot=(arr,p,r,c)=>add(arr,c,0,[4,...p,r,r]);
 const cmd=[];
 dot(cmd,[0,0],16,cream);dot(cmd,[0,0],14,0xe08c1e);dot(cmd,[0,-.6],13.4,0xffbf3f);
 function y(x,z){return [x*cos(angle)-z*sin(angle),x*sin(angle)+z*cos(angle)]}
 for(let i=-2;i<=2;i++){
    let d=i*4.3,l=sqrt(164-d*d);
    add(cmd,0xd78a1b,1.1,[0,...y(-l,d),2,...y(-l/2,d-4),...y(l/2,d-4),...y(l,d)]);
 }
 for(let i=-1;i<=1;i++){
    let d=i*3.1;
    let p=[0,...y(d-2,-12),2,...y(d+3,-6),...y(d+3,6),...y(d-2,12)];
    add(cmd,0xffcb59,3.4,p);add(cmd,0xdb8d25,.98,p);
 }
 return cmd;
}
function solidBounds(commands){
 let minX=0,maxX=0,minY=0,maxY=0,found=false;
 const expand=(x,y,pad)=>{
   if(!found){minX=x-pad;maxX=x+pad;minY=y-pad;maxY=y+pad;found=true;return;}
   if(x-pad<minX)minX=x-pad;
   if(x+pad>maxX)maxX=x+pad;
   if(y-pad<minY)minY=y-pad;
   if(y+pad>maxY)maxY=y+pad;
 };
 for(let i=0;i<commands.length;){
   const alpha=commands[i+1],w=commands[i+2],end=i+4+commands[i+3];
   i+=4;
   if(alpha<=.5){i=end;continue;}
   const pad=w*.5;
   while(i<end){
     const op=commands[i++];
     if(op===3)continue;
     if(op===2){
       expand(commands[i],commands[i+1],pad);
       expand(commands[i+2],commands[i+3],pad);
       expand(commands[i+4],commands[i+5],pad);
       i+=6;
     }else if(op===4){
       const x=commands[i++],y=commands[i++],rx=commands[i++],ry=commands[i++];
       expand(x-rx,y-ry,pad);expand(x+rx,y+ry,pad);
     }else{
       expand(commands[i++],commands[i++],pad);
     }
   }
 }
 return found?[minX,maxX,minY,maxY]:[-48,48,-48,45];
}
// Use actual strokes for the visible body on both surfaces. Recoil moves
// inward from the constrained position, even when the pointer is in a corner.
function boundedCenter(x,y,w,h,scale,data,motion){
 const phase=motion?.edgePhase||0;
 const kickX=(motion?.edgeKick||0)*phase,kickY=(motion?.edgeKickY||0)*phase;
 x-=kickX*scale*13;y-=kickY*scale*13;
 if(min(x,w-x,y,h-y)>scale*80+2)return [x,y];
 const [x0,x1,y0,y1]=solidBounds(data);
 const axis=(p,span,lo,hi,k,base)=>{
    const a=max(48*scale,-lo*scale+1.5),b=span-max(base*scale,hi*scale+1.5);
    if(a>b)return (a+b)*.5;
    const inset=min(b-a,13*scale*abs(k));
    return clamp(p,a+(k<0?inset:0),b-(k>0?inset:0));
 };
 return [axis(x,w,x0,x1,kickX,48),axis(y,h,y0,y1,kickY,45.12)];
}
let live=new Player();
// Return a packed command buffer. The cursor hotspot is always (0,0), independent of tracking.
function nativeFrame(now,x,y,buttons,down,scroll,volume,nap,size,coat,left,top,right,bottom,manual,system,options){
 configure(options);
 // Separate a discontinuous display warp from a real swipe across a seam.
 // Preserve a live grip, without adding thousands of points to its velocity.
 const sx=x-left,sy=y-top;
 if(live.screenX!==undefined&&(abs(sx-live.screenX)>1||abs(sy-live.screenY)>1)&&
    max(abs(x-live.x),abs(y-live.y))>800){
    // A sleeping pet still needs a small real motion signal to wake.
    live.x=x-(live.key==='sleep'||live.key==='lie'?1:0);live.y=y;
    live.pressX=live.pressY=undefined;
    live.speed=live.lastSpeed=live.vx=live.vy=live.edgeX=live.edgeY=0;
    live.turns=[];live.stroke=0;live.circle.clear();live.fling=0;
    live.tapStart=null;live.lastClick=-20;
 }
 live.screenX=sx;live.screenY=sy;
 const s=live.update(now,x,y,buttons,down,scroll,volume,nap,manual,coat,false,
                     {left,top,right,bottom});
 const [offsetX,offsetY]=live.followOffset(now,s,size);
 let data=draw(s.key,s.t,s.yaw,coat,false,s.sign,s.transition,s.motion);
 const [cx,cy]=boundedCenter(left+offsetX,top+offsetY,left+right,top+bottom,size/96,data,s.motion);
 const ox=cx-left,oy=cy-top;
 let toy=s.drag?yarn(live.travel/36):[];
 let slow=(!s.motion&&!s.transition&&!s.moving&&!buttons&&['idle','sit','sleep'].includes(s.key));
 const packed=new Float64Array(6+data.length+toy.length);
 packed.set([ox,oy,s.cue,slow?(s.key==='sleep'&&!live.forced?2:1):0,byKey[s.key].id,data.length]);
 packed.set(data,6);
 if(toy.length)packed.set(toy,6+data.length);
 return packed;
}
root.Mochi={configure,clips,byKey,coats,pose,paint,draw,hex,Player,yarn,gripOffset,boundedCenter,Cue,isReply,voiceMix,voiceWave};
root.voiceWave=voiceWave;
root.voiceMix=voiceMix;
root.nativeFrame=nativeFrame;
root.restFrame=(t,coat)=>{
 const commands=draw('sleep',t,live.yaw,coat);
 return new Float64Array([0,0,0,2,6,commands.length,...commands]);
};
root.resetPlayer=()=>{live=new Player()};
root.restState=()=>JSON.stringify({yaw:live.yaw,x:live.x,y:live.y,rest:live.rest,offX:live.offX,offY:live.offY,start:live.start,last:live.last});
root.restoreRest=state=>{
 const prev=JSON.parse(state);
 live=Object.assign(new Player(),prev);
 live.aim=live.yaw;live.key='sleep';
 live.prev={key:'sleep',yaw:live.yaw,t:0,sign:1};
};
})(globalThis);
