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
const isTrick=k=>['groom','scratch','yawn','knead'].includes(k);
const pi=Math.PI,tau=pi*2,{cos,sin,abs,max,min,sqrt,atan2,hypot}=Math;
const clamp=(v,a=0,b=1)=>min(b,max(a,v)),mix=(a,b,t)=>a+(b-a)*t,sm=(a,b,t)=>{t=clamp((t-a)/(b-a));return t*t*(3-2*t)},
pulse=(a,b,c,d,t)=>sm(a,b,t)*(1-sm(c,d,t)),delta=(a,b)=>atan2(sin(b-a),cos(b-a));
const vadd=(a,b)=>a.map((x,i)=>x+b[i]),lerp=(a,b,t)=>a.map((x,i)=>mix(x,b[i],t));
const ink=0x26212b,gold=0xffb72b,cream=0xfffdf7,rose=0xff7569;
function faceVisible(a){return cos(a) > -.25}
function pose(key,t,yaw,sign=1,coat=0){
 const corgi=coat===9,bunny=coat===10,ham=coat===11;
 const low=corgi?5.8:ham?7.8:bunny?4:0;
 const a=t*tau, beat=sin(a), bob=sin(2*a), run=key==='run', gait=run||key==='walk';
 const fall=key==='dizzy', roll=key==='roll', purr=key==='purr', waking=key==='wake';
 let lie=key==='lie'?sm(.05,.72,t):key==='sleep'?1:waking?1-sm(.2,.58,t):0;
 let sit=(key==='load'||key==='sit')?1:key==='lie'?1-lie:waking?pulse(.31,.54,.66,.91,t):0;
 let trick=isTrick(key)?pulse(.01,.2,.81,.99,t):0;
 let groom=key==='groom'?trick:0,scratch=key==='scratch'?trick:0,yawn=key==='yawn'?pulse(.09,.44,.63,.94,t):0,knead=key==='knead'?trick:0;
 sit=max(sit,groom,scratch,yawn);
 let stretch=key==='stretch'?pulse(0,.34,.68,1,t):0;
 let pa= ['left','right','both'].includes(key)?pulse(0,.26,.51,1,t):0;
 let yell=key==='meow'?pulse(.025,.23,.57,.95,t):0;
 let tum=fall?pulse(.27,.4,.79,.98,t):0, curl=roll?pulse(0,.19,.81,1,t):0;
 let joy=purr?pulse(.02,.15,.79,.99,t):0;
 let spin=fall?sm(.04,.4,t):purr?sm(.24,.78,t):0;
 // One extended flight and a shorter gathered flight per stride.
 const flight=u=>sin(pi*clamp(u))**2;
 let bounce=run?(bunny?11:ham?3:corgi?4:6)*flight((t-.78+(t<.2?1:0))/.25)+2*flight((t-.33)/.13):gait?1.2*(1-cos(2*a)):fall?11*pulse(.18,.26,.27,.38,t):roll?9*sin(pi*t)**2:0;
 let breath=beat*(key==='sleep'?1.1:.74);
 let headTilt=(key==='idle'||sit)?.095*beat:0;
 let flip=roll?sign*tau*(.35*t+.65*sm(.04,.96,t)):fall?-1.57*tum+.13*sin(a*5)*tum:0;
 yaw+=spin*tau*sign;
 if(trick)yaw+=delta(yaw,-.3)*trick*.9;
 let neckTurn=(gait?.06*beat:(key==='idle'||sit)?.22*sin(a):0)+joy*.19*sin(a*5);
 let gaze=yaw+neckTurn;
 if(pa){gaze+=delta(gaze,0)*pa*.94;yaw+=delta(yaw,0)*pa*.95;}
 if(tum){gaze+=delta(gaze,0)*tum;yaw+=delta(yaw,-1.05)*tum;}
 headTilt+=sin(8*a)*joy*.13 + sin(5*a)*tum*.16 + (key==='right'?1:-1)*pa*.1 + lie*-.13;
 headTilt+=groom*(-.27+.12*sin(3*a))+scratch*(.26+.09*sin(7*a))+knead*.1*sin(3*a)-yawn*.12;
 let hip=[0,27+breath-sit*13-lie*14+stretch*6-5*curl, -16+sit*4+lie*4+curl*7];
 let chest=[0,29+breath-sit-lie*16-stretch*16+pa*5+yell*3,14-sit*12-lie*4+stretch*2-curl*5];
 const standing=(1-lie)*(1-sit)*(1-tum)*(1-curl);
 const reach=(corgi?3:ham?-5:bunny?-2:0)*standing;
 hip[2]-=reach;chest[2]+=reach;
 hip[1]-=low*standing;chest[1]-=low*standing;
 if(run){
   const pitch=sin(a+.45);
   hip[1]+=pitch*3;chest[1]-=pitch*3;
   hip[2]-=cos(a*2)*1.7;chest[2]+=cos(a*2)*1.7;
 }
 let head=[sin(a*6)*joy*1.35,49+breath*1.4+sit*2-lie*30-stretch*25+pa*6+yell*8-15*curl,22-sit*15+lie-stretch*1.5+curl*1.5];
 head[1]-=low*standing;head[2]+=reach;
 if(run){
   head[1]-=5+sin(a+.1)*2.6;head[2]+=5+cos(a*2-.4)*1.6;
   headTilt+=sin(a)*.054;
 }else if(gait){head[1]+=1.4*cos(a*2)-1;head[2]+=2;}
 if(waking) head[1]+=pulse(.05,.22,.26,.55,t)*6;
 head[1]+=yawn*6-groom*(5+2*sin(3*a))-scratch*4-knead*(9+1.6*cos(6*a));
 head[0]+=-groom*3+scratch*4+knead*1.7*sin(3*a);
 chest[1]-=knead*5;chest[0]+=knead*2.7*sin(3*a);
 let blink= (key==='sleep'||key==='lie')?sm(.55,.89,t)*(key==='lie'?1:0)+(key==='sleep'?1:0):waking?1-sm(.06,.29,t):pulse(.718,.746,.764,.793,t);
 blink=max(blink,trick,joy,yell,stretch,roll?curl:0);
 let legs=[];
 for(const front of [false,true]) for(const side of [-1,1]){
   let root=vadd(front?chest:hip,[side*7,0,0]);
   const phase=a+(side<0?pi:0)+(front?0:pi);
   let swing=gait?sin(phase)*8:0;
   let lift=gait?max(0,cos(phase))*6:0;
   if(run){
     // Loaded paw sweeps backwards on the ground. Fold on recovery and
     // extend before landing. Stagger left/right landings except in a hop.
     const u=(t+1-(front?0:.44)-side*(bunny?0:.042))%1;
     const v=clamp((u-.295)/.705), stride=ham?6:corgi?9:bunny?10:12;
     // Keep the foot moving back through touchdown and toe-off.
     swing=stride*(u<.295?1-2*u/.295:-cos(pi*v)-.53*sin(tau*v));
     lift=(ham?5:corgi?7:10)*sin(pi*v)**2;
   }
   let end=[side*(8.3+sit*(front?-1:2)),5.5+lift,(front?16+reach:-14-reach)+swing];
   if(front)end[2]+=-sit*11+lie*9+stretch*22;
   else end[2]+=sit*8-lie-stretch*6;
   const active=front&&(key==='both'||(side<0?key==='left':key==='right'));
   if(active)end=lerp(end,[side*34,48+(key==='both'?4:1),33],pa);
   else if(front)end=lerp(end,[side*13,6,20],pa);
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
   if(cleaning)mid=lerp(mid,front?[-17,21,20]:[22,22,-2],cleaning);
   legs.push({root,mid,end,front,side,pad:active?pa:0,cleaning});
 }
 // An articulated chain. Each segment follows the bend with a phase delay.
 const tail=[vadd(hip,[0,3,-7])];
 let floor=max(sit,lie,tum);
 for(let i=1;i<=12;i++){
    let u=i/12;
    let bend=.34+1.22*sm(0,.68,u)+.46*sin(a-u*4)*u;
    if(gait)bend-=.47+.19*sin(a-u*3);
    bend=mix(bend,-.91+.99*sm(.1,.73,u),floor);
    bend=mix(bend,1.3+3.6*u,curl);
    let side=.15+.51*sin(a-u*2)*u+floor*(1.35-u*.17);
    let prev=tail[i-1],len=3.98;
    if(coat===8){len=2.65;bend=.22+u*5.15;side=.48+.22*sin(a);}
    if(corgi||bunny||ham){len=ham?.61:1.25;bend=.32+.28*sin(a);side=.42*sin(a*2);}
    if(coat>=12){
      len=coat===13?2.64:2.98;side+=.23*sin(a-2*u);
      bend=mix(bend,.15+.75*sin(u*2.5)+.3*sin(a-u*3),1-floor);
      if(coat===13)bend-=.46*(1-floor);
    }
    let next=vadd(prev,[len*cos(bend)*sin(side),len*sin(bend),-len*cos(bend)*cos(side)]);
    next[1]=max(4,next[1]); tail.push(next);
 }
 return {key,t,a,head,headTilt,hip,chest,legs,tail,gaze,yaw,blink,flip,joy,pa,yell,tum,bounce,lie,stretch,curl,yawn,groom,knead,scratch};
}
// Commands: RGB, opacity, stroke width (0 = solid), path length, path.
// 0 move, 1 line, 2 cubic, 3 close, 4 ellipse. Coordinates use a 128-unit square.
function draw(key,t,yaw=-.78,coat=0,bones=false,sign=1,transition=null,motion=null){
 const dog=coat===8||coat===9, bunny=coat===10, ham=coat===11, fox=coat===12, panda=coat===13;
 const m=pose(key,t,yaw,sign,coat);
 if(transition){
   const prior=transition.prev;
   const old=coat>=8&&prior?pose(prior.key,prior.t,prior.yaw,prior.sign,coat):transition.from;
   const q=transition.amount;
   for(let k of ['head','chest','hip'])m[k]=lerp(old[k],m[k],q);
   for(let k of ['headTilt','bounce','lie','blink','curl'])m[k]=mix(old[k],m[k],q);
   m.legs.forEach((leg,i)=>{for(let k of ['root','mid','end'])leg[k]=lerp(old.legs[i][k],leg[k],q)});
   m.tail=m.tail.map((p,i)=>lerp(old.tail[i],p,q));
 }
 if(motion){
    const {turn,stop,earKick}=motion;
    m.headTilt+=turn*.08+stop*.07;
    m.head[1]-=stop*3.4;m.chest[1]-=stop*2.1;m.hip[1]+=stop*.85;
    m.head[2]+=stop*2.6;m.earKick=earKick;
    // Propagate turn inertia along the chain while preserving bone length.
    let orig=m.tail[0];
    for(let i=1;i<m.tail.length;i++){
        let p=m.tail[i],dx=p[0]-orig[0],dz=p[2]-orig[2],u=i/12;
        let q=turn*u*.84,old=m.tail[i-1],lift=stop*u*.85;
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
 const spin=(x,y)=>[x*cf-y*sf,x*sf+y*cf-bounce+tum*12+curl*5];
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
 ground([0,32+curl*1.5],32+abs(sy)*8-bounce*.55,8+abs(cy)*7,.115-bounce*.003);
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
    const twitch=sin(a*3+s)*1.4+sin(a*5+s)*joy*3+(m.earKick||0)*(s===1?3.6:1.5)+3*sm(.02,.06,t)*(1-sm(.06,.12,t))*(s===1?1:0);
    const x=s*(11+3*abs(face))-sx*3;
    const high= (fox?-31+4*tum:coat===9?-30+3*tum:coat===8?-25:-28)+lie*4+sx*s*3+twitch;
    const tip=x+s*(2.4+lie*5+joy*2);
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
         const p=F(s*14-sx*3,-13+sin(2*a+s)*.9);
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
        const fl=sin(a*2-.65+s*.28)*(key==='run'?4:1.25);
        const root=F(s*13,-11),mid=F(s*21-sx*5,-6),end=F(s*(23+fl*.6)-sx*10,14+fl-6*lie);
        if((s*sx>.36)!==behind)continue;
        bone(root,mid,end);
        const path=[0,...root,2,...F(s*19,-16),...mid,...end];
        shape(buf,shade,path,11);add(buf,0xffdccc,9,path);
        stroke(buf,0xf9a8ae,3.9,F(s*21-sx*6,-2),end);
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
         dot(buf,F(ex+.42*sx,ey),2.28*width,0x12121b,ry*.85);
         dot(buf,F(ex-.95*width,ey-ry*.44),1.04*width,cream,1.04*(1-blink));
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
 function zzz(x,y,k){const path=line([x-k,y-k*.75],[x+k*.8,y-k*1.15],[x-k*.65,y+k],[x+k,y+k*.65]);add(effects,cream,3.1,path);add(effects,ink,1.5,path)}
 if(key==='sleep'||(key==='lie'&&t>.78))for(let i=0;i<2;i++){
   let u=(t+i/2)%1;
   zzz(H[0]+14+u*9+2*sin(tau*u),H[1]-24-21*u,1.5+2.4*sin(pi*u));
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

// Live input is separate from clip sampling. Time units = seconds, pointer positions = points.
// DOM buttons and macOS button masks both use 1 left, 2 right, 4 middle here.
class Player{
 constructor(){
    this.x=0;this.y=0;this.yaw=-.76;this.aim=this.yaw;this.last=-1;
    this.press=0;this.moved=-10;this.start=0;this.key='idle';this.end=0;this.sign=1;
    this.turns=[];this.cool=0;this.speed=0;this.dx=0;this.dy=0;this.volumeAt=-2;this.idleNext=6+Math.random()*2;this.trick=-1;
    this.tailLag=0;this.stopTime=-20;this.earTime=-20;this.impulse=0;
 }
 play(key,now,hold=byKey[key].d,sign=1){
   this.start=now;this.key=key;this.end=now+hold;this.sign=sign;this.cycles=1;
 }
 update(now,x,y,buttons,click,wheel,volume,nap=25,manual=-1){
   if(this.last<0){this.last=this.rest=now;this.x=x;this.y=y;this.start=now;}
   let dt=clamp(now-this.last,.001,.09),dx=x-this.x,dy=y-this.y,len=hypot(dx,dy),before=this.key;
   this.last=now;this.x=x;this.y=y;
   let moving=len>.25,sensitivity=style.sensitivity/100;
   if(!moving&&now-this.moved<.12&&this.speed>220&&this.stopTime<this.moved){
      this.stopTime=now;this.impulse=clamp(this.speed/1300);
   }
   if(moving||click||wheel||volume){this.idleNext=6+Math.random()*2}
   if(moving&&isTrick(before)&&!this.forced)this.end=now;
   this.speed=mix(this.speed,len/dt*sensitivity,1-Math.exp(-dt*15));
   const prevPress=this.press;
   let down=click|(buttons&~prevPress);
   const released=prevPress&&!buttons;
   const partialRelease=(prevPress&~buttons)!==0&&buttons!==0;
   this.press=buttons;
   if(moving||down||wheel||volume||buttons)this.rest=now;
   if(released&&['left','right','both'].includes(before)){
      const d=byKey[before].d;
      this.start=Math.max(this.start,now-.41*d);this.end=this.start+d;
   }
   const wasDrag=this.drag;
   if(down||released||!(buttons&1)){this.travel=0;this.drag=false;}
   if(moving){
      this.moved=now;
      if((buttons&1)&&!down)this.travel=(this.travel||0)+len;
      if(this.travel>9&&(buttons&1))this.drag=true;
      this.aim=atan2(dx,dy);
      // Detect reversals of sustained strokes instead of interpreting a fast swipe as shaking.
      let ux=dx/len,uy=dy/len;
      if(len/dt*sensitivity>125){
        if(this.dx*ux+this.dy*uy<-.42 && this.stroke>10){
          this.turns.push([now,min(this.stroke,280)]);this.stroke=0;
        }
        this.stroke=(this.stroke||0)+len;
        this.dx=ux;this.dy=uy;
      }
   }
   if(now-this.moved>.14)this.stroke=0;
   this.turns=this.turns.filter(p=>now-p[0]<.64);
   let power=this.turns.reduce((n,p)=>n+p[1],0)*sensitivity;
   if(!moving&&now-this.moved>.64&&Math.cos(this.aim)<.28&&this.key!=='roll'){
      this.aim=Math.sin(this.aim)<0?-.86:.86;
   }
   const previousYaw=this.yaw;
   this.yaw+=delta(this.yaw,this.aim)*(1-Math.exp(-dt*(now-this.moved>.64?4.5:15)));
   this.tailLag=clamp(this.tailLag*Math.exp(-dt*5.6)+delta(previousYaw,this.yaw)*.69,-1.35,1.35);
   if(down||volume||abs(this.tailLag)>.95)this.earTime=now;
   let playSound=false;
   const wantVolume=volume&&now-this.volumeAt>.27;
   let asleep=['lie','sleep'].includes(before);
   if(manual>=0&&clips[manual]){
      let k=clips[manual].key;
      this.play(k,now);this.rest=now;this.aim=this.yaw=-.72;
      playSound=k==='meow';this.forced=true;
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
   }else if(partialRelease&&!this.drag&&(wasDrag||['left','right','both'].includes(before))){
      this.play(buttons&4||(buttons&3)===3?'both':buttons&1?'left':'right',now);
      this.forced=false;
      if(wantVolume){this.volumeAt=now;playSound=true;}
   }else if(wantVolume&&!this.drag){
      this.volumeAt=now;this.play('meow',now);this.aim=sin(this.aim)<0?-.62:.62;playSound=true;this.forced=false;
   }else if(!buttons&&this.turns.length>=3&&power>=290&&now>=this.cool&&this.key!=='dizzy'){
      this.play('dizzy',now);this.cool=now+3.7;this.turns=[];this.forced=false;
   }else if(!buttons&&this.turns.length>=3&&power>=36&&now>=this.cool&&this.key!=='purr'&&this.key!=='dizzy'){
      this.play('purr',now);this.forced=false;
   }else if(asleep&&moving){this.play('wake',now,1.35);this.forced=false;}
   else if(this.drag&&!this.forced&&this.key!=='meow'){
      if(this.key!=='stretch')this.play('stretch',now,.1);
      this.end=now+.09;
      if(wantVolume){this.volumeAt=now;playSound=true;}
   }else if(now>=this.end){
      this.forced=false;
      let rest=now-this.rest,k='idle';
      if(buttons)k=buttons&4||(buttons&3)===3?'both':buttons&1?'left':'right';
      else if(now-this.moved<.1)k=this.speed>(this.key==='run'?550:800)?'run':'walk';
      else if(rest>=nap)k='sleep';
      else if(rest>=nap-2.1)k='lie';
      else if(style.antics&&rest>=this.idleNext&&rest<nap-5.6){
         this.trick=(this.trick+1+Math.floor(Math.random()*3))%4;
         k=clips[16+this.trick].key;this.idleNext=rest+6+Math.random()*4;
      }else if(rest>min(4,nap*.28))k='sit';
      if(k!==this.key)this.play(k,now,isTrick(k)?byKey[k].d:0);
   }
   let key=this.key, elapsed=now-this.start, t=(elapsed/byKey[key].d)%1;
   if((buttons||this.drag)&&!this.forced&&['left','right','both','stretch'].includes(key))t=min(.41,elapsed/byKey[key].d);
   if((key==='walk'||key==='run')&&!this.forced){
      if(before!==key && before!=='run' && before!=='walk')this.stride=0;
      const tempo=key==='run'?clamp(this.speed/950,.87,1.32):clamp(this.speed/360,.65,1.28);
      this.stride=((this.stride||0)+dt*tempo/byKey[key].d)%1;
      t=this.stride;
   }
   if(key==='wake'&&!this.forced)t=clamp(elapsed/1.35);
   if(key==='lie')t=clamp(elapsed/byKey.lie.d);
   if(this.drag&&key==='stretch')t=min(.42,.22+elapsed/2);

   if(key!==before){
      this.blend=null;
      const duration=key==='sit'?.46:isTrick(key)?.35:['idle','walk','run','wake','stretch'].includes(key)?.19:0;
      if(this.prev&&duration&&!this.forced){
        const p=this.prev;
        this.blend={prev:p,from:pose(p.key,p.t,p.yaw,p.sign),start:now,duration};
      }
   }
   let transition=null;
   if(this.blend){
     const v=(now-this.blend.start)/this.blend.duration;
     if(v>=1)this.blend=null;
     else transition={prev:this.blend.prev,from:this.blend.from,amount:sm(0,1,v)};
   }
   this.prev={key,t,yaw:this.yaw,sign:this.sign};
   const stopT=now-this.stopTime,kickT=now-this.earTime;
   const motion=stopT<.54||kickT<.35||abs(this.tailLag)>.005?{
       turn:this.tailLag,stop:-this.impulse*Math.exp(-8*stopT)*sin(stopT*22),
       earKick:Math.exp(-9*kickT)*sin(kickT*32)
   }:null;
   return {...this.prev,motion,transition,drag:this.drag,sound:playSound,moving:now-this.moved<.12};
 }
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
let live=new Player();
// Return a packed command buffer. The cursor hotspot is always (0,0), independent of tracking.
function nativeFrame(now,x,y,buttons,down,scroll,volume,nap,size,coat,left,top,right,bottom,manual,system,options){
 configure(options);
 const s=live.update(now,x,y,buttons,down,scroll,volume,nap,manual);
 const step=clamp(now-(live.at||now),.007,.08);live.at=now;
 const reach=size*(s.drag?.55:.53)*style.distance/100;
 let tx=-sin(s.yaw)*reach,ty=-cos(s.yaw)*reach*.68+size*.115;
 let q=1-Math.exp(-step*(11+.06*style.sensitivity));
 live.offX=mix(live.offX??tx,tx,q);live.offY=mix(live.offY??ty,ty,q);
 let data=draw(s.key,s.t,s.yaw,coat,false,s.sign,s.transition,s.motion);
 const edgeMargin=size*(.75+.65*max(1,style.distance/100));
 let ox=live.offX,oy=live.offY;
 if(left<edgeMargin||right<edgeMargin||top<edgeMargin||bottom<edgeMargin){
   const [bMinX,bMaxX,bMinY,bMaxY]=solidBounds(data);
   const sc=size/96;
   const padL=max(size*.50,-bMinX*sc+1.5),padR=max(size*.50,bMaxX*sc+1.5);
   const padT=max(size*.50,-bMinY*sc+1.5),padB=max(size*.47,bMaxY*sc+1.5);
   const minOx=-left+padL,maxOx=right-padR;
   const minOy=-top+padT,maxOy=bottom-padB;
   ox=minOx<=maxOx?clamp(live.offX,minOx,maxOx):(minOx+maxOx)*.5;
   oy=minOy<=maxOy?clamp(live.offY,minOy,maxOy):(minOy+maxOy)*.5;
 }
 let toy=s.drag?yarn(live.travel/36):[];
 let slow=(!s.motion&&!s.transition&&!s.moving&&!buttons&&['idle','sit','sleep'].includes(s.key));
 const packed=new Float64Array(6+data.length+toy.length);
 packed.set([ox,oy,s.sound?1:0,slow?(s.key==='sleep'&&!live.forced?2:1):0,byKey[s.key].id,data.length]);
 packed.set(data,6);
 if(toy.length)packed.set(toy,6+data.length);
 return packed;
}
root.Mochi={configure,clips,byKey,coats,pose,paint,draw,hex,Player,yarn};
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
