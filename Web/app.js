'use strict';
const $=id=>document.getElementById(id);
const {clips,byKey,coats,paint,draw,hex,Player,yarn,Cue,isReply,voiceWave}=Mochi;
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
const defaults={sound:true,soundVolume:100,coat:0,size:68,nap:25,arrow:false,paused:false,iris:0,pattern:0,band:0,accessory:0,voiceID:0,sensitivity:100,distance:100,purr:true,antics:true,fullscreen:true,energy:false};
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
let voiceCoat=-1,playingCue=Cue.none;
let lastVoice='',voiceAt=-1,voiceSerial=0,audioUnlocked=false,audioUnlocking=false;
// Cache only the selected pet's immutable recordings. Each response still
// gets its own inflection, envelope and short-lived playback buffer.
const voiceSources=new Map();
const silentWav='data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==';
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
 intIn('soundVolume',0,100);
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
 if(Object.keys(patch).length===1&&'soundVolume' in patch)updateVolume();
 else updatePrefs();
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
let portraitStyle='',previewsDirty=false;
function wardrobe(){
 if($('prefs').hidden||$('closet').hidden)return;
 // Each portrait has a fixed coat. Changing the selection only moves its mark.
 const style=[opts.pattern,opts.iris,opts.accessory,opts.band].join(':');
 portraits.forEach((b,i)=>{
   mark(b,opts.coat===i);
   if(style!==portraitStyle)drawSprite(b.firstChild,'idle',.035,-.41,110,false,i);
 });
 portraitStyle=style;
}
let signature='',paintRevision=0;
function audible(){return opts.sound&&opts.soundVolume>0}
function updateVolume(){
 const enabled=audible();
 $('soundVolume').value=opts.soundVolume;
 $('volumeValue').textContent=opts.soundVolume+'%';
 $('voice').volume=opts.soundVolume/100;
 $('listen').disabled=!enabled;
 $('listen').title=enabled?'试听'+$('voiceLabel').textContent:'请先打开音效';
 const title=enabled?'关闭音效':'打开音效';
 if($('sound').title!==title){
    $('sound').innerHTML=icon(enabled?'sound':'mute');$('sound').title=title;
    $('sound').setAttribute('aria-label',title);
 }
 if(!enabled||(!opts.purr&&playingCue===Cue.pet))resetVoice();
}
function updatePrefs(){
 opts=sanitizePrefs(opts,defaults);
 Mochi.configure(opts);
 if(voiceCoat!==opts.coat){
   resetVoice();voiceSources.clear();
   player.selectCoat(opts.coat);
   // A preview may still be waiting for its first animation frame.
   demoLength=0;manual=-1;manualSound=false;
   volumePending=false;
   if(!pointer.buttons){
     pointer.down=0;pointer.releasedAt=null;
     if(!player.drag)player.press=0;
   }
   voiceCoat=opts.coat;
   const pet=petSounds[voiceCoat-8];
   $('voiceID').hidden=!!pet;
   $('voiceLabel').textContent=pet?coats[voiceCoat][0]+'叫声':'猫叫声';
   $('replyLabel').textContent=pet?'轻晃时回应':'轻晃时呼噜';
 }
 heads.forEach((b,i)=>mark(b,opts.coat===i));
 eyes.forEach((b,i)=>mark(b,opts.iris===i));bands.forEach((b,i)=>mark(b,opts.band===i));
 $('bandLabel').hidden=opts.accessory===4;
 $('more').classList.toggle('custom',opts.coat>=4);
 $('senValue').textContent=opts.sensitivity+'%';$('distValue').textContent=opts.distance+'%';
 $('login').checked=!!opts.login;
 updateVolume();
 for(let id of ['size','nap','pattern','accessory','voiceID','sensitivity','distance'])$(id).value=opts[id];
 for(let id of ['paused','arrow','purr','antics','energy','fullscreen'])$(id).checked=opts[id];
 let next=[opts.coat,opts.pattern,opts.iris,opts.accessory,opts.band].join(':');
 if(next!==signature){
   signature=next;paintRevision++;wardrobe();previewsDirty=true;
 }
 requestTick();
}
window.volumeChange=()=>{if(document.hidden||desktopSuspended)return;if(tab==='play'){volumePending=true;requestTick()}else playVoice()};
window.appState=o=>{opts=sanitizePrefs(o,opts);updatePrefs()};
for(let id of ['size','nap','pattern','accessory','voiceID','sensitivity','distance'])$(id).onchange=e=>commit({[id]:+e.target.value});
for(let id of ['paused','arrow','purr','antics','energy','fullscreen'])$(id).onchange=e=>commit({[id]:e.target.checked});
$('login').onchange=e=>{if(native)native.postMessage({login:e.target.checked})};
$('surprise').onclick=()=>{const pick=n=>Math.floor(Math.random()*n);commit({coat:pick(coats.length),pattern:0,accessory:pick(4),band:pick(6),iris:pick(6)})};
$('listen').onclick=()=>playVoice();
$('soundVolume').oninput=e=>commit({soundVolume:+e.target.value});
for(let id of ['distance','sensitivity'])$(id).oninput=e=>{opts[id]=+e.target.value;updatePrefs()};
$('restore').onclick=()=>{commit(defaults);notice('已恢复默认设置')};
if(!native)document.querySelectorAll('.desktop').forEach(e=>e.hidden=true);
$('tips').innerHTML=(native?'关闭窗口后，宠物仍在桌面跟随。点击菜单栏猫头可退出，按 ⌃⌥⇧M 可暂停或继续。大小同时影响桌面和游乐场。':'在游乐场内移动、点击或滚动鼠标。按 M 模拟调音量，按 S 切换视图。网页无法读取系统音量。')+'<br><br>按住左键拖动，或原地按住毛线球片刻。停住不松手，看看四只爪子怎么蹬。松手时宠物会落地回弹。双击可翻滚。<br><br>轻晃时宠物会回应，连续大幅晃动会转晕。触屏长按出右爪，三指点按出双爪，双指滑动打滚。<br><br>图鉴中按空格播放或暂停，按 ← → 逐帧查看。';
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
function stopVoice(){
 if(playingCue===Cue.none&&!audioUnlocking)return;
 playingCue=Cue.none;audioUnlocking=false;voiceSerial++;
 if(native){native.postMessage({stopPreview:true});return}
 const voice=$('voice');
 voice.pause();voice.muted=false;voice.removeAttribute('src');voice.load();
}
function resetVoice(){
 stopVoice();voiceAt=-1;lastVoice='';
}
function unlockAudio(){
 if(native||audioUnlocked||audioUnlocking||playingCue!==Cue.none||document.hidden||!audible())return;
 if(typeof document.hasFocus!=='function'||!document.hasFocus())return;
 // The first real cue may replace the silent source before play settles.
 // Its promise must never mute, pause or remove the newer recording.
 const voice=$('voice'),serial=++voiceSerial;
 audioUnlocking=true;voice.muted=true;voice.src=silentWav;
 const finish=ok=>{
   if(serial!==voiceSerial)return;
   audioUnlocked=ok;stopVoice();
 };
 try{Promise.resolve(voice.play()).then(()=>finish(true),()=>finish(false))}
 catch{finish(false)}
}
function recoverAudio(){
 resetVoice();audioUnlocked=false;
}
$('voice').onended=()=>{if($('voice').ended)stopVoice()};
$('voice').onerror=()=>{if($('voice').error)recoverAudio()};
function playVoice(purring=false){playCue(purring?Cue.pet:Cue.call)}
function playCue(cue){
 if(!cue||document.hidden||desktopSuspended||!audible()||(cue===Cue.pet&&!opts.purr))return;
 // The listen button, inspector and keyboard also bypass Player.update.
 const id=[opts.coat,opts.voiceID,cue].join('/');
 const now=clock();
 if(now-voiceAt<(id===lastVoice?.32:.12))return;
 lastVoice=id;voiceAt=now;
 if(native){playingCue=cue;native.postMessage({voice:true,cue});return}
 const pet=petSounds[opts.coat-8];
 const vid=Number.isInteger(opts.voiceID)&&opts.voiceID>=0&&opts.voiceID<=3?opts.voiceID:0;
 const variant=vid===3?Math.floor(Math.random()*3):vid;
 const sound=pet?pet[+isReply(cue)]:catSounds[isReply(cue)?3:variant];
 if(!sound)return;
 let bytes=voiceSources.get(sound);
 if(!bytes){
   const raw=atob(sound);
   bytes=new Uint8Array(raw.length);
   for(let i=0;i<bytes.length;i++)bytes[i]=raw.charCodeAt(i);
   voiceSources.set(sound,bytes);
 }
 const wav=voiceWave(bytes,cue,opts.coat,variant);
 if(!wav)return;
 const serial=++voiceSerial;
 playingCue=cue;audioUnlocking=false;
 const voice=$('voice');voice.muted=false;
 let raw='';
 for(let i=0;i<wav.length;i+=8192)raw+=String.fromCharCode(...wav.subarray(i,i+8192));
 voice.src='data:audio/wav;base64,'+btoa(raw);
 // A rejection for the previous source can arrive after a new play().
 const failed=()=>{if(serial===voiceSerial)recoverAudio()};
 try{Promise.resolve(voice.play()).then(()=>{if(serial===voiceSerial)audioUnlocked=true},failed)}
 catch{failed()}
}
$('sound').onclick=()=>{
 commit(audible()?{sound:false}:{sound:true,soundVolume:opts.soundVolume||defaults.soundVolume});
 if(audible())playVoice();
};
function mode(next){
 if(next!==tab)cancelInput();
 tab=next;let play=next==='play';document.body.classList.toggle('playing',play);
 $('play').hidden=!play;$('sheet').hidden=play;mark($('goPlay'),play);mark($('goSheet'),!play);
 if(!play){scene.width=scene.height=1;buildStrip()}
 else{film=[];$('frames').replaceChildren();$('model').width=$('model').height=1;resetStage()}
 window.scrollTo(0,0);last=clock();requestTick();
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
 ['移动','walk',.17,'移动指针，快速移动就会奔跑'],['左键','left',.41,'单击伸爪，双击翻滚'],['右键','right',.39,'点击鼠标右键'],['中键','both',.41,'按下滚轮或同时按下左右键'],
 ['拖毛线球','stretch',.46,'按住毛线球提起，停住看它蹬腿，松手落地'],['加载','load',.15,'点击 meow.txt'],['滚轮','roll',.35,'滚动鼠标或双指滑动'],['调音量','meow',.34,'试听叫声（M）'],
 ['轻晃','purr',.18,'小幅往返抚摸会飘出爱心'],['使劲晃','dizzy',.57,'连续大幅往返晃动，或快速画圈后松手'],['休息','sleep',.7,'安静不动时先坐下、打哈欠，再趴下入睡']
];
const dock=triggers.map(([label,key,t,tip],i)=>{
 const b=button($('dock'),label,()=>demo(i),tip);
 const cv=document.createElement('canvas');cv.width=cv.height=180;b.prepend(cv);
 return {b,cv,key,t};
});
function drawDock(){dock.forEach(({cv,key,t},i)=>drawSprite(cv,key,t,i===3?0:-.78,119,false,opts.coat,1,i===4))}
const stage=$('stage'),scene=$('scene');
const captured=new Set();
let pointer={active:false,x:0,y:0,buttons:0,down:0,wheel:0},cat={x:0,y:0},last=clock(),manual=-1,volumePending=false,showToy=false,sticky=false,grab=false,dragX=0,dragY=0,angle=0;
let demoAt=0,demoLength=0,active=-1,touches=new Map(),pressTimer,pressOrigin=null,toyDirty=false;
function dims(canvas){
 const {width:w,height:h}=canvas.getBoundingClientRect(),dpr=Math.min(2,devicePixelRatio||1);
 const W=Math.max(1,Math.round(w*dpr)),H=Math.max(1,Math.round(h*dpr));
 if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H}
 const c=canvas.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);
 return {c,w,h};
}
function resetStage(){
 clearTimeout(pressTimer);touches.clear();captured.clear();pressOrigin=null;
 $('dragLabel').hidden=false;
 const w=stage.clientWidth,h=stage.clientHeight;
 cat={x:w*.5,y:h*.5};pointer={active:false,x:w*.5,y:h*.5,buttons:0,down:0,wheel:0};player=new Player();manual=-1;volumePending=false;
 sticky=false;grab=false;showToy=false;demoLength=0;
 placeToy(w*.77,h*.68);
 requestTick();
}
function placeToy(x,y){
 const el=$('toy');el.style.left=x+'px';el.style.top=y+'px';
 dragX=x;dragY=y;
}
function paintToy(){
 const b=$('ball');
 if(b.width!==198||b.height!==198)b.width=b.height=198;
 const c=b.getContext('2d');c.resetTransform();c.clearRect(0,0,198,198);
 c.translate(99,99);c.scale(5.8,5.8);paint(c,yarn(angle));toyDirty=false;
}
function demo(i){
 if(document.hidden||desktopSuspended)return;
 requestTick();
 const key=dock[i].key;
 // Leave the previous pose and position intact when switching demos.
 pointer.active=false;pointer.buttons=pointer.down=pointer.wheel=0;
 grab=sticky=false;
 demoAt=clock();demoLength=byKey[key].d;manual=byKey[key].id;
 showToy=i===4;player.rest=demoAt;
 if(showToy)manual=-1; // Preview the live drag, leaving the atlas stretch intact.
 if(key==='meow'){playVoice();manualSound=true}
 if(i===4)$('toy').hidden=true;
}
let manualSound=false;
function boundsOf(e){const r=stage.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top}}
function hits(id,e,pad=6){let r=$(id).getBoundingClientRect();return e.clientX>=r.left-pad&&e.clientX<=r.right+pad&&e.clientY>=r.top-pad&&e.clientY<=r.bottom+pad}
function move(e){
 // Hover can follow an up before the next frame. Finish the throw at
 // the release position before any new movement replaces it.
 if(pointer.releasedAt!=null)sampleInput(pointer.releasedAt);
 requestTick();
 let p=boundsOf(e);
 if(!pointer.active){player.x=p.x;player.y=p.y;player.moved=clock();player.rest=clock();if(player.key==='sleep'||player.key==='lie')player.x-=1}
 pointer.x=clamp(p.x,0,stage.clientWidth);pointer.y=clamp(p.y,0,stage.clientHeight);pointer.active=true;
 if(e.type!=='wheel'&&e.pointerType!=='touch')pointer.buttons=e.buttons&7;
 if(pressOrigin&&Math.hypot(p.x-pressOrigin.x,p.y-pressOrigin.y)>9){
   // A long touch can start as a right paw, then turn into a drag.
   // Keep the origin until the first rendered sample, even at low FPS.
   if(e.pointerType==='touch'&&touches.size===1){
      clearTimeout(pressTimer);pointer.buttons=1;pointer.down=0;
   }
   if(pointer.buttons&1)pressOrigin.moved=true;
 }
 if(grab){
   const x=clamp(p.x+$('toy').clientWidth*.17,35,stage.clientWidth-30),y=clamp(p.y+5,30,stage.clientHeight-35);
   angle+=(x-dragX)/30+(y-dragY)/80;placeToy(x,y);toyDirty=true;$('dragLabel').hidden=true;
 }
 $('loading').classList.toggle('hot',hits('loading',e));
}
stage.addEventListener('pointerdown',e=>{
 if(document.hidden||desktopSuspended)return;
 // A second press can precede the next refresh, especially in energy mode.
 // Consume the previous release at its own position before overwriting it.
 if(pointer.releasedAt!=null)sampleInput(pointer.releasedAt);
 unlockAudio();
 demoLength=0;
 e.preventDefault();stage.setPointerCapture(e.pointerId);captured.add(e.pointerId);move(e);
 if(e.pointerType==='touch'){
   touches.set(e.pointerId,boundsOf(e));clearTimeout(pressTimer);
   if(touches.size===1){
     pointer.buttons=1;
     pressTimer=setTimeout(()=>{
        if(!grab&&!player.drag){pointer.buttons=2;pointer.down=2}
     },450);
   }else if(touches.size>=3){pointer.buttons=4;pointer.down=4}
   else pointer.buttons=0;
 }else pointer.down|=[1,4,2][e.button]||0;
 if(hits('loading',e)){clearTimeout(pressTimer);manual=4;pointer.down=0;sticky=true}
 if(hits('ball',e,13)){grab=true;showToy=false}
 if(pointer.buttons===1&&!sticky)pressOrigin={...boundsOf(e),time:clock(),moved:false};
 else if(e.pointerType==='touch')pressOrigin=null;
});
stage.addEventListener('pointermove',e=>{
 if(desktopSuspended||document.hidden||((e.buttons||e.pointerType==='touch')&&!captured.has(e.pointerId)))return;
 if(e.pointerType==='touch'&&touches.has(e.pointerId)){
   const old=touches.get(e.pointerId),p=boundsOf(e);
   if(Math.hypot(old.x-p.x,old.y-p.y)>5)clearTimeout(pressTimer);
   if(touches.size===2){pointer.wheel=p.y>old.y?1:-1;return}
 }
 move(e);
});
function up(e){
 if(!captured.delete(e.pointerId))return;
 requestTick();
 const p=boundsOf(e),now=clock();
 if(pressOrigin&&pointer.buttons===1){
    const moved=pressOrigin.moved||Math.hypot(p.x-pressOrigin.x,p.y-pressOrigin.y)>9;
    if(!player.drag&&(moved||grab&&now-pressOrigin.time>.16)){
       // A whole flick can fit between repaints. Sample its lift before
       // releasing, otherwise the flick seeds a false double click.
       pressOrigin.moved=moved;
       pointer.x=clamp(p.x,0,stage.clientWidth);pointer.y=clamp(p.y,0,stage.clientHeight);
       sampleInput(now);
    }
 }
 if(e.pointerType==='touch'){
    clearTimeout(pressTimer);touches.delete(e.pointerId);
    if(e.type==='pointerup'&&pointer.buttons===1&&!grab&&!sticky&&!player.drag&&!player.press)pointer.down|=1;
    pointer.active=touches.size>0;
 }
 pointer.buttons=e.pointerType==='touch'?0:e.buttons&7;grab=false;sticky=false;
 if(!pointer.buttons)pointer.releasedAt=now;
 if(!(pointer.buttons&1))pressOrigin=null;
 if(e.type==='pointerup'&&player.drag){
    pointer.x=clamp(p.x,0,stage.clientWidth);pointer.y=clamp(p.y,0,stage.clientHeight);
 }
 if(p.x<0||p.x>stage.clientWidth||p.y<0||p.y>stage.clientHeight)pointer.active=false;
}
stage.onpointerup=up;
stage.onpointercancel=cancelInput;
// Normal pointerup also fires lostpointercapture. Only an unexpected loss
// should abort a gesture, without generating a spurious landing sound.
stage.onlostpointercapture=e=>{if(captured.has(e.pointerId))cancelInput()};
stage.onpointerleave=()=>{if(!pointer.buttons){pointer.active=false;requestTick()}};
stage.oncontextmenu=e=>e.preventDefault();stage.onauxclick=e=>e.preventDefault();
stage.addEventListener('wheel',e=>{
 if(desktopSuspended||document.hidden)return;
 e.preventDefault();move(e);pointer.wheel=Math.sign(e.deltaY||e.deltaX);
},{passive:false});
function cancelInput(){
 pointer.active=false;pointer.buttons=pointer.down=pointer.wheel=0;
 captured.clear();pointer.releasedAt=null;
 touches.clear();clearTimeout(pressTimer);grab=sticky=false;pressOrigin=null;
 demoLength=0;manual=-1;volumePending=manualSound=false;
 clearTimeout(noticeTimer);$('notice').hidden=true;
 rotate=null;scrubbing=false;player=new Player();resetVoice();
}
window.addEventListener('blur',cancelInput);
function sampleInput(now,previewDrag=false){
 const w=stage.clientWidth,h=stage.clientHeight;
 const vol=volumePending;volumePending=false;
 const heldToy=pressOrigin&&(pressOrigin.moved||grab&&now-pressOrigin.time>.16);
 const s=player.update(now,pointer.x,pointer.y,previewDrag?1:pointer.buttons,pointer.down,
                       pointer.wheel,vol,opts.nap,manual,opts.coat,previewDrag||heldToy,
                       {left:pointer.x,top:pointer.y,right:w-pointer.x,bottom:h-pointer.y});
 if(s.cue&&!manualSound)playCue(s.cue);
 pointer.down=pointer.wheel=0;pointer.releasedAt=null;manual=-1;manualSound=false;
 return s;
}
function stageTick(now,dt){
 if(toyDirty)paintToy();
 const w=stage.clientWidth,h=stage.clientHeight;
 if(w<=0||h<=0)return;
 const size=Math.min(h*.62,w*(w<640?.54:.41),325)*clamp(Math.sqrt(opts.size/68),.75,1.28);
 const isDemo=now-demoAt<demoLength,previewDrag=isDemo&&showToy;
 const s=sampleInput(now,previewDrag);
 if($('toy').hidden&&(!isDemo||!showToy))$('toy').hidden=false;
 if(isDemo){
    const q=1-Math.exp(-dt*(s.key==='run'?10:8));
    cat.x+=(w*.5-cat.x)*q;cat.y+=(h*.49-cat.y)*q;
 }else if(pointer.active||s.motion?.settle){
    // Touch and captured releases can deactivate the pointer before the
    // landing finishes. Keep the last grip through contact and rebound.
    const [ox,oy]=player.followOffset(now,s,size);
    cat.x=pointer.x+ox;cat.y=pointer.y+oy;
 }
 let state=dock.findIndex(d=>d.key===s.key);
 if(state===-1)state=['sit','yawn','lie'].includes(s.key)?10:0;
 if(state!==active){active=state;dock.forEach(({b},i)=>mark(b,i===state))}
 // Move a cat-sized surface instead of clearing a full Retina window per frame.
 const side=Math.max(1,Math.ceil(size*1.50)),ratio=Math.min(opts.energy?1.25:1.75,devicePixelRatio||1);
 const edge=Math.max(1,Math.ceil(side*ratio));
 if(scene.width!==edge){scene.width=scene.height=edge;scene.style.width=scene.style.height=side+'px'}
 const data=draw(s.key,s.t,s.yaw,opts.coat,false,s.sign,s.transition,s.motion);
 const scale=size/96*edge/side;
 const [cx,cy]=Mochi.boundedCenter(cat.x,cat.y,w,h,size/96,data,s.motion);
 scene.style.transform='translate3d('+(cx-side/2)+'px,'+(cy-side/2)+'px,0)';
 const c=scene.getContext('2d');c.resetTransform();c.clearRect(0,0,edge,edge);
 c.save();c.translate(edge/2,edge/2);c.scale(scale,scale);
 if(s.drag&&!grab){
   const x=previewDrag?Math.sign(player.facing)*44:(pointer.x-cx)*96/size;
   const y=previewDrag?32:(pointer.y-cy)*96/size;
   c.save();c.translate(x,y);c.scale(.66,.66);
   paint(c,yarn(previewDrag?(now-demoAt)*2:player.travel/36));c.restore();
 }
 paint(c,data);
 c.restore();
 $('spot').hidden=!pointer.active||grab;
 if(pointer.active)$('spot').style.transform='translate3d('+pointer.x+'px,'+pointer.y+'px,0)';
}
// Preview continuously between filmstrip frames. Stepping, scrubbing and
// PNG exports still use the exact samples indicated by the frame counter.
let clip=clips[1],frame=0,elapsed=0,playing=true,bones=false,speed=1,yaw=-Math.PI/4,rotate=null,film=[],lastFrame=-1;
const clipButtons=clips.map(k=>button($('clips'),k.name,()=>choose(k),k.en+' · '+k.n+' 帧'));
const speedButtons=[.25,.5,1].map(rate=>button($('speeds'),rate+'×',()=>{speed=rate;renderControls()}));
function renderControls(){
 requestTick();
 $('toggle').innerHTML=icon(playing?'pause':'play');$('toggle').setAttribute('aria-label',playing?'暂停':'播放');
 mark($('bones'),bones);
 [0.25,.5,1].forEach((v,i)=>mark(speedButtons[i],speed===v));
 clipButtons.forEach((b,i)=>mark(b,i===clip.id));
 $('clipname').innerHTML=clip.name+'<small>'+clip.en+'</small>';
 $('frameCount').textContent=clip.n+' 帧';
 $('duration').textContent=clip.d+' 秒';
 $('timeline').max=clip.n-1;
}
function choose(k){clip=k;frame=0;elapsed=0;playing=true;last=clock();buildStrip();if(k.key==='meow'||k.key==='purr')playVoice(k.key==='purr')}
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
$('toggle').onclick=()=>{playing=!playing;last=clock();renderControls()};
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
 const phase=playing?elapsed/clip.d:frame/clip.n;
 const key=phase+'-'+yaw+'-'+paintRevision+'-'+Math.round(rect.width)+'x'+Math.round(rect.height);
 if(key===renderedModel)return;
 let {c,w,h}=dims(model),size=Math.min(w*.78,h*.77,450),cx=w/2,cy=h*.49;
 c.save();c.translate(cx,cy);c.scale(size/108,size/108);
 c.fillStyle='#e9e6dcc9';c.beginPath();c.ellipse(0,33,54,15,0,0,tau);c.fill();
 for(let i=0;i<8;i++){
   let a=tau*i/8,chosen=Math.cos(yaw-a)>.924;
   c.beginPath();c.ellipse(50*Math.sin(a),33+13*Math.cos(a),chosen?2.7:1.4,chosen?1.5:.75,0,0,tau);
   c.fillStyle=chosen?'#eea719':'#c1bdb0';c.fill();
 }
 paint(c,draw(clip.key,phase,yaw,opts.coat,bones));c.restore();
 renderedModel=key;
}
model.onpointerdown=e=>{rotate={x:e.clientX,yaw};model.setPointerCapture(e.pointerId)};
model.onpointermove=e=>{if(rotate){yaw=rotate.yaw+(e.clientX-rotate.x)*.016;requestTick()}};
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
 if(document.hidden||desktopSuspended)return;
 if(e.ctrlKey||e.metaKey||e.altKey||e.target.tagName==='SELECT'||(e.target.tagName==='INPUT'&&e.target.id!=='timeline'&&e.key!=='Escape'))return;
 let k=e.key.toLowerCase();
 if(k!=='m')unlockAudio();
 if(k==='escape'){prefs(false);return}
 if(k==='s'){mode(tab==='play'?'sheet':'play');return}
 if(tab==='play'&&k==='m'){if(!e.repeat)demo(7);return}
 if(tab!=='sheet')return;
 if(k===' '){e.preventDefault();$('toggle').click()}
 if(k==='arrowleft'||k==='arrowright'){e.preventDefault();seek(frame+(k==='arrowleft'?-1:1))}
 if(k==='b')$('bones').click();
});
window.onresize=()=>{
 paintRevision++;
 if(tab==='play'&&!captured.size&&pointer.releasedAt==null&&clock()-player.landAt>.5){resetStage();return}
 // Moving a window between displays can resize it during pointer capture.
 if(tab==='play'){
   pointer.x=clamp(pointer.x,0,stage.clientWidth);pointer.y=clamp(pointer.y,0,stage.clientHeight);
 }
 requestTick();
};
let pendingFrame=0,restTimer=0,desktopSuspended=false;
// Keep one wake-up for a resting pet. Input preempts it immediately.
// A paused atlas has no clock at all until a control or resize invalidates it.
function requestTick(){
 if(restTimer){clearTimeout(restTimer);restTimer=0}
 if(!pendingFrame&&!document.hidden&&!desktopSuspended)pendingFrame=requestAnimationFrame(tick);
}
function resting(now){
 return tab==='play'&&!pointer.buttons&&!pointer.down&&!pointer.wheel&&!volumePending&&manual<0&&
   !demoLength&&now-player.moved>.5&&now-player.landAt>.5&&['idle','sit','sleep'].includes(player.key)&&
   !player.blend&&player.x===pointer.x&&player.y===pointer.y;
}

function tick(){
 pendingFrame=0;
 let now=clock(),dt=clamp(now-last,0,.3);
 if(document.hidden||desktopSuspended)return;
 if(previewsDirty){
   previewsDirty=false;drawDock();
   if(tab==='sheet')buildStrip();
 }
 if(tab==='play'&&now-demoAt>=demoLength)demoLength=0;
 if((tab==='play'||playing)&&dt<(opts.energy?.028:.0075)){requestTick();return}
 last=now;
 if(tab==='play')stageTick(now,dt);else modelTick(dt);
 if(resting(now)){
   const delay=player.key==='sleep'?(opts.energy?250:180):68;
   restTimer=setTimeout(()=>{restTimer=0;requestTick()},delay);
 }else if(tab==='play'||playing)requestTick();
}
function suspend(){
 cancelAnimationFrame(pendingFrame);pendingFrame=0;
 clearTimeout(restTimer);restTimer=0;
 cancelInput();
}
function resume(){last=clock();requestTick()}
// The embedded window can stay visible while the Mac sleeps or locks.
// Page visibility and the desktop suspension are independent gates.
if(native)window.desktopSleep=asleep=>{
 if(desktopSuspended===asleep)return;
 desktopSuspended=asleep;recoverAudio();
 if(asleep)suspend();else resume();
};
document.addEventListener('visibilitychange',()=>{
 if(document.hidden)suspend();else {recoverAudio();resume()}
});
window.addEventListener('pagehide',()=>{recoverAudio();suspend()});
window.addEventListener('pageshow',()=>{recoverAudio();resume()});
paintToy();updatePrefs();mode('play');
