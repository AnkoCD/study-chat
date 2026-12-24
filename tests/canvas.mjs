import {chromium} from 'playwright-core'
import {once} from 'node:events'
import {create} from '../server.mjs'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
mkdirSync('checks',{recursive:true})
const port=32884
const bad='```interactive\n{"title":"坏图","controls":[{"key":"k","label":"k","min":1,"max":3,"value":1}]}\nfunction render(p){return "broken"}\n```'
const labels=bad.replace('return "broken"',`return '<svg viewBox="0 0 300 120"><text x="10" y="25">A</text><text x="10" y="25">B</text><text x="290" y="116">End</text></svg>'`)
const space='```study\n{"type":"space","u":[2,0,1],"v":[0,2,1]}\n```'
let calls=0,repairs=0,last
const {app,db}=create({key:'test',port,answer:async data=>{
  last=data;calls++
  const text=data.question==='坏图'?bad:data.question==='标签'?labels:data.question==='继续'?'保留画布':space
  return [{role:'user',text:data.question},{role:'assistant',text,usage:{input:120,output:60,hit:30,calls:1}}]
},redraw:async()=>{repairs++;return space}})
const service=app.listen(port,'127.0.0.1')
await once(service,'listening')
const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{channel:'msedge'})
const p=await browser.newPage({viewport:{width:1440,height:950}})
const errors=[]
p.on('pageerror',e=>errors.push(e.message))
p.setDefaultTimeout(10000)
const $=s=>p.locator(s).first()
const shot=name=>p.screenshot({path:'checks/canvas-'+name+'.png'})
const title=t=>p.getByTitle(t,{exact:true}).first().click()
const send=async q=>{await $('.composer textarea').fill(q);await title('发送');await p.getByTitle('发送',{exact:true}).waitFor()}
const home=()=>p.getByText('新聊天',{exact:true}).first().click()
try{
  await p.goto('http://127.0.0.1:'+port+'/#space')
  await $('.spacePlot').waitFor()
  await $('input[type=range]').press('Home')
  await title('在独立画布打开')
  await $('.docked .spacePlot').waitFor()
  assert.equal(await $('.docked input').inputValue(),'-2')
  const svg=$('.spacePlot'),prev=await svg.innerHTML()
  const b=await svg.boundingBox()
  await p.mouse.move(b.x+100,b.y+100)
  await p.mouse.down();await p.mouse.move(b.x+210,b.y+120);await p.mouse.up()
  assert.notEqual(await svg.innerHTML(),prev)
  await title('恢复视角')
  await p.getByRole('button',{name:'叉积',exact:true}).click()
  assert.match(await $('.readout').innerText(),/-2, -2, 4/)
  await shot('desktop')
  await send('继续')
  assert.match(last.visual,/叉积/)
  await $('.docked .spacePlot').waitFor()
  await p.setViewportSize({width:390,height:844})
  await title('深色模式')
  await shot('phone')
  assert.ok((await $('.composer').boundingBox()).y>(await $('.docked dialog').boundingBox()).height)
  await title('收回画布')
  assert.match(await $('.readout').innerText(),/-2, -2, 4/)
  await p.setViewportSize({width:1440,height:950})
  await home()
  await send('坏图')
  await $('.spacePlot').waitFor()
  assert.equal(repairs,1)
  await p.reload()
  await $('.spacePlot').waitFor()
  assert.equal(repairs,1)
  await home()
  await send('标签')
  await $('.scene svg').waitFor()
  const nodes=await p.locator('.scene text').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().toJSON()))
  assert.ok(nodes[0].bottom<=nodes[1].top)
  assert.ok(nodes[2].right<=(await $('.scene svg').boundingBox()).x+(await $('.scene svg').boundingBox()).width)
  await home()
  const q='怎么理解空间向量的叉积？'
  const before=calls
  await send(q);await home();await send(q)
  await p.getByText(/本地复用/).waitFor()
  assert.equal(calls,before+1)
  await title('连接设置')
  await p.getByLabel(/复用相同学习题/).uncheck()
  await title('关闭')
  await home();await send(q)
  assert.equal(calls,before+2)
  await title('附件与工具')
  await p.getByText('Python 沙箱',{exact:true}).click()
  await p.getByText('SymPy 数学验算',{exact:true}).click()
  await p.getByLabel('待核对的结果').fill('3*x^2')
  await p.getByRole('button',{name:'本地验算'}).click()
  await $('.verdict.mismatch').waitFor()
  await shot('verify')
  await p.goto('http://127.0.0.1:'+port+'/?view=3#surface')
  await $('.spacePlot polygon').waitFor()
  await title('浅色模式')
  await $('input[type=range]').press('End')
  assert.match(await $('.readout').innerText(),/= 4/)
  await title('重置图形')
  await title('在独立画布打开')
  await shot('surface')
  assert.deepEqual(errors,[])
  console.log('3D, canvas state and follow-up, repair limit, label collision, local cache and manual SymPy OK')
}finally{await browser.close();service.close();db.close()}
