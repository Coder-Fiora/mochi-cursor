'use strict';
const $=id=>document.getElementById(id);
const {clips,byKey,coats,paint,draw,hex,Player,yarn}=Mochi;
const native=window.webkit?.messageHandlers?.pet;
const tau=Math.PI*2,clamp=(x,l,h)=>Math.min(h,Math.max(l,x));
const clock=()=>performance.now()/1000;
const icons={
 pointer:'<path d="M5 3l15 9-7 1.5-3.5 6.5z"/><path d="m13 14 6 6"/>',
 film:'<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M8 4v16m8-16v16M3 9h5m8 0h5M3 15h5m8 0h5"/>',
 sound:'<path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor"/><path d="M16 8q4 4 0 8M19 5q7 7 0 14"/>',
 mute:'<path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor"/><path d="m16 10 5 5m0-5-5 5"/>',
 sliders:'<path d="M3 7h4m5 0h9M3 17h9m5 0h4"/><circle cx="9.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/>',
 bone:'<path d="M9 6.5a3 3 0 1 0-5 2.2 3 3 0 1 0 3.3 5L14 7a3 3 0 1 0 4.7-3.4A3 3 0 1 0 14 3L9 8Z" transform="translate(1 3) rotate(-6 12 12)"/>',
 orbit:'<path d="M10 7C0 8 0 16 10 17m4 0c10-1 10-9 0-10M7 14l3 3-3 3M17 4l-3 3 3 3"/><circle cx="12" cy="12" r="1"/>',
 prev:'<path d="M5 5v14m13-14L8 12l10 7z" fill="currentColor"/>',
 next:'<path d="M19 5v14M6 5l10 7-10 7z" fill="currentColor"/>',
 pause:'<path d="M8 5v14m8-14v14" stroke-width="4"/>',
 play:'<path d="M6 4v16l13-8z" fill="currentColor"/>',
 download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
 close:'<path d="m6 6 12 12M18 6 6 18"/>'
};
const icon=k=>'<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linejoin="round" stroke-linecap="round">'+icons[k]+'</svg>';
document.querySelectorAll('[data-icon]').forEach(i=>i.innerHTML=icon(i.dataset.icon));
function catFace(i){
 const [,fur,shade,dark,ear,eye]=coats[i].map((c,k)=>k?hex(c):c);
 return '<svg viewBox="0 0 44 44" fill="'+fur+'" xmlns="http://www.w3.org/2000/svg"><path stroke="'+(i===2?'#c4b7a2':shade)+'" stroke-width="1.4" d="M4 22 5 6Q5 2 9 5L16 12Q22 10 28 12L35 5Q39 2 39 6L40 22Q45 40 22 40Q-1 40 4 22Z"/><path fill="'+ear+'" d="M8 10l4 4-4 2zm28 0-4 4 4 2z"/>'+[14,30].map(x=>'<ellipse cx="'+x+'" cy="25" rx="4.6" ry="5.2" fill="'+eye+'"/><ellipse cx="'+x+'" cy="25" rx="2.45" ry="3.6" fill="#19181b"/><circle cx="'+(x-1)+'" cy="23.4" r="1.05" fill="white"/>').join('')+'<path d="M20 28h4l-2 2.2z" stroke="'+ear+'" stroke-linejoin="round" fill="'+ear+'"/></svg>';
}
$('logo').innerHTML=catFace(0);
const defaults={sound:true,coat:0,size:68,nap:25,arrow:false,paused:false,iris:0,pattern:0,band:0,accessory:0,voiceID:0,sensitivity:100,distance:100,purr:true,antics:true,fullscreen:true,energy:false};
const catSounds=['MEOW_WAV','CHIRP_WAV','SOFT_WAV','PURR_WAV'];
// Same order as the six non-cat entries in Mochi.coats. Call and gentle response.
const petSounds=[
 ['SHIBA_WAV','SHIBA_REPLY_WAV'],
 ['CORGI_WAV','CORGI_REPLY_WAV'],
 ['BUNNY_WAV','BUNNY_REPLY_WAV'],
 ['HAMSTER_WAV','HAMSTER_REPLY_WAV'],
 ['FOX_WAV','FOX_REPLY_WAV'],
 ['PANDA_WAV','PANDA_REPLY_WAV']
];
let currentSound=null,voiceCoat=-1;
const validSizes=[44,56,68,88,114,142],validNaps=[8,15,25,60,180];
function sanitizePrefs(raw,base=defaults){
 const out={...base};
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return out;
 const intIn=(k,lo,hi)=>{const v=raw[k];if(typeof v==='number'&&Number.isInteger(v)&&v>=lo&&v<=hi)out[k]=v;};
 const numRange=(k,lo,hi)=>{const v=raw[k];if(typeof v==='number'&&Number.isFinite(v)&&v>=lo&&v<=hi)out[k]=Math.round(v);};
 const oneOf=(k,list)=>{const v=raw[k];if(typeof v==='number'&&Number.isFinite(v)&&list.includes(v))out[k]=v;};
 oneOf('size',validSizes);oneOf('nap',validNaps);
 intIn('coat',0,coats.length-1);intIn('iris',0,5);intIn('pattern',0,5);
 intIn('band',0,5);intIn('accessory',0,4);intIn('voiceID',0,3);
 numRange('sensitivity',50,160);numRange('distance',50,160);
 for(const k of ['sound','arrow','paused','purr','antics','fullscreen','energy','login']){
   if(typeof raw[k]==='boolean')out[k]=raw[k];
 }
 return out;
}
let opts={...defaults},tab='play',player=new Player(),noticeTimer;
if(!native)try{
 const parsed=JSON.parse(localStorage.getItem('mochi.settings.v1'));
 opts=sanitizePrefs(parsed,defaults);
}catch{}
function button(parent,text,fn,title=text){
 const b=document.createElement('button');b.title=title;b.textContent=text;b.onclick=fn;parent.append(b);return b;
}
function mark(b,val){b.setAttribute('aria-pressed',String(!!val))}
function notice(s){$('notice').hidden=false;$('notice').textContent=s;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('notice').hidden=true,2300)}
const heads=coats.slice(0,4).map(([name],coat)=>{
 const b=button($('coats'),'',()=>commit({coat}),name);b.setAttribute('aria-label',name);b.innerHTML=catFace(coat);return b;
});
function commit(o){
 const next=sanitizePrefs(o,opts);
 const patch={};
 for(const k of Object.keys(o||{}))if(k in next)patch[k]=next[k];
 if(native&&Object.keys(patch).length)native.postMessage(patch);
 opts=next;
 if(!native)try{localStorage.setItem('mochi.settings.v1',JSON.stringify(opts))}catch{}
 updatePrefs();
}
const portraits=coats.map(([name],coat)=>{
 const b=button($('portraits'),name,()=>commit({coat}),name);
 const cv=document.createElement('canvas');cv.width=cv.height=145;b.prepend(cv);return b;
});
function swatches(id,key,names,colors){
 return names.map((name,i)=>{
   const b=button($(id),'',()=>commit({[key]:i}),name);b.setAttribute('aria-label',name);
   b.style.background=colors[i];return b;
 });
}
const rainbow='conic-gradient(#f99,#fd6,#9ec,#80b4ff,#da94ee,#f99)';
const eyes=swatches('eyes','iris',['默认','琥珀','薄荷','湖蓝','紫藤','栗色'],[rainbow,'#ffbf38','#88ddac','#80c8ff','#ba9cff','#964e34']);
const bands=swatches('bands','band',['默认','番茄','松绿','海蓝','丁香','蜂蜜'],[rainbow,'#ea5545','#44a48e','#4487d7','#ad7ac9','#f3ae38']);
function wardrobe(){
 if($('prefs').hidden||$('closet').hidden)return;
 portraits.forEach((b,i)=>{
   mark(b,opts.coat===i);drawSprite(b.firstChild,'idle',.035,-.41,110,false,i)
 });
}
let signature='',paintRevision=0;
function updatePrefs(){
 opts=sanitizePrefs(opts,defaults);
 Mochi.configure(opts);
 if(voiceCoat!==opts.coat){
   $('voice').pause();
   voiceCoat=opts.coat;
   const pet=petSounds[voiceCoat-8];
   $('voiceID').hidden=!!pet;
   $('voiceLabel').textContent=pet?coats[voiceCoat][0]+'叫声':'猫叫声';
   $('replyLabel').textContent=pet?'轻晃时回应':'轻晃时呼噜';
   $('listen').title='试听'+$('voiceLabel').textContent;
 }
 heads.forEach((b,i)=>mark(b,opts.coat===i));
 eyes.forEach((b,i)=>mark(b,opts.iris===i));bands.forEach((b,i)=>mark(b,opts.band===i));
 $('bandLabel').hidden=opts.accessory===4;
 $('more').classList.toggle('custom',opts.coat>=4);
 $('senValue').textContent=opts.sensitivity+'%';$('distValue').textContent=opts.distance+'%';
 $('login').checked=!!opts.login;
 $('sound').innerHTML=icon(opts.sound?'sound':'mute');$('sound').title=opts.sound?'关闭音效':'打开音效';
 $('sound').setAttribute('aria-label',$('sound').title);
 for(let id of ['size','nap','pattern','accessory','voiceID','sensitivity','distance'])$(id).value=opts[id];
 for(let id of ['paused','arrow','purr','antics','energy','fullscreen'])$(id).checked=opts[id];
 let next=[opts.coat,opts.pattern,opts.iris,opts.accessory,opts.band].join(':');
 if(next!==signature){
   signature=next;paintRevision++;wardrobe();drawDock();if(tab==='sheet')buildStrip();
 }
 if(!opts.sound)$('voice').pause();
}
window.volumeChange=()=>{if(tab==='play'){volumePending=true;requestTick()}else playVoice()};
window.appState=o=>{opts=sanitizePrefs(o,opts);updatePrefs()};
for(let id of ['size','nap','pattern','accessory','voiceID','sensitivity','distance'])$(id).onchange=e=>commit({[id]:+e.target.value});
for(let id of ['paused','arrow','purr','antics','energy','fullscreen'])$(id).onchange=e=>commit({[id]:e.target.checked});
$('login').onchange=e=>{if(native)native.postMessage({login:e.target.checked})};
$('surprise').onclick=()=>{const pick=n=>Math.floor(Math.random()*n);commit({coat:pick(coats.length),pattern:0,accessory:pick(4),band:pick(6),iris:pick(6)})};
$('listen').onclick=()=>{if(!opts.sound)commit({sound:true});playVoice()};
for(let id of ['distance','sensitivity'])$(id).oninput=e=>{opts[id]=+e.target.value;updatePrefs()};
$('restore').onclick=()=>{commit(defaults);notice('已恢复默认设置')};
if(!native)document.querySelectorAll('.desktop').forEach(e=>e.hidden=true);
$('tips').innerHTML=(native?'关闭窗口后，宠物仍在桌面跟随。点击菜单栏猫头可退出，按 ⌃⌥⇧M 可暂停或继续。大小同时影响桌面和游乐场。':'在游乐场内移动、点击或滚动鼠标。按 M 模拟调音量，按 S 切换视图。网页无法读取系统音量。')+'<br><br>轻晃时宠物会回应，连续大幅晃动会转晕。触屏长按出右爪，三指点按出双爪，双指滑动打滚。<br><br>图鉴中按空格播放或暂停，按 ← → 逐帧查看。';
$('tips').innerHTML+='<br><br>装扮可调整瞳色、花纹和配饰。灵敏度控制奔跑和晃动的触发难度，跟随距离改变宠物与点击位置的间隔。节能模式会降低动画帧率。';
function page(n){
  ['closet','general','tips'].forEach((id,i)=>{$(id).hidden=n!==i;mark($('pages').children[i],i===n)});
  $('prefs').scrollTop=0;wardrobe();
}
Array.from($('pages').children).forEach((b,i)=>b.onclick=()=>page(i));
function prefs(open,n=1){
 $('prefs').hidden=!open;mark($('settings'),open&&n===1);
 if(open)page(n);
}
$('more').onclick=()=>prefs($('prefs').hidden||$('closet').hidden,0);
$('settings').onclick=()=>prefs($('prefs').hidden||$('general').hidden,1);$('close').onclick=()=>prefs(false);
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#settings,#prefs,#more'))prefs(false)},true);
function playVoice(purring=false){
 if(!opts.sound||(purring&&!opts.purr))return;
 if(native){native.postMessage({voice:true,rumble:purring});return}
 const pet=petSounds[opts.coat-8];
 const vid=Number.isInteger(opts.voiceID)&&opts.voiceID>=0&&opts.voiceID<=3?opts.voiceID:0;
 const variant=vid===3?Math.floor(Math.random()*3):vid;
 const sound=pet?pet[Number(purring)]:catSounds[purring?3:variant];
 if(!sound)return;
 const voice=$('voice');
 if(sound!==currentSound){voice.src='data:audio/wav;base64,'+sound;currentSound=sound}
 voice.volume=purring?.34:.45;voice.currentTime=0;voice.play().catch(()=>{});
}
$('sound').onclick=()=>{commit({sound:!opts.sound});if(opts.sound)playVoice();else $('voice').pause()};
function mode(next){
 tab=next;let play=next==='play';document.body.classList.toggle('playing',play);
 $('play').hidden=!play;$('sheet').hidden=play;mark($('goPlay'),play);mark($('goSheet'),!play);
 if(!play){scene.width=scene.height=1;buildStrip()}
 else{film=[];$('frames').replaceChildren();$('model').width=$('model').height=1;resetStage()}
 window.scrollTo(0,0);
}
$('goPlay').onclick=()=>mode('play');$('goSheet').onclick=()=>mode('sheet');
function drawSprite(canvas,key,t,angle=-.78,scale=118,bones=false,coat=opts.coat,sign=1,ball=false){
 const c=canvas.getContext('2d'),sz=canvas.width;
 c.clearRect(0,0,sz,sz);c.save();c.translate(sz*.5,sz*.53);c.scale(sz/scale,sz/scale);
 paint(c,draw(key,t,angle,coat,bones,sign));
 if(ball){c.translate(-34,32);c.scale(.66,.66);paint(c,yarn(-.55))}
 c.restore();
}
const triggers=[
 ['移动','walk',.17,'移动指针，快速移动就会奔跑'],['左键','left',.41,'点击鼠标左键'],['右键','right',.39,'点击鼠标右键'],['中键','both',.41,'按下滚轮或同时按下左右键'],
 ['拖毛线球','stretch',.46,'按住左键拖动'],['加载','load',.15,'点击 meow.txt'],['滚轮','roll',.35,'滚动鼠标或双指滑动'],['调音量','meow',.34,'试听叫声（M）'],
 ['轻晃','purr',.18,'小幅往返晃动'],['使劲晃','dizzy',.57,'连续大幅往返晃动'],['休息','sleep',.7,'安静不动时先坐下，再趴下入睡']
];
const dock=triggers.map(([label,key,t,tip],i)=>{
 const b=button($('dock'),label,()=>demo(i),tip);
 const cv=document.createElement('canvas');cv.width=cv.height=180;b.prepend(cv);
 return {b,cv,key,t};
});
function drawDock(){dock.forEach(({cv,key,t},i)=>drawSprite(cv,key,t,i===3?0:-.78,119,false,opts.coat,1,i===4))}
const stage=$('stage'),scene=$('scene');
let pointer={active:false,x:0,y:0,buttons:0,down:0,wheel:0},cat={x:0,y:0},last=clock(),manual=-1,volumePending=false,showToy=false,sticky=false,grab=false,dragX=0,dragY=0,angle=0;
let demoAt=0,demoLength=0,active=-1,touches=new Map(),pressTimer;
function dims(canvas){
 const {width:w,height:h}=canvas.getBoundingClientRect(),dpr=Math.min(2,devicePixelRatio||1);
 const W=Math.round(w*dpr),H=Math.round(h*dpr);
 if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H}
 const c=canvas.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);
 return {c,w,h};
}
function resetStage(){
 $('dragLabel').hidden=false;
 const w=stage.clientWidth,h=stage.clientHeight;
 cat={x:w*.5,y:h*.5};pointer={active:false,x:w*.5,y:h*.5,buttons:0,down:0,wheel:0};player=new Player();manual=-1;volumePending=false;
 sticky=false;grab=false;showToy=false;demoLength=0;
 placeToy(w*.77,h*.68);
}
function placeToy(x,y){
 const el=$('toy');el.style.left=x+'px';el.style.top=y+'px';
 dragX=x;dragY=y;
}
function paintToy(){
 const b=$('ball');b.width=b.height=198;
 const c=b.getContext('2d');c.translate(99,99);c.scale(5.8,5.8);paint(c,yarn(angle));
}
function demo(i){
 const key=dock[i].key;
 resetStage();demoAt=clock();demoLength=byKey[key].d;manual=byKey[key].id;
 showToy=i===4;player.rest=demoAt;
 if(key==='meow'){playVoice();manualSound=true}
 if(i===4)$('toy').hidden=true;
}
let manualSound=false;
function boundsOf(e){const r=stage.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top}}
function hits(id,e,pad=6){let r=$(id).getBoundingClientRect();return e.clientX>=r.left-pad&&e.clientX<=r.right+pad&&e.clientY>=r.top-pad&&e.clientY<=r.bottom+pad}
function move(e){
 let p=boundsOf(e);
 if(!pointer.active){player.x=p.x;player.y=p.y;player.moved=clock();player.rest=clock();if(player.key==='sleep'||player.key==='lie')player.x-=1}
 pointer.x=p.x;pointer.y=p.y;pointer.active=true;
 if(e.pointerType!=='touch')pointer.buttons=e.buttons&7;
 if(grab){
   const x=clamp(p.x+$('toy').clientWidth*.17,35,stage.clientWidth-30),y=clamp(p.y+5,30,stage.clientHeight-35);
   angle+=(x-dragX)/30+(y-dragY)/80;placeToy(x,y);paintToy();$('dragLabel').hidden=true;
 }
 $('loading').classList.toggle('hot',hits('loading',e));
}
stage.addEventListener('pointerdown',e=>{
 e.preventDefault();stage.setPointerCapture(e.pointerId);move(e);
 if(e.pointerType==='touch'){
   touches.set(e.pointerId,boundsOf(e));clearTimeout(pressTimer);
   if(touches.size===1){
     pointer.buttons=1;
     pressTimer=setTimeout(()=>{pointer.buttons=2;pointer.down=2},450);
   }else if(touches.size>=3){pointer.buttons=4;pointer.down=4}
   else pointer.buttons=0;
 }else pointer.down|=[1,4,2][e.button]||0;
 if(hits('loading',e)){clearTimeout(pressTimer);manual=4;pointer.down=0;sticky=true}
 if(hits('ball',e,13)){grab=true;showToy=false}
});
stage.addEventListener('pointermove',e=>{
 if(e.pointerType==='touch'&&touches.has(e.pointerId)){
   const old=touches.get(e.pointerId),p=boundsOf(e);
   if(Math.hypot(old.x-p.x,old.y-p.y)>5)clearTimeout(pressTimer);
   if(touches.size===2){pointer.wheel=p.y>old.y?1:-1;return}
 }
 move(e);
});
function up(e){
 if(e.pointerType==='touch'){
    clearTimeout(pressTimer);touches.delete(e.pointerId);
    if(pointer.buttons===1&&!grab&&!sticky&&!player.drag)pointer.down|=1;
    pointer.active=touches.size>0;
 }
 pointer.buttons=e.pointerType==='touch'?0:e.buttons&7;grab=false;sticky=false;
 const p=boundsOf(e);
 if(p.x<0||p.x>stage.clientWidth||p.y<0||p.y>stage.clientHeight)pointer.active=false;
}
stage.onpointerup=stage.onpointercancel=up;
stage.onpointerleave=()=>{if(!pointer.buttons)pointer.active=false};
stage.oncontextmenu=e=>e.preventDefault();stage.onauxclick=e=>e.preventDefault();
stage.addEventListener('wheel',e=>{e.preventDefault();move(e);pointer.wheel=Math.sign(e.deltaY||e.deltaX)},{passive:false});
window.addEventListener('blur',()=>{pointer.active=false;pointer.buttons=0;touches.clear();clearTimeout(pressTimer);grab=false});
function stageTick(now,dt){
 const w=stage.clientWidth,h=stage.clientHeight;
 if(w<=0||h<=0)return;
 const safeClamp=(v,lo,hi)=>lo<=hi?clamp(v,lo,hi):(lo+hi)*.5;
 const size=Math.min(h*.62,w*(w<640?.54:.41),325)*clamp(Math.sqrt(opts.size/68),.75,1.28);
 const vol=volumePending;volumePending=false;
 const s=player.update(now,pointer.x,pointer.y,pointer.buttons,pointer.down,pointer.wheel,vol,opts.nap,manual);
 if(s.sound&&!manualSound)playVoice();
 if(s.key==='purr'&&active!==8)playVoice(true);
 pointer.down=pointer.wheel=0;manual=-1;manualSound=false;
 const isDemo=now-demoAt<demoLength;
 if($('toy').hidden&&(!isDemo||!showToy))$('toy').hidden=false;
 let destX=w*.5,destY=h*.49;
 if(pointer.active&&!isDemo){
    destX=safeClamp(pointer.x-Math.sin(s.yaw)*size*.4*opts.distance/100,size*.50,w-size*.50);
    destY=safeClamp(pointer.y-Math.cos(s.yaw)*size*.32*opts.distance/100+size*.08,size*.52,h-size*.48);
 }else if(!isDemo){destX=safeClamp(cat.x,size*.50,w-size*.50);destY=safeClamp(cat.y,size*.52,h-size*.48)}
 let q=1-Math.exp(-dt*(s.key==='run'?10:8));
 cat.x+=(destX-cat.x)*q;cat.y+=(destY-cat.y)*q;
 let state=dock.findIndex(d=>d.key===s.key);
 if(state===-1)state=['sit','lie'].includes(s.key)?10:0;
 if(state!==active){active=state;dock.forEach(({b},i)=>mark(b,i===state))}
 // Move a cat-sized surface instead of clearing a full Retina window per frame.
 const side=Math.max(1,Math.ceil(size*1.50)),ratio=Math.min(opts.energy?1.25:1.75,devicePixelRatio||1);
 const edge=Math.max(1,Math.ceil(side*ratio));
 if(scene.width!==edge){scene.width=scene.height=edge;scene.style.width=scene.style.height=side+'px'}
 scene.style.transform='translate3d('+(cat.x-side/2)+'px,'+(cat.y-side/2)+'px,0)';
 const c=scene.getContext('2d');c.resetTransform();c.clearRect(0,0,edge,edge);
 c.save();c.translate(edge/2,edge/2);c.scale(size/94*ratio,size/94*ratio);
 paint(c,draw(s.key,s.t,s.yaw,opts.coat,false,s.sign,s.transition,s.motion));
 if(s.drag&&!grab){c.translate(-31,33);c.scale(.68,.68);paint(c,yarn(player.travel/36))}
 if(isDemo&&showToy){c.translate(-35,31);c.scale(.72,.72);paint(c,yarn(-.95+s.t*4))}
 c.restore();
 $('spot').hidden=!pointer.active||grab;
 if(pointer.active)$('spot').style.transform='translate3d('+pointer.x+'px,'+pointer.y+'px,0)';
}
// Frame inspector. The filmstrip, skeleton and transparent PNG share the same sample.
let clip=clips[1],frame=0,elapsed=0,playing=true,bones=false,speed=1,yaw=-Math.PI/4,rotate=null,film=[],lastFrame=-1;
const clipButtons=clips.map(k=>button($('clips'),k.name,()=>choose(k),k.en+' · '+k.n+' 帧'));
const speedButtons=[.25,.5,1].map(rate=>button($('speeds'),rate+'×',()=>{speed=rate;renderControls()}));
function renderControls(){
 $('toggle').innerHTML=icon(playing?'pause':'play');$('toggle').setAttribute('aria-label',playing?'暂停':'播放');
 mark($('bones'),bones);
 [0.25,.5,1].forEach((v,i)=>mark(speedButtons[i],speed===v));
 clipButtons.forEach((b,i)=>mark(b,i===clip.id));
 $('clipname').innerHTML=clip.name+'<small>'+clip.en+'</small>';
 $('frameCount').textContent=clip.n+' 帧';
 $('duration').textContent=clip.d+' 秒';
 $('timeline').max=clip.n-1;
}
function choose(k){clip=k;frame=0;elapsed=0;playing=true;buildStrip();if(k.key==='meow'||k.key==='purr')playVoice(k.key==='purr')}
function buildStrip(){
 paintRevision++;renderControls();$('frames').replaceChildren();
 film=Array.from({length:clip.n},(_,n)=>{
    let b=button($('frames'),String(n+1).padStart(2,'0'),()=>seek(n),'第 '+(n+1)+' 帧');
    let cv=document.createElement('canvas');cv.width=cv.height=158;b.prepend(cv);
    drawSprite(cv,clip.key,n/clip.n,yaw,133,bones);return b;
 });
 lastFrame=-1;updateFrame();
}
function updateFrame(){
 if(frame===lastFrame)return;
 if(film[lastFrame])mark(film[lastFrame],false);
 mark(film[frame],true);lastFrame=frame;
 $('progress').textContent=(frame+1)+' / '+clip.n+' 帧';
 const slider=$('timeline');slider.value=frame;
 const ratio=frame/(clip.n-1)*100;
 slider.style.background='linear-gradient(to right,#252422 '+ratio+'%,#dfddd5 '+ratio+'%)';
 const strip=$('frames'),b=film[frame];
 if(!scrubbing&&Date.now()-touchedAt>1900){
   let x=b.getBoundingClientRect().left-strip.getBoundingClientRect().left;
   if(x<0||x+b.offsetWidth>strip.clientWidth+1)strip.scrollLeft+=x<0?x:x+b.offsetWidth-strip.clientWidth;
 }
}
let scrubbing=false,touchedAt=0;
$('frames').onpointerdown=()=>scrubbing=true;
window.addEventListener('pointerup',()=>scrubbing=false);
$('frames').onwheel=$('frames').ontouchmove=()=>touchedAt=Date.now();
function seek(n){frame=(n+clip.n)%clip.n;playing=false;elapsed=frame*clip.d/clip.n;renderControls();updateFrame()}
$('prev').onclick=()=>seek(frame-1);$('next').onclick=()=>seek(frame+1);
$('toggle').onclick=()=>{playing=!playing;renderControls()};
$('timeline').oninput=e=>seek(+e.target.value);
$('bones').onclick=()=>{bones=!bones;buildStrip()};
const model=$('model');
let renderedModel;
if(typeof ResizeObserver!=='undefined'){
 new ResizeObserver(()=>{paintRevision++;if(tab==='sheet')requestTick()}).observe(model);
}
function modelTick(dt){
 if(playing){
   elapsed=(elapsed+dt*speed)%clip.d;frame=Math.min(clip.n-1,Math.floor(elapsed*clip.n/clip.d+1e-7));updateFrame();
 }
 const rect=model.getBoundingClientRect();
 if(rect.width<=0||rect.height<=0)return;
 const key=frame+'-'+yaw+'-'+paintRevision+'-'+Math.round(rect.width)+'x'+Math.round(rect.height);
 if(key===renderedModel)return;
 renderedModel=key;
 let {c,w,h}=dims(model),size=Math.min(w*.78,h*.77,450),cx=w/2,cy=h*.49;
 c.save();c.translate(cx,cy);c.scale(size/108,size/108);
 c.fillStyle='#e9e6dcc9';c.beginPath();c.ellipse(0,33,54,15,0,0,tau);c.fill();
 for(let i=0;i<8;i++){
   let a=tau*i/8,chosen=Math.cos(yaw-a)>.924;
   c.beginPath();c.ellipse(50*Math.sin(a),33+13*Math.cos(a),chosen?2.7:1.4,chosen?1.5:.75,0,0,tau);
   c.fillStyle=chosen?'#eea719':'#c1bdb0';c.fill();
 }
 paint(c,draw(clip.key,frame/clip.n,yaw,opts.coat,bones));c.restore();
}
model.onpointerdown=e=>{rotate={x:e.clientX,yaw};model.setPointerCapture(e.pointerId)};
model.onpointermove=e=>{if(rotate)yaw=rotate.yaw+(e.clientX-rotate.x)*.016};
model.onpointerup=model.onpointercancel=e=>{
 if(!rotate)return;
 if(Math.abs(rotate.x-e.clientX)<4){
   const r=model.getBoundingClientRect(),size=Math.min(r.width*.78,r.height*.77,450);
   const x=(e.clientX-r.left-r.width/2)*108/size,z=(e.clientY-r.top-r.height*.49)*108/size-33;
   yaw=z>-17?Math.round(Math.atan2(x/50,z/13)*8/tau)*tau/8:yaw+tau/8;
 }
 rotate=null;buildStrip();
};
function savePng(all){
 const cols=all?Math.min(8,clip.n):1,rows=all?Math.ceil(clip.n/cols):1,sz=all?320:1024;
 const sheet=document.createElement('canvas');sheet.width=cols*sz;sheet.height=rows*sz;
 const c=sheet.getContext('2d'),cv=document.createElement('canvas');cv.width=cv.height=sz;
 for(let i=0;i<(all?clip.n:1);i++){
   drawSprite(cv,clip.key,(all?i:frame)/clip.n,yaw,146,bones);
   c.drawImage(cv,(i%cols)*sz,Math.floor(i/cols)*sz);
 }
 let url=sheet.toDataURL('image/png');
 if(native)native.postMessage({export:url.split(',')[1]});
 else{
   let a=document.createElement('a');a.href=url;a.download='Mochi-'+clip.key+'-'+(all?'sheet':frame+1)+'.png';a.click();
 }
}
$('save').onclick=()=>savePng(false);$('saveSheet').onclick=()=>savePng(true);
document.addEventListener('keydown',e=>{
 if(e.ctrlKey||e.metaKey||e.altKey||e.target.tagName==='SELECT'||(e.target.tagName==='INPUT'&&e.target.id!=='timeline'&&e.key!=='Escape'))return;
 let k=e.key.toLowerCase();
 if(k==='escape'){prefs(false);return}
 if(k==='s'){mode(tab==='play'?'sheet':'play');return}
 if(tab==='play'&&k==='m'){demo(7);return}
 if(tab!=='sheet')return;
 if(k===' '){e.preventDefault();$('toggle').click()}
 if(k==='arrowleft'||k==='arrowright'){e.preventDefault();seek(frame+(k==='arrowleft'?-1:1))}
 if(k==='b')$('bones').click();
});
window.onresize=()=>{paintRevision++;if(tab==='play')resetStage()};
let pendingFrame=0;
function requestTick(){if(!pendingFrame&&!document.hidden)pendingFrame=requestAnimationFrame(tick)}

function tick(){
 pendingFrame=0;
 let now=clock(),dt=clamp(now-last,0,.3);
 if(document.hidden)return;
 const quiet=tab==='play'&&!pointer.buttons&&!pointer.down&&!pointer.wheel&&manual<0&&now-player.moved>.5&&['idle','sit','sleep'].includes(player.key)&&!player.blend&&player.x===pointer.x&&player.y===pointer.y;
 const interval=quiet?(player.key==='sleep'?(opts.energy?.26:.19):.076):opts.energy?.028:.0075;
 if(now-last<interval){requestTick();return}
 last=now;
 if(tab==='play')stageTick(now,dt);else modelTick(dt);
 requestTick();
}
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){cancelAnimationFrame(pendingFrame);pendingFrame=0}
 else{last=clock();requestTick()}
});
paintToy();updatePrefs();mode('play');tick();
