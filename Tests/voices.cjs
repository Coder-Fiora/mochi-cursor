const {chromium}=require('../.build/node_modules/playwright-core')
const assert=require('node:assert/strict'),fs=require('node:fs')
const sounds=['shiba','corgi','bunny','hamster','fox','panda']
require('../Web/engine.js')
// Compare the complete mixed bytes with the expected source and event.
// Fix only the random variation for this cross-runtime comparison.
Math.random=()=>.5
function expected(name){
  const reply=name.endsWith('_reply')||name==='purr'
  const which=sounds.indexOf(name.replace('_reply',''))
  const data=fs.readFileSync('Assets/'+name+'.wav')
  const wav=voiceWave(data,reply?2:1,which<0?0:8+which,2)
  return 'data:audio/wav;base64,'+Buffer.from(wav).toString('base64')
}
;(async()=>{
 const browser=await chromium.launch({channel:'chrome'})
 try{
  const p=await browser.newPage()
  await p.addInitScript(()=>{Math.random=()=>.5})
  p.setDefaultTimeout(3500)
  const errors=[];p.on('pageerror',e=>errors.push(e.message))
  await p.goto('file://'+process.cwd()+'/Playground.html')
  await p.click('#settings')
  await p.selectOption('#voiceID','2')
  await p.locator('#soundVolume').fill('37')
  assert.equal(await p.evaluate(()=>$('voice').volume),.37)
  await p.reload()
  await p.click('#settings')
  assert.equal(await p.inputValue('#soundVolume'),'37')
  const ready=()=>p.waitForFunction(()=>clock()-voiceAt>.13)
  const check=async name=>{
   await p.waitForFunction(src=>{
    const a=document.getElementById('voice')
    return a.src===src && a.readyState>=2 && a.currentTime>0 && !a.paused
   },expected(name))
  }
  for(const [i,n] of sounds.entries()){
   await p.evaluate(coat=>commit({coat}),i+8)
   assert.ok(await p.isHidden('#voiceID'))
   await ready()
   await p.click('#listen')
   await check(n)
   await ready()
   await p.evaluate(()=>playVoice(true))
   await check(n+'_reply')
   await ready()
   await p.evaluate(()=>window.volumeChange())
   await check(n)
   await p.evaluate(()=>{commit({sound:false});playVoice();playVoice(true)})
   assert.ok(await p.evaluate(()=>$('voice').paused&&!$('voice').hasAttribute('src')&&$('listen').disabled))
   await p.evaluate(()=>commit({sound:true}))
  }
  await p.evaluate(()=>commit({coat:0}))
  assert.ok(await p.isVisible('#voiceID'))
  assert.equal(await p.inputValue('#voiceID'),'2')
  await ready()
  await p.click('#listen')
  await check('soft')
  await ready()
  await p.evaluate(()=>playVoice(true))
  await check('purr')
  await p.locator('#soundVolume').fill('0')
  assert.ok(await p.evaluate(()=>$('voice').paused&&$('listen').disabled))
  await p.locator('#soundVolume').fill('55')
  await ready()
  await p.evaluate(()=>{for(let i=0;i<50;i++)playCue(Cue.tap)})
  await p.waitForFunction(()=>playingCue===Cue.none&&!$('voice').hasAttribute('src'))
  assert.equal(await p.evaluate(()=>$('voice').volume),.55)
  assert.deepEqual(errors,[])
  console.log('PASS six species, previews, shake responses, volume persistence, mute, cleanup and cat settings')
 }finally{await browser.close()}
})()
