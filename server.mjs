import express from 'express'
import {DatabaseSync} from 'node:sqlite'
import {mkdirSync,readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {login} from './login.mjs'
import {pathToFileURL} from 'node:url'
import {lessons} from './lessons.mjs'
import {ask,completeFigure,summarizeStudy,compressStudy} from './deepseek.mjs'
import {createJournal} from './journal.mjs'
import {ledger,autoEffort} from './economy.mjs'
import {mistakeBook} from './mistakes.mjs'
import {windows} from './context.mjs'
import {branches} from './branches.mjs'
import {practiceMode} from './src/practice.mjs'
import {needsCheck,verify} from './verify.mjs'
import {segments,formatPart,usable} from './src/visuals.mjs'
import {decide} from './visual-plan.mjs'
import {library} from './library.mjs'
import {services,discover,python,toolsFor} from './tools.mjs'

const expose=messages=>messages.map(({role,text,sources,name,visual,references,actions,skill,usage,check,repair,practice,parts,recalled,effort,automatic,compact})=>({role,text,sources,name,visual,references,actions,skill,usage,check,repair,practice,parts,recalled,effort,automatic,compact}))
export function create({dbPath=':memory:',port=3180,password,origin,key,answer=ask,redraw=completeFigure,summarize,compress}={}) {
  if(origin && (!/^https:\/\/[^/]+$/.test(origin)||!password||password.length<16)) throw new Error('公网模式需设置 HTTPS PUBLIC_ORIGIN 和至少 16 位 STUDY_PASSWORD')
  const db=new DatabaseSync(dbPath)
  const shelf=library(db)
  db.exec(`CREATE TABLE IF NOT EXISTS history(id TEXT PRIMARY KEY,title TEXT,body TEXT,updated INTEGER);
  CREATE TABLE IF NOT EXISTS profile(id INTEGER PRIMARY KEY,memory TEXT);`)
  const costs=ledger(db),meter=costs.record
  const journal=createJournal(db,{summarize:summarize||(content=>summarizeStudy(key,content,meter))})
  const compact=windows(db,compress||((content,signal)=>compressStudy(key,content,signal,meter)))
  const book=mistakeBook(db,get)
  const getMemory=()=>db.prepare('SELECT memory FROM profile WHERE id=1').get()?.memory||''
  const list=()=>db.prepare('SELECT id,title FROM history ORDER BY updated DESC').all()
  function get(id) {
    const sample=lessons.find(l=>l.id===id)
    if(sample) return sample
    const row=db.prepare('SELECT * FROM history WHERE id=?').get(id)
    if(row) return {id,title:row.title,messages:JSON.parse(row.body)}
  }
  const app=express()
  app.disable('x-powered-by')
  app.use((req,res,next)=>{
    res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
      'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'"})
    if(/^\/assets\/drawing-[\w-]+\.js$/.test(req.path)) {
      res.set('Content-Security-Policy',"default-src 'none'; script-src 'wasm-unsafe-eval'; connect-src 'none'; frame-ancestors 'none'")
    }
    const host=req.headers.host
    if(origin?host!==new URL(origin).host:!['127.0.0.1:'+port,'localhost:'+port].includes(host)) return res.sendStatus(403)
    if(!['GET','HEAD'].includes(req.method)&&req.headers.origin!==(origin||'http://'+host)) return res.sendStatus(403)
    next()
  })
  app.use(login(db,{password,origin}))
  app.use(express.json({limit:'12mb'}))
  function endpoint(fn){
    return async(req,res)=>{
      try{res.json(await fn(req.body||{},req,res))}
      catch(e){res.status(400).json({error:/^[\u4e00-\u9fffA-Z]{1}/.test(e.message)&&!(e instanceof SyntaxError||e instanceof TypeError)?e.message:'操作失败，请检查输入和本地配置'})}
    }
  }
  app.get('/api/library',endpoint(()=>({...shelf.list(),servers:services()})))
  app.get('/api/expenses',endpoint(()=>costs.report()))
  app.get('/api/mistakes',endpoint(()=>book.list()))
  app.get('/api/review',endpoint(()=>({due:book.count()})))
  app.post('/api/mistakes',endpoint(data=>book.edit(data)))
  branches(db,{app,endpoint,get,answer,key,meter,compact})
  app.post('/api/compact',endpoint(async({id})=>{
    if(!key||typeof id!=='string'||busy)throw Error('请在问答结束后操作')
    const c=get(id)
    if(!c||lessons.includes(c))throw Error('请在已保存的对话中使用')
    const view=await compact.prepare(id,c.messages,{force:true})
    return {compact:view.compact}
  }))
  app.post('/api/library',endpoint(data=>shelf.edit(data)))
  app.post('/api/find',endpoint(data=>shelf.find(String(data.query||''),null)))
  app.post('/api/discover',endpoint(data=>discover(data.id)))
  app.post('/api/python',endpoint(({code},req,res)=>{
    const controller=new AbortController()
    res.on('close',()=>controller.abort())
    return python(code,controller.signal)
  }))
  const repairEnabled=process.env.AUTO_REPAIR!=='0'
  const cache=new Map()
  app.post('/api/verify',endpoint((data,req,res)=>{
    const controller=new AbortController()
    res.on('close',()=>controller.abort())
    return verify(data,controller.signal)
  }))
  app.get('/api/info',(req,res)=>res.json({ready:!!key,history:list(),memory:getMemory(),repairEnabled}))
  app.get('/api/journal',endpoint(()=>journal.status()))
  app.post('/api/journal',endpoint(data=>{
    if(data.op==='run'&&!key)throw Error('请先配置 DeepSeek')
    return journal.edit(data)
  }))
  app.post('/api/memory',(req,res)=>{
    const memory=req.body?.memory
    if(typeof memory!=='string'||memory.length>4000) return res.sendStatus(400)
    db.prepare('INSERT OR REPLACE INTO profile VALUES (1,?)').run(memory)
    res.json({memory})
  })
  app.get('/api/chat/:id',(req,res)=>{
    const c=get(req.params.id)
    if(!c) return res.sendStatus(404)
    res.json({...c,messages:expose(c.messages)})
  })
  let busy=false
  let live
  app.post('/api/interject',endpoint(({turn,text})=>{
    if(!live||turn!==live.turn||!live.accepting)throw Error('本轮已结束或正在执行工具，补充内容保留在输入框。')
    if(typeof text!=='string'||!text.trim()||live.parts.join('\n').length+text.length+20>16000)throw Error('问题与插话合计须在 16000 字内。')
    live.parts.push(text.trim())
    live.restart()
    return {accepted:true}
  }))
  // Only the named, stored assistant figure can be regenerated. Reserve its single retry before I/O.
  app.post('/api/repair',endpoint(async({id,index,part},req,res)=>{
    if(!key||!repairEnabled||busy||typeof id!=='string'||!Number.isInteger(index)||!Number.isInteger(part))throw Error('当前无法自动修复')
    const c=get(id)
    const m=c?.messages[index],q=c?.messages[index-1]
    if(!m||m.role!=='assistant'||q?.role!=='user'||m.repair||lessons.includes(c))throw Error('本轮不再自动重试')
    const parts=segments(m.text)
    if(parts[part]?.lang!=='interactive')throw Error('找不到待修复图形')
    const save=()=>db.prepare('UPDATE history SET body=? WHERE id=?').run(JSON.stringify(c.messages),id)
    m.repair='failed'
    save()
    const controller=new AbortController()
    res.on('close',()=>controller.abort())
    busy=true
    try{
      const usage=m.usage??={calls:0}
      const result=await redraw({question:q.text,answer:m.text,key,signal:controller.signal,issue:'runtime',usage,meter})
      const replacement=segments(result).find(usable)
      if(replacement){
        parts[part]=replacement
        m.text=parts.map(formatPart).join('').trim()
        delete m.blocks
        m.repair='repaired'
      }
      return expose([m])[0]
    }finally{busy=false;save()}
  }))
  app.post('/api/chat',async(req,res)=>{
    const {id,think,web,file,visual,effort:choice,knowledge,skill,usePython,mcp}=req.body||{}
    let question=req.body?.question
    if(choice!==undefined&&!['auto','none','low','high','max'].includes(choice))return res.status(400).json({error:'思考强度无效。'})
    if(!key) return res.status(503).json({error:'请先配置后端密钥。'})
    if(busy) return res.status(409).json({error:'已有问题正在回答，请稍后再试。'})
    if(typeof question!=='string'||!question.trim()||question.length>16000||typeof id!=='string'||
       (visual!=null&&(typeof visual!=='string'||visual.length>1200))) return res.status(400).json({error:'请检查提问长度和图形数据。'})
    const c=id?get(id):{messages:[]}
    if(!c) return res.status(404).json({error:'未找到对话。'})
    const controller=new AbortController()
    res.on('close',()=>controller.abort())
    const lifetime=AbortSignal.any([controller.signal,AbortSignal.timeout(300000)])
    res.set({'Content-Type':'application/x-ndjson; charset=utf-8','X-Accel-Buffering':'no'})
    const emit=obj=>{if(!res.destroyed)res.write(JSON.stringify(obj)+'\n')}
    busy=true
    const upload={}
    const run=live={turn:randomUUID(),parts:[question],accepting:false}
    let attempts=0
    try {
      for(;;){
      lifetime.throwIfAborted()
      const revision=run.parts.length
      question=run.parts.join('\n\n[补充] ')
      const attempt=new AbortController()
      const signal=AbortSignal.any([lifetime,attempt.signal])
      run.accepting=true
      run.restart=()=>{attempt.abort();emit({restart:run.parts})}
      const notify=obj=>{
        if(signal.aborted)return
        if(/正在使用|正在查阅|正在补充|正在用 SymPy/.test(obj.stage||''))run.accepting=false
        emit(obj)
      }
      if(!attempts)emit({turn:run.turn})
      let tools
      try{
      attempts++
      const context=shelf.context({question,knowledge,skill})
      const effort=choice==='auto'?autoEffort(question,{file,history:c.messages}):choice
      // Interjections only revise the new question. Finish the same historical summary once.
      const view=await compact.prepare(id,c.messages,{signal:lifetime,notify})
      signal.throwIfAborted()
      tools=await toolsFor({usePython:usePython===true,mcp,signal})
      signal.throwIfAborted()
      const practice=practiceMode(question)
      const checkMath=!practice&&needsCheck(question,req.body.math)
      const memory=getMemory()
      const recall=journal.recall(question,id)
      const autoRepair=repairEnabled&&req.body.repair!==false
      // Cache only independent study questions with no external or changing context.
      const eligible=!practice&&!recall&&!id&&!web&&!file&&!visual&&!mcp&&!usePython&&!skill&&!context.references?.length&&
        (decide(question)==='include'||checkMath)&&!/(今日|今天|昨天|近期|当前|实时|现在|最新|新闻|价格|天气|随机|换一|再来|重新|不同|latest|current|today|random)/i.test(question)
      const token=eligible?JSON.stringify([question,effort,think,memory,knowledge,checkMath,autoRepair]):null
      const hit=token&&req.body.cache!==false&&cache.get(token)
      let pair
      if(hit&&hit.until>Date.now()){
        pair=structuredClone(hit.pair)
        pair[1].usage={local:true,calls:0,input:0,output:0}
        meter('复用',pair[1].usage)
      }else{
        pair=await answer({history:view.history,question,think,effort,web,file,upload,visual,memory,recall,key,signal,notify,context,tools,autoRepair,checkMath,meter})
        signal.throwIfAborted()
        if(recall)pair[1].recalled=true
        Object.assign(pair[1],{references:context.references,skill:context.skill,actions:tools.actions})
        if(!autoRepair)pair[1].repair='disabled'
        const a=pair[1]
        if(token&&req.body.cache!==false&&!a.text.includes('本次回答达到长度限制')&&!a.text.includes('这次未生成')&&
           (!a.check||a.check.state==='match')&&a.repair!=='failed'&&!segments(a.text).some(p=>p.lang==='interactive')&&
           (a.check||segments(a.text).some(usable))){
          if(cache.size>=64)cache.delete(cache.keys().next().value)
          cache.set(token,{pair:structuredClone(pair),until:Date.now()+1800000})
        }
      }
      signal.throwIfAborted()
      run.accepting=false
      Object.assign(pair[1],{effort,automatic:choice==='auto',compact:view.compact})
      if(revision>1){
        pair[0].parts=[...run.parts]
        pair[1].usage={...pair[1].usage,interrupted:attempts-1}
      }
      pair[1].completed=Date.now()
      const nextId=id&&!lessons.some(l=>l.id===id)?id:randomUUID()
      const title=c.title||Array.from(run.parts[0].trim()).slice(0,26).join('')
      const previous=lessons.includes(c)?c.messages.map(m=>({...m,example:true})):c.messages
      const messages=[...previous,...pair]
      db.prepare('INSERT OR REPLACE INTO history VALUES (?,?,?,?)').run(nextId,title,JSON.stringify(messages),Date.now())
      notify({done:true,chat:{id:nextId,title,messages:expose(messages)},history:list()})
      break
      }catch(e){
        if(lifetime.aborted||revision===run.parts.length)throw e
      }finally{await tools?.close()}
      }
    } catch(e) {
      const error=lifetime.aborted?'回答超时或已取消。':e instanceof TypeError?'无法连接 DeepSeek，请检查服务器网络。':e.message.startsWith('DeepSeek (')||/^[\u4e00-\u9fff]/.test(e.message)?e.message:'服务出错，请检查配置后重试。'
      emit({error})
    } finally {
      live=null
      busy=false
      res.end()
    }
  })
  app.use(express.static('dist',{index:'index.html'}))
  app.use((err,req,res,next)=>res.status(400).json({error:'请求格式错误或附件过大。'}))
  return {app,db,journal}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {PORT='3180',PUBLIC_ORIGIN:origin,STUDY_PASSWORD:password,DEEPSEEK_KEY_FILE}=process.env
  const key=process.env.DEEPSEEK_API_KEY|| (DEEPSEEK_KEY_FILE?readFileSync(DEEPSEEK_KEY_FILE,'utf8').trim():'')
  mkdirSync('data',{recursive:true,mode:0o700})
  const {app,journal}=create({dbPath:'data/study.db',port:PORT,password,origin,key})
  app.listen(Number(PORT),'127.0.0.1',()=>{
    if(key)journal.schedule()
    console.log('知页 http://127.0.0.1:'+PORT+(key?' · 已配置密钥':' · 示例模式'))
  })
}
