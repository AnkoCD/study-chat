import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {create} from '../server.mjs'
import {once} from 'node:events'
const port=32878
const {app,db}=create({port})
const names=['span','reduce','water','piston','pendulum','binary','secant','hooke','balance','words'].filter(n=>existsSync('checks/live-'+n+'.json'))
if(!names.length)throw Error('Run node tests/live.mjs span reduce water piston pendulum binary secant hooke words first')
for(const n of names){
  const chat=JSON.parse(readFileSync('checks/live-'+n+'.json'))
  db.prepare('INSERT INTO history VALUES(?,?,?,?)').run(chat.id,chat.title,JSON.stringify(chat.messages),Date.now())
}
const service=app.listen(port,'127.0.0.1')
await once(service,'listening')
const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{channel:'msedge'})
const p=await browser.newPage({viewport:{width:1400,height:1080}})
p.setDefaultTimeout(4500)
const errors=[]
p.on('pageerror',e=>errors.push(e.message))
const $=s=>p.locator(s).first()
const click=t=>p.getByRole('button',{name:t,exact:true}).first().click()
const shot=async name=>{
  await p.evaluate(()=>document.fonts.ready)
  await $('.figure').screenshot({path:'checks/review-'+name+'.png'})
}
try{
  await p.goto('http://127.0.0.1:'+port)
  for(const w of [1400,375]){
    if(w===375){
      await p.getByTitle('深色模式').click()
      await p.setViewportSize({width:w,height:844})
    }
    for(const n of names){
      await p.evaluate(v=>localStorage.chat='live-'+v,n)
      await p.reload()
      await $('article').waitFor()
      if(n==='words'){assert.equal(await p.locator('.figure').count(),0);continue}
      await $('.figure').evaluate(el=>el.scrollIntoView({block:'center'}))
      await $('.arrayStrip, .scene svg, .plot, .mechanism, .matrix').waitFor()
      await shot(n+w)
      const over=await p.locator('.figbody,.parameter,.readout,.legend,.fighead,.figure').evaluateAll(nodes=>nodes.filter(el=>el.scrollWidth>el.clientWidth+1).map(e=>e.className))
      assert.deepEqual(over,[],n+': overflow '+over)
      const range=$('input[type=range]')
      if(n==='span'){
        await $('.number').click()
        await $('input.number').fill('-2')
        await $('input.number').press('Enter')
        await $('[aria-label="合向量为零"]').waitFor()
      }
      if(n==='water'){
        await click('跳到临界角')
        assert.match(await $('.readout').innerText(),/折射角 90°/)
        await range.press('End')
        assert.match(await $('.readout').innerText(),/全反射/)
      }
      if(n==='piston'){
        await click('左止点')
        assert.match(await $('.readout').innerText(),/瞬时速度为零/)
      }
      if(n==='reduce'){
        await click('原矩阵')
        await click('行最简形')
        assert.ok(await p.locator('.cells .katex').count())
      }
      if(n==='binary'){
        await click('下一步')
        await click('下一步')
        assert.match(await $('.readout').innerText(),/命中下标 5/)
        await range.press('Home')
        assert.match(await $('.steps').innerText(),/第 1/)
      }
      if(n==='secant'){
        assert.match(await $('.readout').innerText(),/割线斜率 ≈ 4.5/)
        for(const el of await p.locator('input[type=range]').all())await el.press('End')
        const visible=await $('.plot').evaluate(el=>{
          const r=el.getBoundingClientRect()
          return [...el.querySelectorAll('ellipse')].filter(e=>{
            const b=e.getBoundingClientRect()
            return b.left>r.left&&b.right<r.right&&b.top>r.top&&b.bottom<r.bottom
          }).length
        })
        assert.equal(visible,2)
      }
      if(n==='pendulum'){
        await range.press('End')
        assert.match(await $('.readout').innerText(),/4.014/)
        await p.getByTitle('播放摆动').click()
        await p.waitForFunction(()=>document.querySelector('.mechanism circle:last-of-type').cx.baseVal.value>240)
        await p.getByTitle('暂停摆动').click()
      }
      if(n==='hooke'&&await $('.scene').count()){
        const initial=await $('.scene').innerText()
        await range.press('End')
        await p.waitForFunction(t=>document.querySelector('.scene').innerText!==t,initial)
      }
      if(n==='balance'){
        await range.press('End')
        await p.locator('input[type=range]').last().press('Home')
        assert.match(await $('.readout').innerText(),/4.9 m/)
      }
      if(w===375)await shot(n+'-end')
      await p.getByTitle('放大图形').click()
      await $('.zoom').waitFor()
      await p.keyboard.press('Escape')
      await $('.inlineFigure').waitFor()
      console.log(w,n,'OK')
    }
  }
  assert.deepEqual(errors,[])
}finally{
  await browser.close();service.close();db.close()
}
