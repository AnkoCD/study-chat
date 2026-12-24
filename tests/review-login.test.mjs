import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {once} from 'node:events'
import {login,lockTime} from '../login.mjs'
import {mistakeBook} from '../mistakes.mjs'
import {create} from '../server.mjs'

const credentials=value=>'Basic '+Buffer.from('study:'+value).toString('base64')
const password='temporary-password-for-local-test'
test('browser Basic challenge is free, lock on fifth failure, IP isolated, persistent, timer resets',()=>{
  let time=1000
  const db=new DatabaseSync(':memory:')
  const load=()=>login(db,{password,origin:'https://test.example',now:()=>time})
  let middleware=load()
  function auth(value,ip='192.0.2.1',peer='127.0.0.1'){
    const headers={'X-Real-IP':ip,authorization:value&&credentials(value)}
    const req={socket:{remoteAddress:peer},get:key=>headers[key]}
    const res={set(k,v){this[k]=v;return this},status(code){return this.set('code',code)},type(){return this},send(){return this.code},sendStatus(code){return code}}
    const result=middleware(req,res,()=>200)
    if(result===429)assert.ok(Number(res['Retry-After'])>0)
    if(result===401)assert.match(res['WWW-Authenticate'],/^Basic/)
    return result
  }
  assert.equal(auth(password,null),403)
  assert.equal(auth(password,'192.0.2.5','192.0.2.2'),403)
  for(let i=0;i<7;i++)assert.equal(auth(),401)
  for(let i=0;i<4;i++)assert.equal(auth('wrong'),401)
  assert.equal(auth(password),200)
  for(let i=0;i<4;i++)assert.equal(auth('bad'),401)
  assert.equal(auth('bad','::ffff:192.0.2.1'),429)
  middleware=load()
  assert.equal(auth(password),429)
  assert.equal(auth(password,'192.0.2.2'),200)
  time+=lockTime-1
  assert.equal(auth(password),429)
  time++
  assert.equal(auth(password),200)
  db.close()
})
test('actual web page, API, static files require login and ignore client forwarded headers',async()=>{
  const port=32897
  const {app,db}=create({port,password})
  const server=app.listen(port,'127.0.0.1')
  await once(server,'listening')
  const get=(path,headers)=>fetch('http://127.0.0.1:'+port+path,{headers})
  try{
    for(const path of ['/','/api/info','/mark.svg'])assert.equal((await get(path)).status,401)
    assert.equal((await get('/api/info',{authorization:credentials(password)})).status,200)
    for(let i=1;i<=5;i++)assert.equal((await get('/',{authorization:credentials('bad'),'X-Real-IP':'192.0.2.'+i})).status,i===5?429:401)
    assert.equal((await get('/api/info',{authorization:credentials(password)})).status,429)
  }finally{server.close();db.close()}
})
test('review follows Beijing calendar, early retries, overdue cards and re-learning',()=>{
  let now=Date.parse('2026-12-24T23:59:59+08:00')
  const db=new DatabaseSync(':memory:')
  const book=mistakeBook(db,()=>({title:'练习',messages:[{practice:'cards',text:':::判断\n对｜1 是整数。｜整数包括 1。\n:::'}]}),()=>now)
  const grade={op:'submit',storage:'study.attempt.chat.0.0',picks:[false],attempt:'a'}
  book.edit(grade);book.edit(grade)
  const retry=value=>book.edit({id:1,op:'retry',value})[0]
  assert.equal(book.list()[0].misses,1)
  assert.equal(retry(true).due,'2026-12-25')
  assert.equal(book.count(),0)
  now+=1000
  assert.equal(book.count(),1)
  assert.equal(retry(true).due,'2026-12-28')
  assert.equal(retry(true).level,1)
  now+=4*86400000
  assert.equal(retry(true).due,'2027-01-05')
  assert.equal(retry(false).due,'2026-12-30')
  assert.equal(book.list()[0].level,0)
  now+=86400000
  for(const gap of [3,7,15,30,60,60]){
    assert.equal(book.count(),1)
    const r=retry(true)
    now+=gap*86400000
    assert.equal(r.due,new Date(now+8*3600000).toISOString().slice(0,10))
  }
  db.close()
})
test('existing mistakes migrate once without losing correct answers or progress',()=>{
  const db=new DatabaseSync(':memory:')
  db.exec("CREATE TABLE mistakes(id INTEGER PRIMARY KEY,question TEXT UNIQUE,answer INTEGER,why TEXT,source TEXT,title TEXT,misses INTEGER,mastered INTEGER,stamp INTEGER);INSERT INTO mistakes VALUES(1,'1=1',1,'true','a','b',3,1,1000)")
  for(let i=0;i<2;i++){
    const row=mistakeBook(db).list()[0]
    assert.equal(row.due,'1970-01-02')
    assert.equal(row.misses,3)
    assert.equal(row.mastered,1)
    assert.equal(row.ready,1)
  }
  db.close()
})
