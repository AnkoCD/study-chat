import {create} from '../server.mjs'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {once} from 'node:events'
const port=32895,origin='http://127.0.0.1:'+port
const {app,db}=create({port,key:process.env.DEEPSEEK_API_KEY||readFileSync('key.txt','utf8').trim()})
const server=app.listen(port,'127.0.0.1')
await once(server,'listening')
async function call(path,body){
  const r=await fetch(origin+'/api/'+path,body?{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)}:{})
  const result=JSON.parse((await r.text()).trim().split('\n').at(-1))
  if(result.error||!r.ok)throw Error(result.error||r.status)
  return result
}
async function ask(id,question,effort='auto'){
  const {chat}=await call('chat',{id,question,effort,cache:false,repair:false,math:'off'})
  const a=chat.messages.at(-1)
  console.log({effort:a.effort,compact:a.compact,usage:a.usage})
  assert.ok(a.text&&a.usage.input>0)
  return chat
}
try{
  const first=await ask('','怎么理解两个向量的线性组合？请只用文字，控制在80字内。')
  assert.equal(first.messages.at(-1).effort,'low')
  const second=await ask(first.id,'为什么这样的系数不唯一？只用文字，控制在60字内。')
  const {branch}=await call('btw',{parent:first.id,question:'翻译为英文，只给结果',quote:'向量的线性组合',effort:'auto'})
  assert.equal(branch.messages.at(-1).effort,'none')
  assert.match(branch.messages.at(-1).text,/linear combination/i)
  assert.deepEqual((await call('chat/'+first.id)).messages,second.messages)
  const history=Array.from({length:18},(_,i)=>[{role:'user',text:i===3?'题设中的变量代号确定为 K42，后续保持这个代号。':'第'+(i+1)+'步，继续学习向量，请保留题设。'},{role:'assistant',text:'当前讨论向量之间的线性关系。'}]).flat()
  db.prepare('INSERT INTO history VALUES(?,?,?,?)').run('long','测试',JSON.stringify(history),Date.now())
  const long=await ask('long','之前明确指定的变量代号是什么？只给代号。','none')
  assert.match(long.messages.at(-1).text,/K42/i)
  assert.equal(long.messages.at(-1).compact.method,'model')
  const next=await ask('long','我们在学习什么？只给十字以内的主题。','none')
  assert.equal(next.messages.length,40)
  const report=(await call('expenses')).rows
  assert.equal(report.find(r=>r.kind==='压缩').calls,1)
  console.table(report)
}finally{server.close();db.close()}
