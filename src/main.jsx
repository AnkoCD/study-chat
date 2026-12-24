import React,{useEffect,useRef,useState,memo} from 'react'
import {createRoot} from 'react-dom/client'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import {PanelLeft,SquarePen,Search,BookOpen,Grid2x2,ChartSpline,MoveUpRight,Sun,Moon,ArrowUp,Globe,Brain,Plus,X,Check,Copy,Download,Square,FileText,ChevronDown,Settings2,ArrowDown,MessageSquare,Info,Paperclip,Cog,Lightbulb,Scale} from 'lucide-react'
import 'katex/dist/katex.min.css'
import './style.css'
import './clean.css'
import {Workspace,levels,api,Traces,blanks,emptyIndex,PythonBox} from './Workspace.jsx'
import {Library,Blocks,Shapes,Braces,ChevronRight} from 'lucide-react'
import {lessons} from '../lessons.mjs'
import {Figure} from './Figure.jsx'
import {segments} from './visuals.mjs'
import {Usage,Verdict} from './Verification.jsx'
import './canvas.css'
import {Practice,Journal} from './Study.jsx'
import {practiceMode} from './practice.mjs'
import {ListChecks} from 'lucide-react'
import {BookX,ChartNoAxesColumn,MessageSquarePlus,Shrink} from 'lucide-react'
import {SelectionMenu,SideChat,Mistakes,Expenses} from './Extras.jsx'
import {commands,matchCommands,CommandList} from './Commands.jsx'
import './theme.css'

const icons=[Grid2x2,ChartSpline,MoveUpRight,Cog,Lightbulb,Scale,ChartSpline,Grid2x2,Shapes,ChartSpline,Scale,ListChecks]
const blank={id:'',messages:[],title:'新聊天'}
const modes=['示例模式','DeepSeek Flash']
const jsonHeaders={'Content-Type':'application/json'}
const MarkdownText=memo(function MarkdownText({text}){
  return <Markdown remarkPlugins={[remarkMath,remarkGfm]} rehypePlugins={[[rehypeKatex,{trust:false,maxSize:16,maxExpand:500}]]}
    components={{img:({alt})=><span>{alt}</span>,pre:({children})=>{
      const code=children?.props
      return <><pre>{children}</pre>{/^language-(py|python|python3)$/.test(code?.className)&&<details><summary>在 Python 沙箱中运行</summary><PythonBox initial={String(code.children)}/></details>}</>
    },a:({href,children})=><a target="_blank" rel="noopener noreferrer" href={/^https?:\/\//.test(href)?href:undefined}>{children}</a>}}>{text}</Markdown>
})
function Answer({message:m,onChange,stream,index,canvas,dock,repair,chatId}) {
  const [copied,set]=useState(false)
  const pieces=segments(stream?m.text.replace(/^```verify\s*[^]*/m,''):m.text,stream)
  async function copy(){
    await navigator.clipboard.writeText(m.text)
    set(true);setTimeout(()=>set(false),1700)
  }
  return <article>
    <Traces message={m}/>
    {m.compact&&<small>已压缩 {m.compact.turns} 轮早期对话 · {m.compact.method==='local'?'本地节选':'保留摘要'}，原文仍可查看</small>}
    {m.recalled&&<small>已参考学习摘要</small>}
    {m.practice?<Practice message={m} storage={chatId+'.'+index} Text={MarkdownText}/>:pieces.map((part,i)=>{
      if(!part.lang)return <MarkdownText key={i} text={part.text}/>
      if(!part.closed||stream)return <small className="drawingStatus" key={i}>{stream?'正在准备互动图…':'图形数据不完整，请重新生成。'}</small>
      const id=index+'-'+i
      return <Figure key={i} lang={part.lang} spec={part.body} secant={/割线|secant/i.test(m.text)} onChange={onChange}
        docked={canvas===id} onDock={v=>dock(v?id:'')} onRepair={repair&&!m.repair?()=>repair(index,i):null}/>
    })}
    {m.sources?.length>0&&<details><summary>引用来源 · {m.sources.length}</summary>{m.sources.map(s=><p key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a></p>)}</details>}
    <Verdict value={m.check}/>
    {m.repair==='failed'&&<small className="repairNote">未能修复图形，已停止自动重试。</small>}
    {!stream&&<div className="answerTools"><button className="tool" title="复制回答" onClick={copy}>{copied?<Check/>:<Copy/>}</button>
      {m.repair==='repaired'&&<small>已自动修复图形</small>}{m.automatic&&<small>自动 · {levels[m.effort]}</small>}<Usage usage={m.usage}/></div>}
  </article>
}

function App(){
  const [info,configure]=useState({history:[],memory:'',ready:false})
  const [chat,display]=useState(blank)
  const [side,branch]=useState(null),[compacting,pack]=useState(false),[notice,report]=useState('')
  function startBranch(selected='',draft=''){
    if(selected.length>4000){warn('请选中 4000 字以内的内容。');return}
    pin('');popup('');branch({quote:selected,draft,parent:chat.id,key:crypto.randomUUID()})
    if(innerWidth<1200)sidebar(false)
  }
  function quote(value){
    edit(old=>(old?old+'\n':'')+value.split('\n').map(line=>'> '+line).join('\n')+'\n\n')
    if(innerWidth<=800)branch(null)
    requestAnimationFrame(()=>area.current.focus())
  }
  async function compactNow(){
    popup('');pack(true);report('正在压缩早期对话…')
    try{
      const r=await api('compact',{id:chat.id})
      report(r.compact?'已压缩 '+r.compact.turns+' 轮，原始消息仍然保留。':'对话较短，暂时无需压缩。')
    }catch(e){report(e.message)}finally{pack(false)}
  }
  const [canvas,pin]=useState(''),[fresh,last]=useState(-1),[fixing,fix]=useState(false)
  const [options,settings]=useState(()=>({math:localStorage.math||'auto',repair:localStorage.repair!=='false',cache:localStorage.cache!=='false'}))
  function option(key,value){localStorage[key]=String(value);settings(old=>({...old,[key]:value}))}
  function dock(id){
    if(id)branch(null)
    if(id&&innerWidth<1250)sidebar(false)
    pin(id)
  }
  async function repair(index,part){
    if(fixing||abort.current||!chat.id||index!==fresh)return
    fix(true);last(-1)
    const id=chat.id
    try{
      const m=await api('repair',{id,index,part})
      display(c=>c.id!==id?c:{...c,messages:c.messages.map((v,i)=>i===index?m:v)})
    }catch{warn('自动修复未完成，已停止重试。')}finally{fix(false)}
  }
  const [loading,setLoading]=useState(true)
  const [session,remount]=useState(0)
  const [dark,theme]=useState(localStorage.theme==='dark')
  const [open,sidebar]=useState(innerWidth>800)
  const [modal,show]=useState(''),[memory,remember]=useState(''),[query,search]=useState('')
  const [text,edit]=useState(''),[effort,thinking]=useState(Object.hasOwn(levels,localStorage.effort)?localStorage.effort:'auto'),[web,network]=useState(false)
  const [index,updateIndex]=useState(emptyIndex),[tools,setTools]=useState(blanks)
  const [menu,popup]=useState(''),[examples,expand]=useState(false)
  const workspace=['资料空间','Skills','MCP','Python'].includes(modal)
  const [pending,update]=useState(null),[stage,status]=useState(''),[error,warn]=useState('')
  const [turn,setTurn]=useState(''),[adding,add]=useState(false)
  const [file,attach]=useState(null),[visual,observe]=useState(''),[down,more]=useState(false)
  const area=useRef(),upload=useRef(),scroll=useRef(),abort=useRef(),sticky=useRef(false),dialog=useRef()
  const ready=info.ready
  const [due,setDue]=useState(0),[highlight,point]=useState(0)
  useEffect(()=>{
    function refresh(){
      if(!document.hidden)api('review').then(({due})=>setDue(due)).catch(()=>{})
    }
    refresh()
    const timer=setInterval(refresh,60000)
    window.addEventListener('focus',refresh)
    return ()=>{clearInterval(timer);window.removeEventListener('focus',refresh)}
  },[modal,chat.id])
  const optionsList=menu==='slash'?matchCommands(commands({page,startBranch,compactNow,load,search,edit,remember,info,web,network,download,popup,chat,due,pending}),text):[]
  function runCommand(i){
    const choice=optionsList[i]
    if(!choice)return
    if(choice[5]){report(choice[5]);return}
    popup('');edit('');report('')
    choice[4]()
  }
  function typeInput(e){
    const value=e.target.value
    edit(value);point(0)
    popup(value.startsWith('/')?'slash':'')
  }
  function inputKey(e){
    if(e.nativeEvent.isComposing||e.keyCode===229)return
    if(optionsList.length){
      if(e.key==='ArrowUp'||e.key==='ArrowDown'){
        e.preventDefault()
        point(i=>(i+(e.key==='ArrowDown'?1:-1)+optionsList.length)%optionsList.length)
        return
      }
      if((e.key==='Enter'||e.key==='Tab')&&!e.shiftKey){e.preventDefault();runCommand(highlight);return}
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();popup('');return}
    }
    if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send()}
  }
  const home=!chat.messages.length&&!pending
  function page(name){popup('');show(name);if(innerWidth<=800)sidebar(false)}
  function menuFor(name){popup(menu===name?'':name)}
  useEffect(()=>{
    api('library').then(updateIndex).catch(()=>warn('加载资料空间失败，请检查本地配置。'))
    const dismiss=e=>{if(!e.target.closest('.hasMenu,.slashMenu,.composer textarea'))popup('')}
    const escape=e=>{if(e.key==='Escape'){popup('');if(!dialog.current.open)branch(null)}}
    document.addEventListener('pointerdown',dismiss)
    document.addEventListener('keydown',escape)
    return ()=>{document.removeEventListener('pointerdown',dismiss);document.removeEventListener('keydown',escape)}
  },[])
  function choose(c) {
    branch(null);report('')
    pin('');last(-1)
    remount(n=>n+1);sticky.current=false;more(false);popup('')
    display(c);localStorage.chat=c.id;warn('');observe('');show('');edit('');attach(null)
    if(innerWidth<=800) sidebar(false)
    requestAnimationFrame(()=>{
      const el=scroll.current
      el.scrollTop=lessons.some(l=>l.id===c.id)?0:el.scrollHeight
      if(!c.id) area.current.focus()
    })
  }
  async function load(id) {
    if(abort.current||fixing) return
    if(!id) return choose(blank)
    const example=lessons.find(l=>l.id===id)
    if(example) return choose(example)
    try {
      const r=await fetch('/api/chat/'+id)
      if(!r.ok) throw Error()
      choose(await r.json())
    } catch {warn('对话载入失败，请刷新重试。')}
  }
  useEffect(()=>{
    fetch('/api/info').then(r=>r.json()).then(async data=>{
      configure(data);remember(data.memory)
      const deepLink=lessons.find(l=>location.hash==='#'+l.id)
      if(deepLink) {choose(deepLink);window.history.replaceState(null,'',location.pathname)}
      else if(localStorage.chat!==undefined) await load(localStorage.chat)
      else choose(data.ready?blank:lessons[0])
    }).catch(()=>warn('没有连上本地服务，请检查后端是否运行。')).finally(()=>setLoading(false))
    const close=e=>{if(e.key==='Escape'&&innerWidth<=800) sidebar(false)}
    const width=window.matchMedia('(max-width:800px)')
    const adapt=e=>sidebar(!e.matches)
    width.addEventListener('change',adapt)
    window.addEventListener('keydown',close)
    return ()=>{window.removeEventListener('keydown',close);width.removeEventListener('change',adapt)}
  },[])
  useEffect(()=>{
    document.documentElement.dataset.theme=dark?'dark':'light';localStorage.theme=dark?'dark':'light'
  },[dark])
  useEffect(()=>{
    if(modal) dialog.current.showModal()
    else dialog.current.close()
  },[modal])
  useEffect(()=>{
    if(sticky.current) scroll.current.scrollTop=scroll.current.scrollHeight
  },[pending,chat])
  useEffect(()=>{
    area.current.style.height='auto'
    area.current.style.height=Math.min(164,area.current.scrollHeight)+'px'
  },[text])
  function select(file) {
    warn('')
    if(!file) return
    if(file.size>8388608||!file.size||!/\.(png|jpe?g|webp|pdf|docx|pptx|txt|md|csv)$/i.test(file.name)) return warn('请选择 8 MB 以内的图片、PDF、DOCX、PPTX 或文本文件。')
    attach(file)
  }
  async function saveMemory(){
    const r=await fetch('/api/memory',{method:'POST',headers:jsonHeaders,body:JSON.stringify({memory})}).catch(()=>null)
    if(r?.ok) configure({...info,memory})
    else warn('保存偏好失败。')
    show('')
  }
  async function interject(){
    const line=text.trim()
    if(adding||!line||!turn)return
    add(true);warn('')
    try{
      await api('interject',{text:line,turn})
      edit(old=>old.trim()===line?'':old)
    }catch(e){warn(e.message)}finally{add(false);area.current?.focus()}
  }
  async function send(){
    if(optionsList.length)return runCommand(highlight)
    if(/^\/btw(?:\s|$)/i.test(text.trim())){startBranch('',text.trim().slice(4).trim());edit('');return}
    if(text.trim()==='/compact'){
      if(pending||compacting||fixing||!chat.id||lessons.some(l=>l.id===chat.id))return report('请在已保存的对话中，等回答结束后再压缩。')
      edit('');return compactNow()
    }
    if(compacting)return
    if(pending)return interject()
    if(abort.current||fixing) return
    if(!ready) return show('接入 DeepSeek')
    const question=text.trim()||(file?'请帮我讲解这份资料。':'')
    if(!question) return
    const controller=new AbortController()
    abort.current=controller
    const signal=controller.signal
    sticky.current=true
    let parts=[question]
    edit('');warn('');status('正在连接…');update({parts,answer:''});attach(null)
    try {
      const data=file?await new Promise((resolve,reject)=>{
        const reader=new FileReader()
        reader.onload=()=>resolve({name:file.name,data:reader.result.split(',')[1]})
        reader.onerror=()=>reject(Error('读取文件失败。'))
        reader.readAsDataURL(file)
      }):null
      const r=await fetch('/api/chat',{method:'POST',headers:jsonHeaders,signal,body:JSON.stringify({id:chat.id,question,file:data,visual,effort,web,...tools,...options})})
      if(!r.ok) throw Error((await r.json()).error||'连接失败。')
      let rest='',answer=''
      for await(const chunk of r.body.pipeThrough(new TextDecoderStream())) {
        const lines=(rest+chunk).split('\n')
        rest=lines.pop()
        for(const line of lines) {
          const event=JSON.parse(line)
          if(event.error) throw Error(event.error)
          if(event.turn)setTurn(event.turn)
          if(event.restart){
            parts=event.restart;answer=''
            update({parts,answer});status('正在合并补充要求…')
          }
          if(event.stage){
            if(/正在使用|正在查阅|正在补充|正在用 SymPy/.test(event.stage))setTurn('')
            status(practiceMode(parts.join(' '))&&event.stage==='正在回答…'?'正在准备练习…':event.stage)
          }
          if(event.delta) {answer+=event.delta;update({parts,answer})}
          if(event.done) {
            if(event.chat.messages.at(-1).practice){
              sticky.current=false
              requestAnimationFrame(()=>scroll.current?.querySelector('article:last-child')?.scrollIntoView({block:'start'}))
            }
            last(event.chat.messages.length-1)
            const nextPart=segments(event.chat.messages.at(-1).text).findIndex(p=>p.lang)
            if(nextPart>=0)pin(old=>old?(event.chat.messages.length-1)+'-'+nextPart:'')
            display(event.chat);localStorage.chat=event.chat.id;observe('')
            configure({...info,history:event.history})
            return
          }
        }
      }
      throw Error('连接提前结束。')
    } catch(e) {
      warn(signal.aborted?'已停止生成。':e.message)
      edit(old=>[...parts,old].filter(Boolean).join('\n'));attach(file)
    } finally {update(null);setTurn('');abort.current=null}
  }
  function download(){
    const content=chat.messages.map(m=>'## '+(m.role==='user'?'我':'知页')+'\n\n'+m.text+'\n\n'+(m.sources||[]).map(s=>s.url).join('\n')).join('\n\n')
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([content],{type:'text/markdown'}))
    a.download=chat.title+'.md';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
  }
  const matches=[...info.history,...lessons].filter(c=>c.title.includes(query.trim()))
  const list=(items)=>items.map(l=>{
    const Icon=icons[lessons.indexOf(l)]||MessageSquare
    return <button disabled={!!pending} className={'item '+(chat.id===l.id?'current':'')} key={l.id} onClick={()=>load(l.id)}>{lessons.includes(l)&&<Icon/>}<span>{l.title}</span></button>
  })
  return <div className={'app '+(open?'open':'')+(canvas?' withCanvas':'')+(side?' withSide':'')}>
    <SelectionMenu branch={startBranch} quote={quote}/>
    {open&&<div className="shade" onClick={()=>sidebar(false)}/>}
    <aside>
      <div className="brand">
        <button className="wordmark" title="连接设置" onClick={()=>page('接入 DeepSeek')}><img src="/mark.svg" alt=""/>知页<ChevronDown/></button>
        <div className="right"/>
        <button title="搜索聊天" onClick={()=>{search('');page('搜索聊天')}}><Search/></button>
        <button title="收起侧栏" onClick={()=>sidebar(false)}><PanelLeft/></button>
      </div>
      <nav>
        <button className={'item '+(home?'current':'')} disabled={!!pending} onClick={()=>load('')}><SquarePen/>新聊天</button>
        <button className="item" onClick={()=>page('资料空间')}><Library/>资料空间</button>
        <button className="item" onClick={()=>page('Skills')}><Blocks/>插件</button>
        <button className="item" onClick={()=>{remember(info.memory);page('学习记忆')}}><BookOpen/>学习记忆</button>
        <button className="item" onClick={()=>page('错题本')}><BookX/>错题本{!!due&&<span className="reviewBadge">{due} 待复习</span>}</button>
        <button className="item" onClick={()=>page('费用统计')}><ChartNoAxesColumn/>费用统计</button>
        <button className="item toggleLessons" aria-expanded={examples} onClick={()=>expand(!examples)}><Shapes/>互动示例<ChevronRight/></button>
        {examples&&list(lessons)}
        {!!info.history.length&&<><h4>最近</h4>{list(info.history)}</>}
      </nav>
      <button className="profile" onClick={()=>page('接入 DeepSeek')}><span>我</span><div>个人空间<small>{modes[+ready]}</small></div><Settings2/></button>
    </aside>
    <main className={home?'home':''}>
      <header>
        {!open&&<button title="展开侧栏" onClick={()=>sidebar(true)}><PanelLeft/></button>}
        {!home&&<button className="chatTitle" onClick={()=>{search('');page('搜索聊天')}}><strong>{chat.title}</strong><ChevronDown/></button>}
        <div className="right"/>
        <button onClick={()=>side?branch(null):startBranch()} title="侧边聊天 /btw"><MessageSquarePlus/></button>
        <button onClick={()=>theme(!dark)} title={dark?'浅色模式':'深色模式'}>{dark?<Sun/>:<Moon/>}</button>
        {!home&&<button onClick={download} title="导出 Markdown"><Download/></button>}
      </header>
      <div className="scroll" ref={scroll} onScroll={e=>{
        const el=e.currentTarget,dist=el.scrollHeight-el.scrollTop-el.clientHeight
        sticky.current=dist<80;more(dist>110)
      }}>
        <section className="thread">
          {chat.messages.map((m,i)=>m.role==='user'?(m.parts||[m.text]).map((line,j)=><div key={session+'-'+i+'-'+j} className={'bubble'+(j?' added':'')}>
            {!j&&m.name&&<small><Paperclip size={15}/> {m.name}</small>}{line}</div>):
            <Answer key={session+'-'+i} message={m} onChange={observe} index={i} canvas={canvas} dock={dock} chatId={chat.id}
              repair={options.repair&&info.repairEnabled&&i===fresh?repair:null}/>)}
          {pending&&<>{pending.parts.map((line,i)=><div key={i} className={'bubble'+(i?' added':'')}>{line}</div>)}{pending.answer&&<Answer message={{text:pending.answer}} onChange={observe} stream/>}{(!pending.answer||/补充|验算/.test(stage))&&<p className="stage">{stage}</p>}</>}
        </section>
      </div>
      <footer>
        {home&&!loading&&<div className="intro">
          <img className="introMark" src="/mark.svg" alt=""/>
          <h1>今天想学点什么？</h1>
          <p>把问题写下来。知页会配图、推导，并陪你练一遍。</p>
          <div className="starters">
            <button type="button" disabled={!!pending} onClick={()=>load('matrix')}>矩阵线性组合</button>
            <button type="button" disabled={!!pending} onClick={()=>load('curve')}>切线斜率</button>
            <button type="button" disabled={!!pending} onClick={()=>load('practice')}>判断题练习</button>
          </div>
        </div>}
        {down&&!home&&<button className="toEnd" title="跳到底部" onClick={()=>scroll.current.scrollTo({top:scroll.current.scrollHeight,behavior:'smooth'})}><ArrowDown/></button>}
        {error&&<div role="alert">{error}<button onClick={()=>warn('')}><X/></button></div>}
        {notice&&<div className="attachment">{notice}<button onClick={()=>report('')}><X/></button></div>}
        <div className="composer">
          {!!optionsList.length&&<CommandList items={optionsList} index={highlight} run={runCommand}/>}
          {file&&<div className="attachment"><FileText/>{file.name}<button onClick={()=>attach(null)}><X/></button></div>}
          {visual&&<div className="attachment"><ChartSpline/>追问时附带当前图形参数<button title="不附带图形参数" onClick={()=>observe('')}><X/></button></div>}
          <div className="tags">
            {web&&<button onClick={()=>network(false)}>联网搜索<X/></button>}
            {Object.keys(blanks).map(k=>tools[k]!==blanks[k]&&<button key={k} onClick={()=>setTools({...tools,[k]:blanks[k]})}>
              {k==='skill'?index.skills.find(x=>x.id===tools.skill)?.name:k==='knowledge'?tools.knowledge==='off'?'知识库已关闭':index.docs.find(x=>x.id===tools.knowledge)?.name:k==='mcp'?'MCP · '+tools.mcp:'Python'}<X/></button>)}
          </div>
          <div className="bar">
            <input hidden type="file" accept=".png,.jpg,.jpeg,.webp,.pdf,.pptx,.docx,.md,.csv,.txt" ref={upload} onChange={e=>{select(e.target.files[0]);e.target.value=''}}/>
            <div className="hasMenu">
              <button disabled={!!pending} title="附件与工具" aria-expanded={menu==='tools'} onClick={()=>menuFor('tools')}><Plus/></button>
              {menu==='tools'&&<div className="popover add">
                <button onClick={()=>{popup('');upload.current.click()}}><Paperclip/>添加图片或文件</button>
                <button onClick={()=>{popup('');edit(t=>t+' 请生成 5 张基础判断题闪卡');area.current.focus()}}><ListChecks/>Flashcard 基础题</button>
                <button onClick={()=>{network(!web);popup('')}}><Globe/>联网搜索{web&&<Check/>}</button>
                <button onClick={()=>page('资料空间')}><Library/>知识库</button>
                <button onClick={()=>page('Skills')}><Blocks/>Skills 与 MCP</button>
                <button onClick={()=>page('Python')}><Braces/>Python 沙箱</button>
                {!!chat.id&&!lessons.some(l=>l.id===chat.id)&&<button disabled={compacting} onClick={compactNow}><Shrink/>压缩早期对话</button>}
              </div>}
            </div>
            <textarea ref={area} placeholder={pending?'补充要求，回车插话':home?'询问知页':'继续提问'} rows="1" maxLength={16000} value={text}
              aria-label="输入问题" aria-autocomplete="list" aria-controls={optionsList.length?'slash-list':undefined} aria-activedescendant={optionsList[highlight]?'cmd-'+optionsList[highlight][0]:undefined}
              onChange={typeInput} onPaste={e=>{if(e.clipboardData.files.length){e.preventDefault();if(!pending)select(e.clipboardData.files[0])}}}
              onKeyDown={inputKey}/>
            {pending?<button className="interrupt" title="插话后结合补充重新生成，已产生的用量可能计费" disabled={!turn||adding||!text.trim()} onClick={interject}>插话</button>:<div className="hasMenu">
              <button className="connection" title="思考强度" aria-expanded={menu==='level'} onClick={()=>menuFor('level')}><span>{ready?'DeepSeek':'示例'}</span>{levels[effort]}<ChevronDown/></button>
              {menu==='level'&&<div className="popover level">
                <small>思考强度</small>
                {Object.entries(levels).map(([id,label])=><button key={id} aria-pressed={effort===id} onClick={()=>{thinking(id);localStorage.effort=id;popup('')}}>{label}{effort===id&&<Check/>}</button>)}
              </div>}
            </div>}
            <button className="send" title={pending?'停止生成':'发送'} disabled={compacting||fixing||ready&&!text.trim()&&!file&&!pending} onClick={()=>pending?abort.current?.abort():send()}>{pending?<Square fill="currentColor"/>:<ArrowUp/>}</button>
          </div>
        </div>
        {(!home||!ready)&&<div className="notice">{ready?'回答和图形可能有误，请核对重要信息。':<>当前为互动示例，<button onClick={()=>page('接入 DeepSeek')}>接入 DeepSeek</button> 后即可自由提问。</>}</div>}
      </footer>
    </main>
    {side&&<SideChat key={side.key} Text={MarkdownText} start={side} parent={side.parent} effort={effort} quote={quote} close={()=>branch(null)}/>}
    <dialog className={'panel '+(workspace||['费用统计','错题本','今日复习'].includes(modal)?'wide':'')} ref={dialog} onCancel={()=>show('')} onClick={e=>{if(e.target===dialog.current)show('')}}>
      <div className="panelInner"><div className="fighead"><strong>{modal}</strong><button title="关闭" onClick={()=>show('')}><X/></button></div>
      {workspace?<Workspace key={modal} page={modal} show={page} index={index} update={updateIndex} tools={tools} setTools={setTools} insert={edit}/>:modal==='搜索聊天'?<>
        <input autoFocus placeholder="按标题搜索" value={query} onChange={e=>search(e.target.value)}/>
        {matches.length?list(matches):<p>没有找到匹配的对话。</p>}
      </>:['错题本','今日复习'].includes(modal)?<Mistakes Text={MarkdownText} load={load} review={modal==='今日复习'} setDue={setDue}/>:modal==='费用统计'?<Expenses/>:modal==='学习记忆'?<>
        <p>这里的学习背景与回答偏好会随每次提问发送给 DeepSeek。支持手动编辑，清空并保存即可停用。</p>
        <textarea placeholder="例如，我在学线性代数，先讲直观含义，再给出严格推导。" rows={6} value={memory} maxLength={4000} onChange={e=>remember(e.target.value)}/>
        <button className="primary" onClick={saveMemory}>保存</button>
        <Journal/>
      </>:<>
        <p><Info size={16}/> {ready?'服务器已配置密钥，当前使用 DeepSeek Flash。':'当前可以离线操作示例图。自由问答需要在服务端设置密钥。'}</p>
        <div className="preferences">
          <label>数学验算<select value={options.math} onChange={e=>option('math',e.target.value)}><option value="auto">自动识别</option><option value="on">优先验算</option><option value="off">关闭</option></select></label>
          <label>自动修复互动图<input type="checkbox" checked={options.repair&&!!info.repairEnabled} disabled={!info.repairEnabled} onChange={e=>option('repair',e.target.checked)}/></label>
          <label>复用相同学习题 · 30 分钟<input type="checkbox" checked={options.cache} onChange={e=>option('cache',e.target.checked)}/></label>
        </div>
        <p>缺图、格式错误或新图运行失败时，最多追加一次补图请求。标签避让和 SymPy 运算在本地执行。关闭复用后，新问题直接请求模型。</p>
        {!ready&&<ol><li>复制项目中的 <code>.env.example</code> 为 <code>.env</code>。</li><li>填写 <code>DEEPSEEK_API_KEY</code> 并重启服务。</li></ol>}
        <p>提问时会发送相关历史、学习记忆、图形参数和附件。对话较长时，将早期问答节选发送给 DeepSeek 生成摘要，可能另计用量。原文保留，可用 /compact 主动压缩。</p>
        <a href="https://platform.deepseek.com/api_keys" target="_blank" rel="noreferrer">管理 DeepSeek 密钥 ↗</a>
      </>}
      </div>
    </dialog>
  </div>
}
createRoot(document.getElementById('root')).render(<App/>)
