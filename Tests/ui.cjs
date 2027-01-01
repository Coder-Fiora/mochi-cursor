const {chromium}=require('../.build/node_modules/playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:true});
 try{
 const p=await b.newPage({viewport:{width:1160,height:750},acceptDownloads:true});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 p.setDefaultTimeout(4500);
 await p.goto('file://'+process.cwd()+'/Playground.html');
 await p.waitForTimeout(500);
 await p.screenshot({path:'.build/live.png'});
 const wait=key=>p.waitForFunction(k=>player.key===k,key);
 await p.mouse.move(460,315);await p.mouse.move(490,326,{steps:3});
 for(const [button,key] of [['left','left'],['right','right'],['middle','both']]){
   await p.mouse.down({button});await wait(key);await p.waitForTimeout(300);
   assert.equal(await p.evaluate(()=>player.prev.t),.41);await p.mouse.up({button});
 }
 await p.mouse.wheel(0,200);await wait('roll');
 await p.mouse.move(882,427);await p.mouse.down();await p.mouse.move(790,414,{steps:5});
 await wait('stretch');assert.ok(await p.evaluate(()=>player.drag));
 await p.waitForTimeout(850);
 const phase=await p.evaluate(()=>player.prev.t);
 await p.waitForFunction(t=>player.drag&&Math.abs(player.prev.t-t)>.12,phase);
 await p.mouse.up();
 await p.waitForFunction(()=>!player.drag&&player.key!=='stretch');
 await p.mouse.click(184,200);await wait('load');
 // The loading click and a previous landing can still be in cooldown.
 await p.waitForFunction(()=>clock()-voiceAt>.32);
 await p.keyboard.press('m');await wait('meow');
 await p.waitForFunction(()=>document.getElementById('voice').currentTime>0);
 await p.click('#coats button:nth-child(2)');await p.click('#settings');await p.selectOption('#nap','8');
 await p.click('#close');await p.reload();
 assert.equal(await p.evaluate(()=>opts.coat),1); assert.equal(await p.evaluate(()=>opts.nap),8);
 await p.click('#goSheet');
 const n=await p.locator('#clips button').count();assert.equal(n,20);
 // Playing uses intermediate samples, while pause and seek are frame exact.
 assert.ok(await p.evaluate(()=>{
   choose(clips[1]);modelTick(.005)
   const one=renderedModel
   modelTick(.005)
   const advancing=frame===0 && renderedModel!==one
   seek(0);modelTick(0)
   const paused=renderedModel
   modelTick(.02)
   return advancing && frame===0 && paused===renderedModel
 }))

 let frameCount=0;
 for(let j=0;j<n;j++){
    await p.locator('#clips button').nth(j).click();
    const count=await p.locator('#frames button').count();frameCount+=count;
    await p.locator('#frames button').first().click();
    await p.click('#prev');assert.equal(await p.evaluate(()=>frame),count-1);
    await p.keyboard.press('ArrowRight');assert.equal(await p.evaluate(()=>frame),0)
 }
 assert.equal(frameCount,586);
 await p.click('#bones');
 assert.equal(await p.evaluate(()=>bones),true);
 await p.click('#speeds button:first-child');assert.equal(await p.evaluate(()=>speed),.25);
 await p.locator("#clips button").nth(15).click();for(let id of ["save","saveSheet"]){
   const [file]=await Promise.all([p.waitForEvent('download'),p.click('#'+id)]);
   const data=fs.readFileSync(await file.path());
   assert.equal(data.readUInt32BE(16),id==='save'?1024:2560);assert.equal(data.readUInt32BE(20),id==='save'?1024:960);
 }
 await p.click('#goPlay');
 await p.click('#settings');await p.click('#restore');await p.click('#close');
 await p.setViewportSize({width:390,height:844});await p.waitForTimeout(250);
 await p.screenshot({path:'.build/phone.png'});
 assert.equal(await p.evaluate(()=>document.body.scrollWidth),390);
 await p.click('#goSheet');assert.equal(await p.evaluate(()=>document.body.scrollWidth),390);
 assert.deepEqual(errors,[]);
 console.log('PASS browser pointer, hold, drag, sound, scroll, prefs, all 586 inspector frames, keyboard, PNG + sprite sheet, mobile layout');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
