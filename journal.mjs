// The log is append-only. An end position counts stored messages, not dates or edits.
export function midnight(time){
  const d=new Date(time)
  d.setHours(0,0,0,0)
  return +d
}
export function nextMidnight(time){
  const d=new Date(time)
  d.setHours(24,0,0,0)
  return +d
}
function excerpt(m){
  const text=String(m.text||'').replace(/```(?:interactive|study|python|verify)[^\n]*\n[\s\S]*?```/gi,'[已略去程序或图形]')
    .replace(/\bsk-[a-zA-Z0-9_-]{12,}/g,'[密钥]')
  const limit=m.role==='user'?900:1100
  return (m.role==='user'?'提问':'回答')+' '+(text.length<=limit?text:text.slice(0,limit-200)+'…'+text.slice(-200))
}
function terms(text){
  return new Set((text.toLowerCase().match(/[a-z0-9]{3,}|[\u4e00-\u9fff]+/g)||[]).flatMap(w=>/^[a-z0-9]/.test(w)?[w]:Array.from({length:w.length-1},(_,i)=>w.slice(i,i+2))))
}
export function createJournal(db,{summarize,now=Date.now}){
  db.exec(`CREATE TABLE IF NOT EXISTS journal_state(id INTEGER PRIMARY KEY,enabled INTEGER,due INTEGER);
    CREATE TABLE IF NOT EXISTS journal(id INTEGER PRIMARY KEY,chat TEXT,start INTEGER,end INTEGER,summary TEXT,stamp INTEGER,active INTEGER DEFAULT 1,UNIQUE(chat,start));`)
  db.prepare('INSERT OR IGNORE INTO journal_state VALUES (1,1,?)').run(nextMidnight(now()))
  const state=()=>db.prepare('SELECT enabled,due FROM journal_state WHERE id=1').get()
  const recent=()=>db.prepare('SELECT j.*,h.title FROM journal j JOIN history h ON h.id=j.chat ORDER BY j.id DESC LIMIT 120').all()
  const position=db.prepare('SELECT coalesce(max(end),0) AS n FROM journal WHERE chat=?')
  let inflight,error='',timer,retryAfter=0,paused=false
  function status(){
    const {enabled,due}=state()
    return {enabled:!!enabled,due,running:!!inflight,error,records:recent(),zone:Intl.DateTimeFormat().resolvedOptions().timeZone}
  }
  function recall(question,id){
    if(!state().enabled)return ''
    const keys=terms(question)
    const selected=recent().filter(r=>r.active&&r.chat!==id).map(r=>{
      const score=[...terms(r.title+' '+r.summary)].filter(w=>keys.has(w)).length
      return {...r,score}
    }).filter(r=>r.score>0||/之前|昨天|上次|复习计划|最近学/.test(question))
    return selected.sort((a,b)=>b.score-a.score).slice(0,2).map(r=>r.summary).join('\n').slice(0,650)
  }
  async function work(manual){
    const cutoff=manual?now()+1:midnight(now())
    error=''
    for(const {id,updated,body} of db.prepare('SELECT id,updated,body FROM history ORDER BY updated').all()){
      const messages=JSON.parse(body)
      let start=position.get(id).n
      // Examples copied into an example-based conversation are not student activity.
      while(messages[start]?.example)start++
      while(start<messages.length){
        if(!state().enabled||paused)return
        const lines=[]
        let end=start
        while(end+1<messages.length&&lines.length<8){
          const q=messages[end],a=messages[end+1]
          if(q.role!=='user'||a.role!=='assistant'||(a.completed??updated)>=cutoff)break
          lines.push(excerpt(q)+'\n'+excerpt(a))
          end+=2
        }
        if(end===start)break
        const summary=(await summarize(lines.join('\n\n'))).trim().slice(0,650)
        if(!summary)throw Error('没有生成摘要')
        // One row records both the summary and its high-water mark atomically.
        db.prepare('INSERT INTO journal(chat,start,end,summary,stamp) VALUES (?,?,?,?,?)').run(id,start,end,summary,now())
        start=end
      }
    }
    if(!manual)db.prepare('UPDATE journal_state SET due=? WHERE id=1').run(nextMidnight(cutoff))
  }
  function run(manual=false){
    if(inflight)return inflight
    const {enabled,due}=state()
    if(!enabled||!manual&&(now()<due||now()<retryAfter))return Promise.resolve()
    inflight=work(manual).catch(()=>{
      error='总结未完成，已保留进度。请检查模型连接或稍后重试。'
      retryAfter=now()+30*60000
    }).finally(()=>{inflight=null})
    return inflight
  }
  function schedule(){
    clearTimeout(timer)
    if(paused)return
    const {due,enabled}=state()
    if(!enabled)return
    const delay=Math.min(60000,Math.max(0,Math.max(retryAfter,due)-now()))
    timer=setTimeout(async()=>{await run();schedule()},delay)
    timer.unref()
  }
  async function edit({op,id,value}){
    if(op==='run')await run(true)
    else if(op==='enable'&&typeof value==='boolean'){
      db.prepare('UPDATE journal_state SET enabled=? WHERE id=1').run(+value)
      schedule()
    }else if(op==='use'&&Number.isInteger(id)&&typeof value==='boolean'){
      db.prepare('UPDATE journal SET active=? WHERE id=?').run(+value,id)
    }else throw Error('记忆操作无效')
    return status()
  }
  return {run,recall,status,edit,schedule,stop(){paused=true;clearTimeout(timer)}}
}
