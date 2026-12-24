import React,{useEffect,useRef,useState} from 'react'
import {ArrowUp,Check,MessageSquarePlus,Square,X,RotateCcw} from 'lucide-react'
import {api,levels} from './Workspace.jsx'
import {Usage} from './Verification.jsx'
import './extras.css'

export function SelectionMenu({quote,branch}){
  const [menu,set]=useState()
  useEffect(()=>{
    const hide=()=>set(null)
    function select(){
      const selection=getSelection()
      if(!selection?.rangeCount||selection.isCollapsed)return hide()
      const range=selection.getRangeAt(0)
      const root=range.commonAncestorContainer
      const node=root.nodeType===1?root:root.parentElement
      if(!node?.closest('.thread article,.thread .bubble')||node.closest('textarea,button'))return hide()
      const rect=range.getBoundingClientRect(),text=selection.toString().trim()
      if(!text||rect.height===0)return hide()
      set({text,x:Math.max(130,Math.min(innerWidth-130,rect.left+rect.width/2)),y:rect.top>54?rect.top-48:Math.min(innerHeight-54,rect.bottom+6)})
    }
    document.addEventListener('selectionchange',select)
    window.addEventListener('scroll',hide,true)
    window.addEventListener('resize',hide)
    return ()=>{document.removeEventListener('selectionchange',select);window.removeEventListener('scroll',hide,true);window.removeEventListener('resize',hide)}
  },[])
  if(!menu)return null
  function apply(fn){fn(menu.text);getSelection()?.removeAllRanges();set(null)}
  return <div className="selectionMenu" style={{left:menu.x,top:menu.y}} onMouseDown={e=>e.preventDefault()}>
    <button onClick={()=>apply(quote)}>添加到对话</button><button onClick={()=>apply(branch)}>在侧边聊天中提问</button>
  </div>
}

export function SideChat({Text,parent,start,close,effort,quote}){
  const [list,items]=useState([]),[current,open]=useState(null),[text,edit]=useState(start.draft||'')
  const [busy,wait]=useState(false),[error,warn]=useState('')
  const log=useRef(),abort=useRef(),box=useRef()
  useEffect(()=>{
    api('branches',{parent}).then(r=>items(r.items)).catch(e=>warn(e.message))
    return ()=>abort.current?.abort()
  },[parent])
  useEffect(()=>{log.current.scrollTop=log.current.scrollHeight},[current,busy])
  async function load(id){
    try{
      const r=await api('branches',{parent,id})
      open(r.branch||{messages:[],quote:''});items(r.items);warn('');edit('');box.current.focus()
    }catch(e){warn(e.message)}
  }
  const selected=current?current.quote:start.quote
  async function send(){
    if(busy||!text.trim())return
    const question=text.trim()
    const controller=new AbortController()
    abort.current=controller
    wait(question);edit('');warn('')
    try{
      const r=await api('btw',{parent,id:current?.id,quote:selected,question,effort},controller.signal)
      open(r.branch);items(r.items)
    }catch(e){edit(old=>[question,old].filter(Boolean).join('\n'));warn(controller.signal.aborted?'已停止侧聊':e.message)}
    finally{wait(false);abort.current=null;box.current?.focus()}
  }
  return <section className="branch" aria-label="侧边聊天">
    <div className="branchTitle"><strong>侧边聊天</strong>
      <select aria-label="侧聊记录" value={current?.id||''} disabled={!!busy} onChange={e=>load(e.target.value)}>
        <option value="">新侧聊</option>{list.map(i=><option key={i.id} value={i.id}>{i.title}</option>)}
      </select>
      <button title="新建侧聊" disabled={!!busy} onClick={()=>load('')}><MessageSquarePlus/></button>
      <button title="关闭侧聊" onClick={close}><X/></button></div>
    <div className="branchLog" ref={log}>
      {selected&&<blockquote>{selected}</blockquote>}
      {!current?.messages.length&&!busy&&<small>{selected?'围绕选中文字提问':'可参考主对话最近两轮'}，侧聊单独保存。</small>}
      {current?.messages.map((m,i)=>m.role==='user'?<div className="bubble" key={i}>{m.text}</div>:
        <article key={i}><Text text={m.text}/><div className="answerTools"><button className="plain" onClick={()=>quote(m.text)}>添加到主对话</button><small>思考 · {levels[m.effort]}</small><Usage usage={m.usage}/></div></article>)}
      {busy&&<><div className="bubble">{busy}</div><small>正在回答…</small></>}
    </div>
    {error&&<div role="alert">{error}</div>}
    <div className="branchInput">
      <textarea ref={box} autoFocus rows={2} aria-label="侧聊问题" placeholder="在侧边聊天中提问" value={text} maxLength={10000} onChange={e=>edit(e.target.value)}
        onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();send()}}}/>
      <button className="send" title={busy?'停止侧聊':'发送侧聊'} disabled={!busy&&!text.trim()} onClick={()=>busy?abort.current?.abort():send()}>{busy?<Square/>:<ArrowUp/>}</button>
    </div>
    <small>DeepSeek · 思考强度 {levels[effort]}</small>
  </section>
}

// Import old browser-only grades once. The server checks the original questions
// and deduplicates against normal submissions, including a concurrent quiz mount.
async function loadBook(){
  const keys=Object.keys(localStorage).filter(k=>k.startsWith('study.attempt.'))
  for(const storage of keys){
    try{
      const raw=localStorage.getItem(storage),grade=JSON.parse(raw)
      if(!grade?.graded||grade.collected||!Array.isArray(grade.picks))continue
      await api('mistakes',{op:'submit',storage,picks:grade.picks,attempt:grade.attempt||'legacy'})
      if(localStorage.getItem(storage)===raw)localStorage.setItem(storage,JSON.stringify({...grade,collected:true}))
    }catch{ /* An old missing chat must not block access to the rest of the book. */ }
  }
  return api('mistakes')
}
export function Mistakes({Text,load,review,setDue}){
  const [rows,set]=useState(),[active,tab]=useState(review?2:0),[query,filter]=useState('')
  const [reveal,show]=useState({}),[error,warn]=useState(''),[busy,wait]=useState(false)
  useEffect(()=>{loadBook().then(set).catch(e=>warn(e.message))},[])
  useEffect(()=>{if(rows)setDue(rows.filter(r=>r.ready).length)},[rows])
  async function edit(row,op,value){
    wait(true);warn('')
    try{
      const updated=await api('mistakes',{op,id:row.id,value})
      set(updated)
      if(op==='retry')show({...reveal,[row.id]:value})
      if(op==='master')show({})
    }catch(e){warn(e.message)}finally{wait(false)}
  }
  const inTab=(r,i)=>i===2?r.ready:r.mastered===i
  const matches=rows?.filter(r=>(inTab(r,active)||r.id in reveal)&&(r.question+r.title).includes(query.trim()))
  const next=rows?.find(r=>!r.ready)?.due
  return <div className="book">
    <div className="tabbar">{['待练习','已掌握','今日复习'].map((t,i)=><button key={i} aria-pressed={active===i} onClick={()=>{tab(i);show({})}}>{t} {rows?.filter(r=>inTab(r,i)).length}</button>)}</div>
    <input placeholder="按题目或对话搜索" value={query} onChange={e=>filter(e.target.value)}/>
    {active===2?<div className="reviewGuide">错题次日复习。到期答对后依次间隔 3、7、15、30、60 天，再错则明天重练。按北京时间换日，逾期的题也会保留。
      {rows&&!rows.some(r=>r.ready)&&<div><b>今天没有待复习的题了。</b>{next&&'下次复习 '+next}</div>}</div>
      :<small>判断题答错后自动加入。答对归入已掌握，仍会按间隔提醒复习。参考答案来自原练习。</small>}
    {error&&<p role="alert">{error}</p>}
    {!rows&&!error&&<div className="noItems">正在整理错题…</div>}
    {matches?.length===0&&(active!==2||query.trim())&&<div className="noItems">{query.trim()?'没有匹配的题目':'这里还没有题目'}</div>}
    {matches?.map(r=>
      <section className="bookItem" key={r.id}>
        <small>答错 {r.misses} 次 · {r.ready?'待复习':'下次复习 '+r.due}</small>
        <Text text={r.question}/>
        {r.id in reveal?<div className={'quizNote '+(r.mastered?'pass':'miss')}>
          <b>{r.mastered?'已掌握':'再想一想'} · 参考答案为{r.answer?'正确':'错误'}</b><Text text={r.why}/>
        </div>:<div className="hrow">{[true,false].map(v=><button key={String(v)} disabled={busy} className="pill" onClick={()=>edit(r,'retry',v)}>{v?'正确':'错误'}</button>)}</div>}
        <div className="bookLinks"><button onClick={()=>load(r.source)}>{r.title} ↗</button>
          <button disabled={busy} onClick={()=>edit(r,'master',!r.mastered)}>{r.mastered?<RotateCcw/>:<Check/>}{r.mastered?'移回待练习':'已掌握'}</button></div>
      </section>)}
  </div>
}

const money=n=>'¥'+n.toFixed(5)
function sum(rows){
  const result={input:0,output:0,hit:0,cost:0,saved:0,calls:0,incomplete:0,n:0}
  for(const r of rows)for(const k of Object.keys(result))result[k]+=r[k]
  return result
}
export function Expenses(){
  const [data,set]=useState(),[range,select]=useState('今天'),[error,warn]=useState('')
  useEffect(()=>{api('expenses').then(set).catch(e=>warn(e.message))},[])
  if(!data)return <p>{error||'正在统计…'}</p>
  const from={'今天':data.today,'近 7 天':data.week,'本月':data.month,'全部':''}[range]
  const rows=data.rows.filter(r=>r.day>=from)
  const total=sum(rows)
  const days=[...new Set(rows.map(r=>r.day))].map(day=>({day,...sum(rows.filter(r=>r.day===day))}))
  const max=Math.max(.000001,...days.map(r=>r.cost))
  return <div className="expenses">
    <div className="tabbar">{['今天','近 7 天','本月','全部'].map(t=><button key={t} aria-pressed={range===t} onClick={()=>select(t)}>{t}</button>)}</div>
    <div className="totalCost"><small>估算费用 · DeepSeek Flash</small><strong>{money(total.cost)}</strong>
      <span>缓存约节省 {money(total.saved)} · 本地复用 {sum(rows.filter(r=>r.kind==='复用')).n} 次</span></div>
    <div className="numbers">{[['请求',total.calls],['输入',total.input],['输出',total.output],['缓存命中率',total.input?(100*total.hit/total.input).toFixed(1)+'%':'—']].map(([key,v])=><div key={key}><small>{key}</small><b>{v.toLocaleString()}</b></div>)}</div>
    {days.length>1&&<div className="costDays">{days.map(d=><div key={d.day}><small>{d.day}</small><i style={{width:(100*d.cost/max)+'%'}}/><span>{money(d.cost)}</span></div>)}</div>}
    <div className="breakdown">{[...new Set(rows.map(r=>r.kind))].map(kind=>{
      const t=sum(rows.filter(r=>r.kind===kind))
      return <div key={kind}><span>{kind}</span><small>{t.input.toLocaleString()} 入 · {t.output.toLocaleString()} 出</small><span>{money(t.cost)}</span></div>
    })}</div>
    {total.incomplete>0&&<p className="repairNote">{total.incomplete} 条请求用量不完整，可能低估。</p>}
    <small>命中 {total.hit.toLocaleString()} 个输入 tokens。按北京时间工作日 9–12、14–18 时高峰估算，未校正法定节假日。旧记录按当前价格折算，文件解析等额外费用未计入。以平台账单为准。<a target="_blank" rel="noreferrer" href="https://api-docs.deepseek.com/zh-cn/quick_start/pricing/">查看单价</a></small>
  </div>
}
