import React,{useEffect,useRef,useState} from 'react'
import {Calculator} from './Verification.jsx'
import {Plus,Upload,Play,Square,FileText,Library,Check,Box,Braces,Blocks,ArrowLeft,Archive,RotateCcw,Pencil,Search} from 'lucide-react'

export const levels={auto:'自动',none:'关闭',low:'低',high:'高',max:'最高'}
export const blanks={skill:'',knowledge:'auto',usePython:false,mcp:''}
export const emptyIndex={skills:[],docs:[],servers:[]}
export async function api(path,data,signal){
  const r=await fetch('/api/'+path,{signal,...(data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})})
  const obj=await r.json()
  if(!r.ok)throw Error(obj.error||'请求失败')
  return obj
}
function Files({items}){
  return items?.map(f=>{
    const image=/\.png$/i.test(f.name)
    const url='data:'+(image?'image/png':'application/octet-stream')+';base64,'+f.data
    return <div className="pyfile" key={f.name}>{image&&<img alt={f.name} src={url}/>}<a href={url} download={f.name}>下载 {f.name}</a></div>
  })
}
export function PythonBox({initial='',attach}){
  const [files,setFiles]=useState([])
  const [code,edit]=useState(initial||'import math\n\nprint(math.factorial(10))')
  const [result,set]=useState(''),[busy,wait]=useState(false)
  const controller=useRef()
  useEffect(()=>()=>controller.current?.abort(),[])
  async function run(){
    if(busy){controller.current?.abort();return}
    controller.current=new AbortController()
    wait(true);set('');setFiles([])
    try{
      const r=await api('python',{code},controller.current.signal)
      if(r.ok)setFiles(r.files)
      set([r.output,r.error,r.stopped?'已中断，可能超过时间或资源上限。':'',r.truncated?'输出已截断。':''].filter(Boolean).join('\n')||'程序已执行，没有文本输出。')
    }catch(e){set(e.name==='AbortError'?'已停止。':e.message)}finally{wait(false)}
  }
  return <div className="pybox">
    <textarea aria-label="Python 代码" rows={Math.min(16,Math.max(6,code.split('\n').length+1))} spellCheck={false} value={code} maxLength={16000} onChange={e=>{edit(e.target.value);set('')}} disabled={busy}/>
    <div className="hrow"><button className="primary" disabled={!code.trim()} onClick={run}>{busy?<Square/>:<Play/>}{busy?'停止':'运行'}</button>
      <small>{busy?'执行中…':'独立环境 · 上限 8 秒'}</small>
      {result&&attach&&<button className="plain" onClick={()=>attach(code,result)}>带入提问</button>}</div>
    {result&&<pre className="output">{result}</pre>}
    <Files items={files}/>
  </div>
}

export function Traces({message:m}){
  return <div className="traces">
    {m.skill&&<small>技能 · {m.skill}</small>}
    {m.references?.length>0&&<details><summary>知识库 · {m.references.length} 个参考段落</summary>
      {m.references.map((r,i)=><div className="snippet" key={i}><b>[{i+1}] {r.name} · 第 {r.idx} 段</b><p>{r.body}</p></div>)}
    </details>}
    {m.actions?.map((a,i)=><div key={i}><details><summary>{a.title} · 查看调用</summary>
      <pre>{a.input}</pre><pre>{a.content}</pre>
      {a.title==='Python'&&<details><summary>编辑并重新运行</summary><PythonBox initial={a.input}/></details>}
    </details><Files items={a.files}/></div>)}
  </div>
}

export function Workspace({page,show,index,update,tools,setTools,insert}){
  const [form,change]=useState(null),[error,warn]=useState(''),[busy,wait]=useState(false)
  const [q,query]=useState(''),[hits,results]=useState(null),[found,discovered]=useState({})
  const [archive,archived]=useState(false)
  const upload=useRef()
  const docs=page==='资料空间'
  const select=(key,v)=>setTools(old=>({...old,[key]:v}))
  const tasks=async fn=>{
    wait(true);warn('')
    try{await fn()}catch(e){warn(e.message)}finally{wait(false)}
  }
  function save(payload){
    return tasks(async()=>{
      const data=await api('library',payload)
      update(old=>({...old,...data}))
      if(tools.skill&&!data.skills.some(s=>s.id===tools.skill&&s.active))select('skill','')
      if(!['off','auto'].includes(tools.knowledge)&&!data.docs.some(d=>d.active&&d.id===tools.knowledge))select('knowledge','auto')
      change(null);results(null)
    })
  }
  async function importFile(file){
    if(!file)return
    if(file.size>(docs?8388608:64000))return warn('文件过大，请拆分后再导入。')
    try{
      if(!docs)return save({op:'save',markdown:await file.text()})
      const data=await new Promise((resolve,reject)=>{
        const reader=new FileReader()
        reader.onload=()=>resolve(reader.result.split(',')[1])
        reader.onerror=()=>reject(Error('读取失败'))
        reader.readAsDataURL(file)
      })
      await save({op:'add',file:{name:file.name,data}})
    }catch(e){warn(e.message)}
  }
  function field(key,placeholder,limit,large=false){
    const Tag=large?'textarea':'input'
    return <Tag placeholder={placeholder} aria-label={placeholder} value={form[key]||''} rows={large?8:undefined} maxLength={limit} onChange={e=>change({...form,[key]:e.target.value})}/>
  }
  const choose=(k,value,label)=> <button className={'pill '+(tools[k]===value?'active':'')} aria-pressed={tools[k]===value} onClick={()=>select(k,value)}>{tools[k]===value&&<Check/>}{label}</button>
  const runSearch=()=>tasks(async()=>results(await api('find',{query:q})))
  return <div className="workpane">
    {!docs&&<div className="tabbar">{[['Skills',Blocks],['MCP',Box],['Python',Braces]].map(([t,I])=><button key={t} aria-pressed={page===t} onClick={()=>show(t)}><I/>{t}</button>)}</div>}
    {error&&<p role="alert">{error}</p>}
    {busy&&<small>处理中…</small>}
    {form?<div>
      {field('name',docs?'资料标题':'技能名称',docs?160:60)}
      {!docs&&field('description','简要描述',1024)}
      {field('body',docs?'粘贴需要长期查阅的文字':'告诉助手如何处理问题',docs?1000000:12000,true)}
      <div className="hrow"><button className="plain" onClick={()=>{change(null);warn('')}}><ArrowLeft/>返回</button>
        <button disabled={busy} className="primary" onClick={()=>save({...form,op:docs?'add':'save'})}>保存</button></div>
    </div>:<>
    {(docs||page==='Skills')&&<>
      <div className="hrow"><button className="plain" disabled={busy} onClick={()=>upload.current.click()}><Upload/>{docs?'导入文档':'导入 SKILL.md'}</button>
        <input hidden type="file" ref={upload} accept={docs?'.txt,.md,.csv,.pdf,.docx,.pptx':'.md'} onChange={e=>{importFile(e.target.files[0]);e.target.value=''}}/>
        <button className="plain" onClick={()=>change({})}><Plus/>{docs?'新建笔记':'新建技能'}</button>
        <button className="quiet" onClick={()=>{archived(!archive);results(null)}}>{archive?'返回列表':docs?'已归档':'已停用'}</button>
      </div>
      <p className="explain">{docs?'支持 PDF、DOCX、PPTX、TXT、MD 和 CSV，每份最多 8 MB。自动检索只将匹配的段落发给模型。':'选择一个技能用于后续提问，也可导入含名称、描述和正文的 SKILL.md。仅加载文字指令。'}</p>
      {docs&&!archive&&<div className="finder"><Search/><input aria-label="搜索知识库" placeholder="搜索知识库" value={q} onChange={e=>{query(e.target.value);results(null)}} onKeyDown={e=>{if(e.key==='Enter')runSearch()}}/><button onClick={runSearch}>搜索</button></div>}
      {docs?<div className="hrow">{choose('knowledge','auto','自动检索')}{choose('knowledge','off','不使用')}</div>:choose('skill','','不使用技能')}
      {hits?<>
        {hits.map((h,i)=><div className="snippet" key={i}><b>{h.name} · 第 {h.idx} 段</b><p>{h.body}</p></div>)}
        {!hits.length&&<p>没有匹配的资料。</p>}
        <button className="plain" onClick={()=>{query('');results(null)}}>返回全部资料</button>
      </>:<div className="records">
        {(docs?index.docs:index.skills).filter(o=>Boolean(o.active)!==archive).map(o=><div className="record" key={o.id}>
          {docs?<FileText/>:<Blocks/>}
          <div><b>{o.name}</b><small>{docs?o.size.toLocaleString()+' 字符':o.description}</small></div>
          {!archive&&choose(docs?'knowledge':'skill',o.id,tools[docs?'knowledge':'skill']===o.id?'已选择':'使用')}
          {!docs&&<button title="编辑" onClick={()=>change(o)}><Pencil/></button>}
          <button disabled={busy} title={archive?'恢复':docs?'归档':'停用'} onClick={()=>save({op:docs?'toggleDoc':'toggleSkill',id:o.id})}>{archive?<RotateCcw/>:<Archive/>}</button>
        </div>)}
        {!(docs?index.docs:index.skills).some(o=>Boolean(o.active)!==archive)&&<div className="noItems"><Library/>{archive?'这里暂时没有内容':docs?'导入一份讲义，或新建一篇笔记':'尚未启用技能'}</div>}
      </div>}
    </>}
    {page==='MCP'&&<>
      <p className="explain">选中服务后，模型可调用其白名单工具。仅添加可信服务，外部服务会收到调用参数。</p>
      {choose('mcp','','关闭 MCP')}
      {index.servers.map(s=><div key={s.id}>
        <div className="record"><Box/><div><b>{s.title}</b><small>{s.transport}</small></div>
          <button disabled={busy} className="plain" onClick={()=>tasks(async()=>discovered({...found,[s.id]:await api('discover',{id:s.id})}))}>检查连接</button>
          {choose('mcp',s.id,tools.mcp===s.id?'已启用':'启用')}
        </div>
        {found[s.id]&&<div className="snippet">连接成功 · {found[s.id].length} 个工具{found[s.id].map(t=><p key={t.name}><strong>{t.name}</strong>　{t.description}</p>)}</div>}
      </div>)}
      <small>在项目根目录的 mcp.json 中配置更多服务。支持 stdio 和 Streamable HTTP。</small>
    </>}
    {page==='Python'&&<>
      <div className="hrow">{choose('usePython',false,'仅手动运行')}{choose('usePython',true,'允许模型调用')}</div>
      <p className="explain">本地 WASI 沙箱支持 SymPy、NumPy、Pandas 和 Matplotlib。每次独立执行，不提供网络或电脑文件访问。用 print 输出，写入 /out/ 的 PNG、CSV、TXT、JSON、MD 可下载（总计 2 MB 以内）。</p>
      <Calculator api={api}/>
      <PythonBox attach={(code,result)=>{insert('请解释这段程序和运行结果。\n```python\n'+code.slice(0,8000)+'\n```\n'+result.slice(0,7000));show('')}}/>
    </>}
    </>}
  </div>
}
