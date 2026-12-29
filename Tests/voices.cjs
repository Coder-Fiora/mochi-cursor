const {chromium}=require('../.build/node_modules/playwright-core')
const assert=require('node:assert/strict'),fs=require('node:fs')
const sounds=['shiba','corgi','bunny','hamster','fox','panda']
const expected=name=>'data:audio/wav;base64,'+fs.readFileSync('Assets/'+name+'.wav').toString('base64')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome'})
 try{
  const p=await browser.newPage()
  p.setDefaultTimeout(3500)
  const errors=[];p.on('pageerror',e=>errors.push(e.message))
  await p.goto('file://'+process.cwd()+'/Playground.html')
  await p.click('#settings')
  await p.selectOption('#voiceID','2')
  const check=async name=>{
   await p.waitForFunction(src=>{
    const a=document.getElementById('voice')
    return a.src===src && a.readyState>=2 && a.currentTime>0 && !a.paused
   },expected(name))
  }
  for(const [i,n] of sounds.entries()){
   await p.evaluate(coat=>commit({coat}),i+8)
   assert.ok(await p.isHidden('#voiceID'))
   await p.click('#listen')
   await check(n)
   await p.evaluate(()=>playVoice(true))
   await check(n+'_reply')
   await p.evaluate(()=>window.volumeChange())
   await check(n)
   await p.evaluate(()=>{commit({sound:false});playVoice();playVoice(true)})
   assert.ok(await p.evaluate(()=>$('voice').paused))
   await p.evaluate(()=>commit({sound:true}))
  }
  await p.evaluate(()=>commit({coat:0}))
  assert.ok(await p.isVisible('#voiceID'))
  assert.equal(await p.inputValue('#voiceID'),'2')
  await p.click('#listen')
  await check('soft')
  await p.evaluate(()=>playVoice(true))
  await check('purr')
  assert.deepEqual(errors,[])
  console.log('PASS six species, previews, shake responses, volume changes, mute and cat settings')
 }finally{await browser.close()}
})()
