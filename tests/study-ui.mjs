import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {create} from '../server.mjs'
import {readFileSync,existsSync,mkdirSync} from 'node:fs'
mkdirSync('checks',{recursive:true})
const port=32893
let calls=0,summaries=0
const {app,db}=create({port,key:'mock',answer:async({signal,notify,question})=>{
  calls++
  notify({stage:'正在思考…'})
  if(calls===1)await new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('cancel')),{once:true}))
  return [{role:'user',text:question},{role:'assistant',text:'合并完成',usage:{hit:1408,input:3566,output:7382,calls:1}}]
},summarize:async data=>{summaries++;return '重点复习线性相关与矩阵的秩。'}})
const server=app.listen(port,'127.0.0.1')
await once(server,'listening')
const b=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{channel:'msedge'})
const p=await b.newPage({viewport:{width:1360,height:1000}})
const origin='http://127.0.0.1:'+port
const $=s=>p.locator(s).first()
const btn=name=>p.getByRole('button',{name,exact:true}).first()
const shot=async name=>{await p.evaluate(()=>document.fonts.ready);await p.screenshot({path:'checks/study-'+name+'.png'})}
p.setDefaultTimeout(6000)
const errors=[]
p.on('pageerror',e=>errors.push(e.message))
try{
  await p.goto(origin+'/#practice')
  await $('.quiz').waitFor()
  assert.equal(await p.locator('.quizItem').count(),5)
  assert.equal(await p.locator('.solutions details[open]').count(),0)
  assert.ok(await $('.grade').isDisabled())
  await shot('quiz')
  for(const i of [0,3,5,6,8])await p.locator('.quiz input').nth(i).check()
  await $('.grade').click()
  assert.ok((await $('.quizScore').innerText()).includes('5 / 5'))
  await p.goto(origin+'/?again#practice')
  await $('.quizScore').waitFor()
  await $('.solutions summary').click()
  assert.equal(await p.locator('.solutions details[open]').count(),1)
  await shot('solutions')
  await btn('新聊天').click()
  await $('.composer textarea').fill('解释线性相关')
  await $('.composer textarea').press('Enter')
  await p.getByText('正在思考…').waitFor()
  await $('.composer textarea').fill('补充一个例子')
  await shot('insert')
  await btn('插话').click()
  await p.getByText('合并完成').waitFor()
  assert.equal(await p.locator('.bubble').count(),2)
  assert.match(await $('.usage').innerText(),/39.5%/)
  await btn('学习记忆').click()
  await btn('立即总结新增对话').click()
  await $('.journalRow').waitFor()
  await btn('立即总结新增对话').click()
  await p.getByText('没有需要总结的新对话。').waitFor()
  assert.equal(summaries,1)
  await shot('journal')
  await p.getByTitle('关闭',{exact:true}).first().click()
  await p.setViewportSize({width:390,height:844})
  for(const id of ['cards','exam']){
    if(!existsSync('checks/study-'+id+'.json'))continue
    const c=JSON.parse(readFileSync('checks/study-'+id+'.json'))
    db.prepare('INSERT INTO history VALUES (?,?,?,?)').run(c.id,c.title,JSON.stringify(c.messages),Date.now())
    await p.evaluate(id=>localStorage.chat=id,c.id)
    await p.reload()
    await $('.quiz').waitFor()
    assert.equal(await p.locator('.quizItem').count(),id==='cards'?5:3)
    assert.equal(await p.locator('.solutions details').count(),id==='exam'?2:0)
    assert.equal(await p.locator('.solutions details[open]').count(),0)
    await $('.quiz').scrollIntoViewIfNeeded()
    assert.ok(await $('.thread').evaluate(e=>e.scrollWidth<=e.clientWidth+1))
    await shot('mobile-'+id)
  }
  assert.deepEqual(errors,[])
  console.log('Quiz, local grading, saved attempts, collapsed answers, interjection, memory and mobile OK')
}finally{await b.close();server.close();db.close()}
