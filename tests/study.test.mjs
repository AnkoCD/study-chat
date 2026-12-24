import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {createJournal,nextMidnight} from '../journal.mjs'
import {practiceMode,parsePractice,samplePractice} from '../src/practice.mjs'
import {create} from '../server.mjs'
import {once} from 'node:events'
import {ask} from '../deepseek.mjs'

test('cards, mixed practice and opt-out',()=>{
  const {parts,solutions,bad}=parsePractice(samplePractice)
  assert.equal(bad,false)
  assert.equal(parts[1].items.length,5)
  assert.equal(solutions.length,2)
  assert.equal(practiceMode('给我出三道线性代数大题'),'exam')
  assert.equal(practiceMode('flashcards 线性相关'),'cards')
  assert.equal(practiceMode('不要出题，解释线性相关'),'')
  assert.equal(practiceMode('请解这道题'),'')
  assert.equal(practiceMode('不要给我出题'),'')
  assert.equal(parsePractice('### 第一题\n求和\n**参考答案**\n42').solutions[0].body,'42')
})
test('midnight cutoff, overlapping triggers, crash recovery, continuation and ignored notes',async()=>{
  const db=new DatabaseSync(':memory:')
  db.exec('CREATE TABLE history(id TEXT PRIMARY KEY,title TEXT,body TEXT,updated INTEGER)')
  let time=+new Date(2026,1,28,23,58),fail=true
  const calls=[]
  const config={now:()=>time,summarize:async input=>{
    calls.push(input)
    if(input.includes('题8')&&fail)throw Error('network')
    return '复习线性相关 '+calls.length
  }}
  const messages=[]
  const write=n=>{
    messages.push({role:'user',text:'题'+n},{role:'assistant',text:'解答'+n,completed:time})
    db.prepare('INSERT OR REPLACE INTO history VALUES(?,?,?,?)').run('a','代数',JSON.stringify(messages),time)
  }
  for(let i=0;i<9;i++)write(i)
  const j=createJournal(db,config)
  await j.run()
  assert.equal(calls.length,0)
  time=nextMidnight(time)
  write(9)
  await Promise.all([j.run(),j.run()])
  assert.equal(calls.length,2)
  assert.equal(j.status().records[0].end,16)
  assert.ok(j.status().error)
  fail=false
  const resumed=createJournal(db,config)
  await resumed.run()
  assert.equal(calls.length,3)
  assert.ok(!calls[2].includes('题7')&&!calls[2].includes('题9'))
  assert.equal(resumed.status().records[0].end,18)
  assert.match(resumed.recall('如何复习线性相关','',0),/线性相关/)
  await resumed.run(true)
  assert.equal(calls.length,4)
  assert.match(calls.at(-1),/题9/)
  assert.ok(!calls.at(-1).includes('题8'))
  time=nextMidnight(time)+86400000
  await resumed.run()
  assert.equal(calls.length,4)
  await resumed.edit({op:'enable',value:false})
  assert.equal(resumed.recall('线性相关','',0),'')
  resumed.stop();db.close()
})
test('interjection aborts stale answer and commits one round only',async()=>{
  const port=32891,origin='http://127.0.0.1:'+port,seen=[]
  const {app,db}=create({port,key:'mock',answer:async({signal,question,notify})=>{
    seen.push(question)
    notify({stage:'正在思考…'})
    if(seen.length<=2)await new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('cancel')),{once:true}))
    return [{role:'user',text:question},{role:'assistant',text:'final'}]
  }})
  const server=app.listen(port,'127.0.0.1')
  await once(server,'listening')
  try{
    const post=(url,obj)=>fetch(origin+'/api/'+url,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(obj)})
    const response=await post('chat',{id:'',question:'解释一下'})
    let turn,index=0,done,rest=''
    for await(const chunk of response.body.pipeThrough(new TextDecoderStream())){
      const rows=(rest+chunk).split('\n')
      rest=rows.pop()
      for(const raw of rows){
        const e=JSON.parse(raw)
        if(e.turn)turn=e.turn
        if(e.stage&&index<2){
          const r=await post('interject',{turn,text:['先讲原理','再举例'][index++]})
          assert.ok(r.ok)
        }
        if(e.done)done=e
      }
    }
    assert.equal(seen.length,3)
    assert.equal(done.chat.messages.length,2)
    assert.deepEqual(done.chat.messages[0].parts,['解释一下','先讲原理','再举例'])
    assert.equal(done.chat.messages[1].usage.interrupted,2)
    assert.equal(db.prepare('SELECT count(*) n FROM history').get().n,1)
    assert.ok(!(await post('interject',{turn,text:'late'})).ok)
  }finally{server.close();db.close()}
})
test('turn-specific drawing hints do not replace previous prefix',async t=>{
  const requests=[]
  t.mock.method(globalThis,'fetch',async(_,opts)=>{
    requests.push(JSON.parse(opts.body))
    return new Response('data: '+JSON.stringify({type:'content_block_start',index:0,content_block:{type:'text',text:'测试回答'}})+'\n\ndata: {"type":"message_stop"}\n')
  })
  const opts={key:'fake',notify:()=>{},autoRepair:false}
  const history=await ask({...opts,history:[],question:'为什么两个向量能相加？'})
  await ask({...opts,history,question:'这个点怎么来的？',visual:'x=1'})
  assert.equal(requests[0].system,requests[1].system)
  assert.deepEqual(requests[0].messages[0],requests[1].messages[0])
})
