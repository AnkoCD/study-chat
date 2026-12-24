import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {readFileSync,existsSync,mkdirSync} from 'node:fs'
import {create} from '../server.mjs'
import {once} from 'node:events'

mkdirSync('checks',{recursive:true})
const port=32872
const {app,db}=create({port})
const insert=chat=>db.prepare('INSERT INTO history VALUES(?,?,?,?)').run(chat.id,chat.title,JSON.stringify(chat.messages),Date.now())
for(const n of ['adhoc','crank','light','math','text']){
  if(existsSync('checks/live-'+n+'.json'))insert(JSON.parse(readFileSync('checks/live-'+n+'.json')))
}
insert({id:'bad',title:'test',messages:[{role:'assistant',text:'```interactive\n{"title":"test","controls":[{"key":"x","label":"x","min":0,"max":2,"value":1}]}\nfunction render(p){while(true){} }\n```'}]})
const service=app.listen(port,'127.0.0.1')
await once(service,'listening')
const b=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{channel:'msedge'})
const p=await b.newPage({viewport:{width:1420,height:990}})
p.setDefaultTimeout(5000)
const errors=[]
p.on('pageerror',e=>errors.push(e.message))
p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,240))})
const $=s=>p.locator(s)
const change=async(label,key)=>p.getByLabel(label,{exact:true}).press(key)
const shot=async name=>{
  await p.evaluate(()=>document.fonts.ready)
  await p.screenshot({path:'checks/'+name+'.png'})
}
const go=async id=>{
  await p.evaluate(v=>localStorage.chat=v,id)
  await p.reload()
  await $('article').waitFor()
  const fig=$('.figure').first()
  if(await fig.count()) await fig.evaluate(el=>el.scrollIntoView({block:'center'}))
}
try{
  await p.goto('http://127.0.0.1:'+port)
  await go('lever')
  await $('.scene svg').waitFor()
  assert.match(await $('.scene').innerText(),/恰好平衡/)
  await shot('lever')
  await change('左侧作用力','Home')
  await p.getByText('右侧下沉',{exact:true}).waitFor()
  await p.getByTitle('放大图形').click()
  assert.equal(await $('.zoom input').first().inputValue(),'5')
  await p.keyboard.press('Escape')
  await go('crank')
  await shot('crank')
  await change('曲柄转角','Home')
  assert.match(await $('.readout').innerText(),/130 mm/)
  await p.getByTitle('播放转动').click()
  await p.waitForFunction(()=>document.querySelector('.parameter input').value!=='0')
  await p.getByTitle('暂停转动').click()
  await go('light')
  await shot('light')
  await change('入射角','End')
  assert.match(await $('.readout').innerText(),/已发生全反射/)
  await p.setViewportSize({width:390,height:844})
  await p.getByTitle('展开侧栏').waitFor()
  await shot('light-phone')
  await p.setViewportSize({width:1420,height:990})
  for(const name of ['adhoc','math','crank','light','text']){
    if(!existsSync('checks/live-'+name+'.json')) continue
    await go('live-'+name)
    if(name==='adhoc'){
      await $('.scene svg').waitFor()
      await shot('generated')
      const input=$('.parameter input').first()
      if(await input.getAttribute('aria-label')==='步骤' && (await $('.scene').innerText()).includes('目标 = 9')){
        assert.match(await $('.scene').innerText(),/7 < 9/)
        await input.press('ArrowRight')
        await p.getByText(/11 > 9/).first().waitFor()
      }
      const old=await $('.scene').innerHTML()
      await input.press('End')
      await p.waitForFunction(v=>document.querySelector('.scene').innerHTML!==v,old)
      await $('.attachment').waitFor()
    } else if(name==='math') {
      await $('.plot').waitFor()
      if(await p.getByLabel('Δx').count())await change('Δx','ArrowLeft')
    } else if(name==='text') assert.equal(await $('.figure').count(),0)
    else await $('.mechanism').waitFor()
    console.log('Verified live replay:',name)
  }
  await go('bad')
  await $('.drawError').waitFor()
  await go('lever')
  await $('.scene svg').waitFor()
  assert.deepEqual(errors,[])
  console.log('Sandbox, playback, zoom, parameter changes, timeout, recovery OK')
} finally {
  await b.close(); service.close();db.close()
}
