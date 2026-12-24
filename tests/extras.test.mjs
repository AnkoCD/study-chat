import {DatabaseSync} from 'node:sqlite'
import {once} from 'node:events'
import test from 'node:test'
import assert from 'node:assert/strict'
import {autoEffort,estimate,ledger} from '../economy.mjs'
import {windows} from '../context.mjs'
import {create} from '../server.mjs'
import {ask,compressStudy} from '../deepseek.mjs'
const turns=(n,start=0)=>Array.from({length:n},(_,i)=>[{role:'user',text:'q['+(start+i)+']'},{role:'assistant',text:'a['+(start+i)+']'}]).flat()
test('auto uses local rules for short tasks, ordinary concepts and proof followups',()=>{
  assert.equal(autoEffort('翻译为英文'),'none')
  assert.equal(autoEffort('解释线性相关'),'low')
  assert.equal(autoEffort('证明线性无关'),'high')
  assert.equal(autoEffort('为什么？',{history:[{effort:'high'}]}),'high')
  assert.equal(autoEffort('看一下这个',{file:{}}),'high')
})
test('CNY cost, Beijing peak boundaries, historical import once, local reuse and incomplete calls',()=>{
  const normal=Date.parse('2026-12-24T12:00:00+08:00'),peak=normal-1
  const usage={input:1000000,hit:500000,output:1000000,calls:2}
  assert.equal(estimate(usage,normal).cost,4.51)
  assert.equal(estimate(usage,peak).cost,9.02)
  assert.equal(estimate(usage,normal+2*86400000-1).cost,4.51)
  const db=new DatabaseSync(':memory:')
  db.exec('CREATE TABLE history (body TEXT,updated INTEGER)')
  db.prepare('INSERT INTO history VALUES(?,?)').run(JSON.stringify([{usage},{usage,example:true}]),normal)
  ledger(db)
  const l=ledger(db)
  l.record('复用',{local:true,calls:0},normal)
  l.record('问答',{input:10,interrupted:1},normal)
  const rows=l.report().rows
  assert.equal(rows.find(r=>r.kind==='历史').calls,2)
  assert.equal(rows.find(r=>r.kind==='复用').cost,0)
  assert.equal(rows.find(r=>r.kind==='问答').incomplete,1)
  db.close()
})
test('summary keeps prefix after restart and advances incrementally with no overlapping old turns',async()=>{
  const db=new DatabaseSync(':memory:'),calls=[]
  const summarize=async s=>{calls.push(s);return '摘要'+calls.length}
  const w=windows(db,summarize),messages=turns(18)
  const original=structuredClone(messages)
  const [a,b]=await Promise.all([w.prepare('x',messages),w.prepare('x',messages)])
  assert.equal(calls.length,1)
  assert.equal(a.compact.turns,12)
  assert.deepEqual(a.history,b.history)
  assert.deepEqual(messages,original)
  assert.deepEqual(a.history.slice(-10),messages.slice(-10))
  assert.deepEqual(a.history.slice(0,2),messages.slice(0,2))
  const resume=windows(db,summarize)
  const next=await resume.prepare('x',[...messages,...turns(1,18)])
  assert.deepEqual(next.history.slice(0,-2),a.history)
  assert.equal(calls.length,1)
  await resume.prepare('x',[...messages,...turns(13,18)])
  assert.equal(calls.length,2)
  assert.match(calls[1],/摘要1/)
  assert.match(calls[1],/q\[13\]/)
  assert.doesNotMatch(calls[1],/q\[12\]/)
  db.close()
})
test('manual compact stays local on a service failure, cancellation never commits',async()=>{
  const db=new DatabaseSync(':memory:')
  const w=windows(db,async()=>{throw Error()})
  const messages=turns(5)
  messages[0].text='x'.repeat(3300)
  messages[2].text='sk-example00notreal'
  await assert.rejects(()=>w.prepare('x',messages,{force:true,signal:AbortSignal.abort()}))
  assert.equal((await w.prepare('x',messages)).compact,undefined)
  const a=await w.prepare('x',messages,{force:true})
  assert.equal(a.compact.method,'local')
  assert.ok(!a.history[0].text.includes('sk-'))
  assert.deepEqual(a.history.slice(-4),messages.slice(-4))
  db.close()
})
test('a stream meters only the final cumulative usage, missing summary usage is visible',async t=>{
  const rows=[],meter=(kind,u)=>rows.push({kind,...u})
  const items=[
    {type:'message_start',message:{usage:{input_tokens:200,cache_read_input_tokens:128,output_tokens:0}}},
    {type:'content_block_start',index:0,content_block:{type:'text',text:'测试'}},
    {type:'message_delta',delta:{stop_reason:'end_turn'},usage:{input_tokens:200,cache_read_input_tokens:128,output_tokens:42}},
    {type:'message_stop'}
  ]
  t.mock.method(globalThis,'fetch',async(_,opt)=>JSON.parse(opt.body).stream?new Response(items.map(e=>'data: '+JSON.stringify(e)+'\n\n').join('')):new Response('',{status:503}))
  await ask({history:[],question:'你好',key:'fake',notify:()=>{},meter,autoRepair:false})
  assert.deepEqual(rows,[{kind:'问答',calls:1,interrupted:false,input:328,hit:128,output:42}])
  await assert.rejects(()=>compressStudy('fake','x',null,meter))
  assert.equal(rows[1].kind,'压缩')
  assert.equal(rows.length,2)
})
test('interject during compression only bills one summary and side chat stays separate',async()=>{
  let release,count=0
  const port=32896,origin='http://127.0.0.1:'+port
  const waiting=new Promise(r=>release=r)
  const calls=[]
  const {db,app}=create({port,key:'fake',compress:async()=>{count++;await waiting;return '摘要'},answer:async data=>{
    calls.push(data)
    return [{role:'user',text:data.question},{role:'assistant',text:'答复'}]
  }})
  db.prepare('INSERT INTO history VALUES(?,?,?,?)').run('main','测试',JSON.stringify(turns(18)),Date.now())
  const server=app.listen(port,'127.0.0.1')
  await once(server,'listening')
  const post=(path,data)=>fetch(origin+'/api/'+path,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(data)})
  try{
    const r=await post('chat',{id:'main',question:'继续',effort:'auto'})
    const reader=r.body.pipeThrough(new TextDecoderStream()).getReader()
    let result=''
    while(!result.includes('正在压缩'))result+=(await reader.read()).value
    const {turn}=JSON.parse(result.split('\n')[0])
    assert.ok((await post('interject',{turn,text:'完整证明'})).ok)
    release()
    for(;;){const v=await reader.read();if(v.done)break;result+=v.value}
    assert.ok(JSON.parse(result.trim().split('\n').at(-1)).done)
    assert.equal(count,1)
    assert.equal(calls.length,1)
    assert.equal(calls[0].effort,'high')
    const data={parent:'main',question:'侧聊问题',effort:'none'}
    const {branch}=await (await post('btw',data)).json()
    assert.match(calls[1].history[0].text,/完整证明/)
    assert.ok((await post('btw',{...data,id:branch.id,quote:'覆盖'})).ok)
    assert.deepEqual(calls[1].history,calls[2].history.slice(0,2))
    assert.equal((await post('branches',{parent:'other',id:branch.id})).status,400)
    assert.equal(JSON.parse(db.prepare('SELECT body FROM history').get().body).length,38)
  }finally{release();server.close();db.close()}
})
