import {readFileSync} from 'node:fs'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {create} from '../server.mjs'
const key=readFileSync('key.txt','utf8').trim()
const port=32883
const {app,db}=create({key,port})
const server=app.listen(port,'127.0.0.1')
await once(server,'listening')
const origin='http://127.0.0.1:'+port
async function post(route,data){
  const response=await fetch(origin+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json',origin},body:JSON.stringify(data)})
  const value=JSON.parse((await response.text()).trim().split('\n').at(-1))
  if(value.error)throw Error(value.error)
  return value
}
try{
  const question='怎么理解两个向量的线性组合？以 (1,2) 和 (2,1) 为例，100字以内。'
  for(const cache of [true,true,false]){
    const m=(await post('chat',{id:'',question,effort:'none',cache})).chat.messages.at(-1)
    console.log('cache',cache,m.usage,m.text.includes('"vectors"'))
    if(m.usage.local)assert.equal(m.usage.calls,0)
  }
  const bad='```interactive\n{"title":"空间向量","controls":[{"key":"a","label":"a","min":0,"max":2,"value":1}]}\nfunction render(p){return ""}\n```'
  db.prepare('INSERT INTO history VALUES(?,?,?,?)').run('broken','example',JSON.stringify([{role:'user',text:'请讲解空间向量 (1,2,1) 和 (2,1,0) 的叉积。'},{role:'assistant',text:bad}]),Date.now())
  const fixed=await post('repair',{id:'broken',index:1,part:0})
  console.log('repair',fixed.repair,fixed.usage,fixed.text.slice(0,100))
  assert.equal(fixed.repair,'repaired')
}finally{server.close();db.close()}
