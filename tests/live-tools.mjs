import {readFileSync} from 'node:fs'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {create} from '../server.mjs'
const key=readFileSync('key.txt','utf8').trim()
const port=32876
const {app,db}=create({key,port})
const listener=app.listen(port,'127.0.0.1')
await once(listener,'listening')
const origin='http://127.0.0.1:'+port
const post=(path,data)=>fetch(origin+'/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',origin},body:JSON.stringify(data)})
try {
  await post('library',{op:'add',name:'虚拟课堂记录',body:'银叶组实验测得的三次温升读数依次为 12、18、24。'})
  for(const [name,opts,question] of [
    ['Python',{usePython:true,effort:'low',skill:'tutor'},'请用 Python 算出银叶组的三次温升读数的平均值，先从知识库查数据，调用 Python 工具计算，简洁回答。'],
    ['MCP',{mcp:'study',effort:'none'},'请调用 MCP 长度换算工具计算 3 英寸是多少毫米，简洁回答。']
  ]){
    const res=await post('chat',{question,id:'',...opts})
    const entries=(await res.text()).trim().split('\n').map(x=>JSON.parse(x))
    const last=entries.at(-1)
    if(!last.done)throw Error(last.error)
    const m=last.chat.messages.at(-1)
    console.log(name,entries.filter(e=>e.stage).map(e=>e.stage),m.actions.map(t=>t.title),m.references.length,m.skill,m.text.slice(0,220))
    assert.ok(m.actions[0]?.title.startsWith(name))
    assert.ok(m.text.includes(name==='Python'?'18':'76.2'))
  }
}finally{listener.close();db.close()}
