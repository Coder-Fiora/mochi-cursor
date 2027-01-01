'use strict';
// Drive the real pointer handlers and animation clock without a window server.
// The canvas/audio doubles capture commands only. The browser suites still
// cover media decoding, pointer capture, layout and export.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=name=>fs.readFileSync(__dirname+'/../Web/'+name+'.js','utf8');
const app=source('app').replace(/([A-Z_]+)_WAV/g,(_,name)=>
 fs.readFileSync(__dirname+'/../Assets/'+name.toLowerCase()+'.wav','base64'));
const noop=()=>{};
(async()=>{
for(const embedded of [false,true]){
 let now=0,next=1,events=[],renders=0,calls=0,balls=0;
 const nodes=new Map(),listeners={},raf=new Map(),timers=new Map(),messages=[];
 // The dock and the live stage can paint on the same animation frame.
 // Match the browser's distinct contexts when collecting scene commands.
 const canvasContext=()=>new Proxy({}, {get:(obj,key)=>obj[key]||noop});
 const context=canvasContext(),sceneContext=canvasContext();
 function element(id){
   return {
     id,style:{},children:[],classList:{toggle:noop},hidden:true,
     append(child){this.children.push(child)},prepend(child){this.firstChild=child},
     setAttribute:noop,replaceChildren(){this.children=[]},setPointerCapture:noop,
     click(){this.onclick?.()},
     removeAttribute(name){delete this[name]},
     addEventListener(key,fn){this['on'+key]=fn},
     getContext(){if(id==='scene'){renders++;return sceneContext}if(id==='ball')balls++;return context},
     clientWidth:960,clientHeight:600,
     getBoundingClientRect(){
       const left=id==='ball'?740:id==='loading'?40:0;
       return {left,top:0,right:left+70,bottom:70,width:960,height:600};
     },
     play(){
       this.paused=this.ended=false;this.currentTime=0;
       const wav=Buffer.from(this.src.split(',')[1],'base64'),data=wav.indexOf('data');
       this.duration=wav.readUInt32LE(data+4)/wav.readUInt32LE(28);
       assert.equal(wav.readInt16LE(wav.length-2),0);
       events.push(get('playingCue'));return Promise.resolve()
     },
     paused:true,pause(){this.paused=true},load(){this.ended=false}
   };
 }
 const node=id=>{if(!nodes.has(id))nodes.set(id,element(id));return nodes.get(id)};
 node('pages').children=[element(),element(),element()];
 const storage=new Map();
 const window={scrollTo:noop,addEventListener:(key,fn)=>listeners[key]=fn};
 if(embedded)window.webkit={messageHandlers:{pet:{postMessage(m){messages.push(m);if(m.voice)events.push(m.cue)}}}};
 const env=vm.createContext({
   window,document:{body:element(),getElementById:node,createElement:element,
                    querySelectorAll:()=>[],addEventListener:(key,fn)=>listeners[key]=fn},
   localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
   atob,btoa,performance:{now:()=>now*1000},devicePixelRatio:1,
   requestAnimationFrame(fn){raf.set(++next,fn);return next},cancelAnimationFrame:id=>raf.delete(id),
   setTimeout(fn,ms){timers.set(++next,{fn,at:now+ms/1000});return next},clearTimeout:id=>timers.delete(id)
 });
 const get=code=>vm.runInContext(code,env);
 let scripts;
 if(process.env.MOCHI_PACKAGED){
   const html=fs.readFileSync(__dirname+'/../'+(embedded?'.build/MochiDesktop.html':'Playground.html'),'utf8');
   scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
   assert.equal(scripts.length,2);
   assert.equal(scripts[0],source('engine'));
   assert.equal(scripts[1],embedded?source('app').replace(/([A-Z_]+)_WAV/g,''):app);
 }
 get(scripts?scripts[0]:source('engine'));
 const replay=!embedded&&process.env.MOCHI_REPLAY;
 let painted=null;
 if(replay){
   const paint=env.Mochi.paint;
   env.Mochi.paint=(ctx,data)=>{if(painted&&ctx===sceneContext)painted.push(data);paint(ctx,data)};
 }
 get(scripts?scripts[1]:app);
 function tick(n,fps=60){
   while(n--){
     now+=1/fps;
     for(const [id,timer] of [...timers])if(now>=timer.at){timers.delete(id);timer.fn()}
     const voice=node('voice');
     if(!voice.paused&&(voice.currentTime+=1/fps)>=voice.duration){
        voice.paused=voice.ended=true;voice.onended();
        assert.equal(voice.src,undefined);assert.equal(get('playingCue'),0);
     }
     assert.ok(raf.size<=1);
     const batch=[...raf.values()];raf.clear();calls+=batch.length;batch.forEach(fn=>fn());
   }
 }
 function pointer(kind,x,y=240,type='mouse',mask=kind==='up'?0:1){
   node('stage')['onpointer'+kind]({type:'pointer'+kind,pointerType:type,
     clientX:x,clientY:y,button:0,buttons:mask,pointerId:1,preventDefault:noop});
 }
 get('commit({coat:11,energy:true})');
 pointer('down',420);tick(34);
 assert.equal(get('player.key'),'left');
 pointer('move',472);tick(70);
 assert.ok(get('player.drag'));
 const phase=get('player.prev.t');tick(10);
 assert.notEqual(get('player.prev.t'),phase);
 if(!embedded)assert.ok(node('voice').paused);
 pointer('up',472);tick(22);
 assert.deepEqual(events,[4,5]);tick(42);
 pointer('down',410,200,'touch');tick(36);
 assert.equal(get('player.key'),'right');
 pointer('move',450,200,'touch');tick(60);
 assert.ok(get('player.drag'));
 pointer('up',450,200,'touch');tick(48);
 assert.deepEqual(events,[4,5,4,5]);
 pointer('down',762,34);tick(24);
 assert.ok(get('grab&&player.drag'));
 const priorBalls=balls;
 for(let i=0;i<80;i++)pointer('move',740-i,100);
 tick(2);assert.equal(balls,priorBalls+1);
 pointer('cancel',762,34);tick(20);
 assert.ok(!get('grab||player.drag||pointer.buttons'));
 assert.deepEqual(events,[4,5,4,5,4]);
 events=[];
 pointer('down',330);pointer('move',380);tick(3);
 assert.ok(get('player.drag'));
 listeners.blur();tick(20);
 assert.deepEqual(events,[4]);
 get('commit({sound:false});demo(4)');tick(60);
 assert.ok(get('player.drag'));
 tick(170);
 assert.ok(!get('player.drag'));
 assert.deepEqual(events,[4]);
 get('commit({sound:true,purr:false});playVoice(true)');
 assert.deepEqual(events,[4]);
 pointer('down',412);pointer('up',412);tick(4);
 assert.deepEqual(events,[4,3]);
 get('playVoice()');assert.deepEqual(events,[4,3]);
 tick(8);
 get('playVoice();playVoice();playVoice()');
 assert.deepEqual(events,[4,3,1]);
 for(let coat=8;coat<=13;coat++){
   events=[];
   get('resetStage();commit({coat:'+coat+',energy:'+(coat%2===0)+'})');
   pointer('down',350);tick(32);
   pointer('move',410);tick(5);
   assert.ok(get('player.drag'));
   pointer('up',410);tick(40);
   assert.deepEqual(events,[4,5]);
   if(!embedded)assert.ok(Math.abs(node('voice').duration-.31)<.001&&node('voice').paused);
 }
 console.log('PASS '+(embedded?'WK message':'Web media')+' simulation, all six short drags, hold, touch, grab, cancel, demo, mute and click');

 const slider=node('soundVolume'),voice=node('voice');
 function volume(value){slider.oninput({target:{value}})}
 events=[];
 get('playVoice()');
 volume(37);assert.equal(voice.volume,.37);
 assert.equal(node('volumeValue').textContent,'37%');
 if(embedded)assert.equal(messages.at(-1).soundVolume,37);
 volume(0);tick(30);node('listen').onclick();
 assert.ok(voice.paused&&node('listen').disabled);
 assert.equal(voice.src,undefined);
 if(embedded)assert.ok(messages.at(-1).stopPreview);
 volume(53);node('listen').onclick();node('sound').onclick();
 tick(22);node('listen').onclick();get('playVoice();playCue(Cue.land)');
 assert.equal(get('opts.sound'),false);
 assert.deepEqual(events,[1,1]);
 node('sound').onclick();
 assert.equal(voice.volume,.53);
 get('window.appState({soundVolume:120});window.appState({soundVolume:true})');
 assert.equal(get('opts.soundVolume'),53);
 events=[];tick(30);
 for(let i=0;i<120;i++){get('playVoice();playCue(Cue.tap);playCue(Cue.lift)');tick(1)}
 assert.ok(events.length>0&&events.length<=16);
 listeners.blur();
 assert.ok(voice.paused&&voice.src===undefined);
 get("commit({energy:false,nap:8,sound:false});resetStage()");tick(540);
 assert.equal(get('player.key'),'sleep');
 const idle=calls;tick(120);
 assert.ok(calls-idle>=8&&calls-idle<=12);
 const sleeping=calls-idle;
 pointer('down',450);tick(1);
 assert.equal(get('pointer.buttons'),1);
 pointer('move',530);tick(20);
 assert.ok(get('player.drag'));
 const counts=[];
 for(const eco of [false,true]){
   get('commit({energy:'+eco+'})');
   const prior=renders;tick(120,120);counts.push(renders-prior);
 }
 assert.deepEqual(counts,[120,30]);
 get("mode('sheet');seek(5)");tick(5);
 assert.equal(raf.size+timers.size,0);
 node('next').onclick();tick(2);
 assert.equal(get('frame'),6);assert.equal(raf.size,0);
 get("mode('play');notice('test')");pointer('down',300,230,'touch');
 for(let i=0;i<30;i++){
   env.document.hidden=true;listeners.visibilitychange();listeners.pagehide();
   assert.equal(raf.size+timers.size,0);assert.equal(get('touches.size'),0);
   env.document.hidden=false;listeners.visibilitychange();listeners.pageshow();
   assert.equal(raf.size,1);
 }
 console.log('PASS mute, volume, mixed bursts, media cleanup, 30 hide/resume cycles, simulated 120 Hz hold '+counts.join('/')+' FPS, sleep '+sleeping+' callbacks/2s, paused atlas 0');
 // Exercise the actual listeners and animation clock, including a captured
 // pointer leaving the canvas and a release after a complete revolution.
 for(let coat=8;coat<=13;coat++){
   get('commit({sound:true,energy:false,coat:'+coat+'});resetStage()');
   events=[];tick(24);
   pointer('down',600,300);tick(1);
   for(let j=1;j<=60;j++){
     const a=j*Math.PI/30*(coat%2?1:-1);
     pointer('move',480+120*Math.cos(a),300+120*Math.sin(a));tick(1);
     assert.equal(get('player.key'),'stretch');
   }
   pointer('up',600,300);tick(34);
   assert.equal(get('player.key'),'dizzy');
   assert.deepEqual(events,[4,5]);
   tick(36);events=[];
   pointer('down',520,300);tick(2);
   pointer('move',-120,800);tick(30);
   assert.ok(get('pointer.x===0&&pointer.y===600&&player.drag'));
   pointer('up',-120,800);tick(38);
   assert.ok(get('!pointer.active&&!player.drag'));
   assert.deepEqual(events,[4,5]);
 }
 console.log('PASS six stage circles and off-stage releases with exactly one lift/land pair each');
 if(!embedded){
   const flush=()=>new Promise(resolve=>setImmediate(resolve));
   await flush();
   env.document.hasFocus=()=>true;
   const original=voice.play;
   for(const ok of [true,false]){
     get('recoverAudio()');
     let finish;
     voice.play=()=>new Promise((resolve,reject)=>{finish=ok?resolve:reject});
     get('unlockAudio()');
     assert.ok(voice.muted&&get('audioUnlocking'));
     voice.play=original;node('listen').onclick();
     const src=voice.src;
     assert.ok(src&&!voice.paused&&!voice.muted);
     finish();await flush();
     assert.ok(voice.src===src&&!voice.paused&&!voice.muted&&get('audioUnlocked'));
     listeners.blur();assert.ok(!voice.src&&voice.paused);
   }
   for(const sync of [true,false]){
     get('recoverAudio()');
     voice.play=()=>{if(sync)throw Error('test rejection');return Promise.reject(Error('test rejection'))};
     node('listen').onclick();await flush();
     assert.ok(voice.paused&&!voice.src&&!voice.muted);
     voice.play=original;node('listen').onclick();await flush();
     assert.ok(!voice.paused&&voice.src&&!voice.muted);
   }
   get('recoverAudio()');
   let complete;
   voice.play=()=>new Promise(resolve=>{complete=resolve});
   get('unlockAudio()');listeners.pagehide();listeners.pageshow();complete();await flush();
   assert.ok(voice.paused&&!voice.src&&!voice.muted&&!get('audioUnlocking||audioUnlocked'));
   voice.play=original;delete env.document.hasFocus;
   console.log('PASS real cue supersedes delayed unlock, rejected play retries, suspended unlock is discarded');
 }
 // Compare real stage submissions with the compiled Swift renderer. Test
 // the CSS placement and canvas scale separately from the local geometry.
 if(replay){
   const {execFileSync}=require('node:child_process');
   const scene=node('scene'),size=325;
   let frames=0,maxError=0,values=0,scale;
   const close=(a,b,label)=>{
     const error=Math.abs(a-b);
     if(!(error<1e-6))assert.fail(label+' at frame '+frames+' ('+a+' vs '+b+')');
     maxError=Math.max(maxError,error);values++;
   };
   sceneContext.scale=(x,y)=>{if(!scale)scale=[x,y]};
   get('Math.random=()=>.5');
   for(let coat=8;coat<=13;coat++)for(const fps of [30,60]){
     const eco=fps===30,dir=(coat%2?1:-1)*(eco?1:-1),distance=[50,100,160][(coat+Number(eco))%3];
     env.devicePixelRatio=eco?2:1.5;
     get('recoverAudio();resetStage();commit({purr:true,sound:true,soundVolume:100,nap:25,energy:'+eco+',coat:'+coat+',distance:'+distance+'})');
     events=[];
     const inputs=[],web=[];
     const step=(x,y,mask,down=0)=>{
       const count=events.length;
       if(mask!==1||down||x!==inputs.at(-1)?.[1]||y!==inputs.at(-1)?.[2])
          pointer(down?'down':!mask&&inputs.at(-1)?.[3]?'up':'move',x,y,'mouse',mask);
       painted=[];scale=null;tick(1,fps);
       assert.equal(painted.length,get('player.drag')?2:1);
       close(scale[0]*parseInt(scene.style.width)/scene.width,size/96,'CSS scale');
       assert.equal(scale[0],scale[1]);
       const xy=scene.style.transform.match(/translate3d\(([^p]+)px,([^p]+)px/);
       const cx=Number(xy[1])+parseInt(scene.style.width)/2;
       const cy=Number(xy[2])+parseInt(scene.style.height)/2;
       web.push({body:painted.at(-1),toy:painted.length>1?painted[0]:[],x:cx-x,y:cy-y,
                 cue:events.length>count?events.at(-1):0,id:get('byKey[player.key].id')});
       inputs.push([get('clock()'),x,y,mask,down,0,false,25,size,coat,x,y,960-x,600-y,-1,true,
                    [0,0,0,0,100,distance,1]]);
       painted=null;
     };
     step(480,300,1,1);
     for(let i=0;i<fps/2;i++)step(480,300,1);
     for(let i=0;i<fps*3;i++)step(480+dir*24,300,1);
     for(let i=1;i<=fps;i++){
       const a=4*Math.PI*i/fps;
       const dx=(eco?515:205)*Math.sin(a),dy=(eco?380:110)*Math.sin(a);
       step(Math.max(0,Math.min(960,480+dir*(24+dx))),Math.max(0,Math.min(600,300+dy)),1);
     }
     const x=480+dir*36;
     for(let i=0;i<fps;i++)step(x,292,0);
     for(let i=1;i<=7;i++)step(x+20*(i%2),292,0);
     for(let i=0;i<fps*3;i++)step(x+20,292,0);
     assert.deepEqual(events,[4,5,2]);
     const out=execFileSync(replay,{input:JSON.stringify(inputs),maxBuffer:32*1024*1024});
     let pos=0;
     const read=()=>{
       const n=out.readUInt32LE(pos);pos+=4;
       const block=out.subarray(pos,pos+n);pos+=n;
       assert.equal(block.length,n);return block;
     };
     for(const row of web){
       const data=read(),n=data.length/8;
       const val=i=>data.readDoubleLE(8*i);
       close(val(0),row.x,'offset X');close(val(1),row.y,'offset Y');
       assert.equal(val(2),row.cue);assert.equal(val(4),row.id);
       assert.equal(val(5),row.body.length);assert.equal(n,6+row.body.length+row.toy.length);
       let j=6;
       for(const layer of [row.body,row.toy])for(const v of layer)close(val(j++),v,'draw');
       frames++;
     }
     for(let cue=1;cue<=5;cue++){
       get('resetVoice();playCue('+cue+')');
       const wav=Buffer.from(node('voice').src.split(',')[1],'base64');
       const native=read();
       assert.equal(native.length,wav.length);
       const start=wav.indexOf('data')+8;
       assert.ok(wav.subarray(0,start).equals(native.subarray(0,start)));
       for(let j=start;j<wav.length;j+=2)
         assert.ok(Math.abs(wav.readInt16LE(j)-native.readInt16LE(j))<=1,'PCM mismatch');
     }
     assert.equal(pos,out.length);assert.equal(get('voiceSources.size'),2);get('recoverAudio()');
   }
   delete sceneContext.scale;
   console.log('PASS Swift/JSCore vs Web, '+frames+' frames, '+values+' values, max error '+maxError+', 60 WAVs within one PCM unit');
 }
 // Optional repeatable JS/DOM scheduling probe. Canvas calls are simulated,
 // so this measures retained JS state and frame submission, not GPU or layout.
 if(global.gc&&!embedded){
   const memory=[],costs=[];
   const select=new vm.Script('commit({coat:nextCoat,energy:false,sound:true});resetStage()');
   const start=renders;
   for(let pass=0;pass<5;pass++){
     for(const coat of [0,8,9,10,11,12,13]){
       env.nextCoat=coat;select.runInContext(env);
       pointer('down',450);tick(1);
       for(let i=1;i<=240;i++){
         if(i<=120)pointer('move',450+150*Math.sin(i*.23),310+70*Math.cos(i*.23));
         const before=performance.now();
         tick(1);
         costs.push(performance.now()-before);
       }
       pointer('up',450);tick(50);
       assert.equal(voice.src,undefined);
       assert.equal(raf.size+timers.size,1);
     }
     events.length=0;
     global.gc();
     memory.push(process.memoryUsage().heapUsed/1048576);
   }
   costs.sort((a,b)=>a-b);
   assert.ok(renders-start>=costs.length);
   assert.ok(memory.at(-1)-memory[1]<3,'retained JS heap grew by 3 MiB after warm-up');
   console.log('PASS '+costs.length+' simulated drag frames, p95 JS submission '+costs[Math.floor(costs.length*.95)].toFixed(3)+' ms, post-GC heap MiB '+memory.map(v=>v.toFixed(2)).join(', '));
 }
 // Coalesced presses must retain order even at 30 FPS. A normal
 // lostpointercapture follows pointerup and must not cancel the release.
 const stage=node('stage');
 const lost=()=>stage.onlostpointercapture({pointerId:1});
 const tap=(x,type)=>{pointer('down',x,240,type);pointer('up',x,240,type);lost()};
 for(const type of ['mouse','touch']){
   for(const eco of [false,true]){
     get('cancelInput();resetStage();commit({coat:8,energy:'+eco+',sound:true})');
     tick(5);events=[];
     tap(380,type);now+=.012;tap(380,type);tick(3);
     assert.equal(get('player.key'),'roll');
     assert.deepEqual(events,[3]);
     tick(60);events=[];
     pointer('down',420,240,type);pointer('move',520,240,type);pointer('up',525,240,type);lost();
     tick(25);assert.deepEqual(events,[4,5]);
     pointer('down',410,240,type);pointer('up',500,240,type);tick(3);
     tap(500,type);tick(3);assert.equal(get('player.key'),'left');
     get('commit({coat:9})');tap(500,type);tick(3);
     assert.equal(get('player.key'),'left');
     tick(60);events=[];
     pointer('down',330,240,type);tick(2);pointer('move',450,240,type);tick(4);
     window.onresize();tick(4);
     assert.ok(get('player.drag'));lost();tick(30);
     pointer('move',455,240,type);pointer('up',455,240,type);tick(4);
     assert.ok(get('!player.drag&&!pointer.buttons&&!captured.size&&!touches.size'));
     assert.deepEqual(events,[4]);
   }
 }
 // A pointer can already be moving the other way by the next repaint.
 // That movement is not part of the throw. Resizing cannot cancel contact.
 for(let coat=8;coat<=13;coat++){
   get('cancelInput();resetStage();commit({sound:true,energy:true,coat:'+coat+'})');
   tick(4);events=[];
   get('demo(4);commit({coat:'+(coat===13?8:coat+1)+'})');tick(3);
   assert.ok(get('!demoLength&&!player.drag'));assert.deepEqual(events,[]);
   get('commit({coat:'+coat+'})');
   pointer('down',360);tick(3);pointer('move',420);tick(30);
   now+=.012;pointer('up',490);now+=.002;pointer('move',300,240,'mouse',0);
   tick(3);
   assert.ok(get('!player.drag&&player.vx>0'),'post-release move reversed the throw');
   window.onresize();tick(30);assert.deepEqual(events,[4,5]);
   tick(40);events=[];
   pointer('down',410);tick(3);pointer('move',462);tick(18);
   pointer('up',462);get('commit({coat:'+(coat===13?8:coat+1)+'})');tick(36);
   assert.deepEqual(events,[4]);
   // A wheel event after lost capture can still carry the old button mask.
   pointer('down',300);tick(3);lost();
   stage.onwheel({type:'wheel',buttons:1,deltaY:1,clientX:310,clientY:240,preventDefault:noop});
   tick(3);assert.ok(get('!pointer.buttons&&!player.press&&player.key==="roll"'));
 }
 console.log('PASS six post-release reversals, resize during rebound, coat switch before contact and wheel after capture loss');
 // Invalidate thumbnail canvases only when their drawing inputs change.
 get("cancelInput();resetStage();commit({coat:13});$('prefs').hidden=$('closet').hidden=false;wardrobe()");
 tick(4);
 get('const savedDraw=drawSprite;let portraitsDrawn=0,tilesDrawn=0;drawSprite=(cv,...args)=>{if(cv.width===145)portraitsDrawn++;if(cv.width===180)tilesDrawn++;savedDraw(cv,...args)}');
 for(let batch=0;batch<28;batch++){
   for(let i=0;i<5;i++){
     const coat=(5*batch+i)%14;
     get('commit({coat:'+coat+'})');
     assert.equal(get('voiceCoat'),coat);
     assert.ok(get('!playingCue&&!voiceSources.size'));
   }
   tick(1);
 }
 assert.equal(get('portraitsDrawn'),0);
 assert.equal(get('tilesDrawn'),28*11);
 get('commit({accessory:1})');tick(3);
 assert.equal(get('portraitsDrawn'),14);
 get("drawSprite=savedDraw;$('prefs').hidden=true");
 console.log('PASS coalesced mouse/touch, lost capture, resize, 140 switches, 0 redundant portrait paints, 308 dock tiles');
 if(embedded){
   for(let i=0;i<100;i++){
     pointer('down',400,260,'touch');tick(2);pointer('move',475,260,'touch');tick(3);
     assert.ok(get('player.drag'));
     window.desktopSleep(true);events=[];
     env.document.hidden=true;listeners.visibilitychange();now+=3600;
     env.document.hidden=false;listeners.visibilitychange();window.volumeChange();
     pointer('down',400);stage.onwheel({deltaY:1,preventDefault:noop});
     listeners.keydown({key:'m',target:{tagName:'BODY'}});
     assert.ok(get('manual<0&&!demoLength'));
     assert.equal(raf.size+timers.size,0);
     window.desktopSleep(false);assert.equal(raf.size,1);
     tick(6);
     assert.ok(get('!pointer.buttons&&!captured.size&&!touches.size&&!player.drag&&!volumePending'));
     assert.deepEqual(events,[]);
   }
   get('playVoice()');assert.equal(get('playingCue'),1);
   window.desktopSleep(false);assert.equal(get('playingCue'),1);
   console.log('PASS 100 simulated embedded desktop sleep/wake cycles with overlapping visibility changes, no stale input');
 }
 // Exercise the controls even on hosts without a browser. This checks
 // events and preference writes, not layout, PNG encoding or audio output.
 const key=k=>listeners.keydown({key:k,target:{tagName:'BODY'},preventDefault:noop});
 node('more').click();
 assert.ok(!node('closet').hidden&&!node('prefs').hidden);
 assert.equal(node('portraits').children.length,14);
 for(let coat=8;coat<14;coat++){
   node('portraits').children[coat].click();
   assert.equal(get('opts.coat'),coat);
   assert.equal(node('voiceLabel').textContent,env.Mochi.coats[coat][0]+'叫声');
   assert.ok(node('voiceID').hidden);
   if(embedded)assert.ok(messages.some(m=>m.coat===coat));
   else assert.equal(JSON.parse(storage.get('mochi.settings.v1')).coat,coat);
 }
 node('settings').click();assert.ok(!node('general').hidden);
 node('pages').children[2].click();
 assert.ok(!node('tips').hidden&&node('tips').innerHTML.includes('毛线球'));
 node('close').click();
 get('commit({sound:false})');key('s');tick(3);
 const buttons=node('clips').children;
 assert.equal(buttons.length,20);
 let inspected=0;
 for(const [id,b] of buttons.entries()){
   b.click();
   const strip=node('frames').children;
   assert.equal(strip.length,env.Mochi.clips[id].n);
   for(const [n,item] of strip.entries()){
     item.click();tick(1);
     assert.equal(get('frame'),n);
     assert.equal(node('timeline').value,n);inspected++;
   }
   key('ArrowRight');assert.equal(get('frame'),0);
   key('ArrowLeft');assert.equal(get('frame'),strip.length-1);
 }
 assert.equal(inspected,586);key('b');assert.ok(get('bones'));
 node('speeds').children[0].click();assert.equal(get('speed'),.25);
 key(' ');assert.ok(get('playing'));key(' ');tick(2);
 assert.ok(!get('playing'));assert.equal(raf.size+timers.size,0);
 key('s');tick(3);assert.ok(get("tab==='play'&&!player.drag"));
 console.log('PASS simulated wardrobe, settings, help, 20 clips, 586 frame selections, wrap, bones, speed and pause');
}
})().catch(error=>{console.error(error);process.exitCode=1});
