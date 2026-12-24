import {randomUUID} from 'node:crypto'
import {autoEffort} from './economy.mjs'

export function branches(db,{app,endpoint,get,answer,key,meter,compact}){
  db.exec('CREATE TABLE IF NOT EXISTS branches (id TEXT PRIMARY KEY,parent TEXT,title TEXT,quote TEXT,context TEXT,body TEXT,updated INTEGER)')
  const list=parent=>db.prepare('SELECT id,title FROM branches WHERE parent=? ORDER BY updated DESC').all(parent)
  const load=id=>db.prepare('SELECT * FROM branches WHERE id=?').get(id)
  const clean=row=>({id:row.id,quote:row.quote,title:row.title,messages:JSON.parse(row.body)})
  const active=new Set()
  app.post('/api/branches',endpoint(({parent,id})=>{
    const row=id&&load(id)
    if(id&&row?.parent!==parent)throw Error('未找到侧聊')
    return {items:list(parent),branch:row?clean(row):null}
  }))
  app.post('/api/btw',endpoint(async({parent,id,quote='',question,effort},req,res)=>{
    if(!key)throw Error('请先配置 DeepSeek')
    if(typeof question!=='string'||!question.trim()||question.length>10000||typeof quote!=='string'||quote.length>4000||
      typeof parent!=='string'||parent.length>100||!['auto','low','high','max','none'].includes(effort))throw Error('请检查提问或引用长度')
    const c=parent?get(parent):{messages:[]}
    if(!c)throw Error('未找到主对话')
    const row=id&&load(id)
    if(id&&row?.parent!==parent)throw Error('未找到侧聊')
    const branch=id||randomUUID()
    if(active.has(branch))throw Error('该侧聊还在回答中')
    const controller=new AbortController()
    res.on('close',()=>controller.abort())
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(240000)])
    active.add(branch)
    try{
      const history=row?JSON.parse(row.body):[]
      const effective=effort==='auto'?autoEffort(question,{history}):effort
      const context=row?row.context:quote?'选中文字\n'+quote:c.messages.slice(-4).map(m=>(m.role==='user'?'提问 ':'回答 ')+m.text.slice(0,1350)).join('\n')
      const view=await compact.prepare('side:'+branch,history,{signal})
      const intro=context?[{role:'user',text:'[主对话摘录，仅供参考]\n'+context},{role:'assistant',text:'已收到参考内容。'}]:[]
      const [q,a]=await answer({key,question,history:[...intro,...view.history],effort:effective,signal,side:true,notify:()=>{},autoRepair:false,meter})
      signal.throwIfAborted()
      a.effort=effective
      const title=row?.title||question.slice(0,28)
      const body=JSON.stringify([...history,{role:'user',text:q.text},{role:'assistant',text:a.text,usage:a.usage,effort:effective}])
      db.prepare('INSERT OR REPLACE INTO branches VALUES(?,?,?,?,?,?,?)').run(branch,parent,title,row?row.quote:quote,context,body,Date.now())
      return {branch:clean(load(branch)),items:list(parent)}
    }finally{active.delete(branch)}
  }))
}
