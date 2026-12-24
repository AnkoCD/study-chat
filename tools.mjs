import {spawn} from 'node:child_process'
import {existsSync,readFileSync} from 'node:fs'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'

let running=false
export function python(code,signal){
  if(typeof code!=='string'||!code.trim()||code.length>16000)throw Error('请输入 16000 字以内的 Python 程序')
  if(running)throw Error('沙箱正在执行另一个任务')
  signal?.throwIfAborted()
  running=true
  return new Promise((resolve,reject)=>{
    const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(systemroot|windir|path|temp|tmp|home|userprofile|localappdata|programfiles|systemdrive|pathext|processor_architecture)$/i.test(k)))
    const proc=spawn(process.env.STUDY_PYTHON||'python',['-I','-B','sandbox.py'],{windowsHide:true,env,signal,timeout:45000,stdio:['pipe','pipe','ignore']})
    let raw=''
    proc.stdout.on('data',c=>{raw+=c;if(raw.length>3200000)proc.kill()})
    proc.stdin.on('error',()=>{})
    proc.on('error',()=>reject(Error('沙箱未启动，请检查 Python 运行时')))
    proc.on('close',()=>{
      try {resolve(JSON.parse(raw))}
      catch {reject(Error('沙箱未返回结果，请检查 runtime 安装或执行时限'))}
    })
    proc.stdin.end(JSON.stringify({code}))
  }).finally(()=>{running=false})
}

function servers(){
  const extra=existsSync('mcp.json')?JSON.parse(readFileSync('mcp.json','utf8').replace(/^\uFEFF/,'' )).mcpServers:{}
  return {...extra,study:{command:process.execPath,args:['study-mcp.mjs'],title:'学习计算',allow:['statistics','convert_length']}}
}
export function services(){
  return Object.entries(servers()).map(([id,s])=>({id,title:s.title||id,transport:s.url?'Streamable HTTP':'stdio'}))
}
async function connect(id,signal){
  const all=servers()
  if(!Object.hasOwn(all,id))throw Error('未配置该 MCP 服务')
  const s=all[id]
  const client=new Client({name:'zhiyestudy',version:'1.0.0'})
  const transport=s.url?new StreamableHTTPClientTransport(new URL(s.url),{requestInit:{headers:s.headers||{},redirect:'error'}}):
    new StdioClientTransport({command:s.command,args:s.args||[],env:s.env||{},stderr:'ignore',cwd:s.cwd,maxBufferSize:1000000})
  try {
    await client.connect(transport,{timeout:10000,signal})
    const {tools}=await client.listTools({},{timeout:10000,signal})
    return {client,tools:tools.filter(t=>s.allow?.includes(t.name)).slice(0,15)}
  } catch{
    await client.close().catch(()=>{})
    throw Error('无法连接 MCP 服务，请检查 mcp.json 配置')
  }
}
export async function discover(id){
  const {client,tools}=await connect(id)
  try{return tools.map(({name,description})=>({name,description}))}
  finally{await client.close()}
}
export async function toolsFor({usePython,mcp,signal}){
  const defs=[],handlers=new Map(),actions=[]
  let service
  function add(name,description,input_schema,title,handler){
    defs.push({name,description,input_schema})
    handlers.set(name,{title,handler})
  }
  let files=[]
  if(usePython)add('python','在无网络、无宿主文件的 WASI Python 运行数学、统计和数据计算。支持 numpy 和 pandas。用 print 打印结果。需要交付文件时，保存为 /out/result.csv 或 /out/plot.png 等（限 txt、csv、json、md、png，2 MB 内，前端自动提供下载，无需写链接）。',{type:'object',properties:{code:{type:'string'}},required:['code']},'Python',async({code})=>{
    const r=await python(code,signal)
    files=r.ok?r.files:[]
    return [r.output,r.error,r.stopped?'执行已中断':'',r.truncated?'输出已截断':'',...files.map(f=>'已导出 '+f.name)].filter(Boolean).join('\n')||'无输出'
  })
  if(mcp){
    service=await connect(mcp,signal)
    service.tools.forEach((t,i)=>add('mcp_'+i+'_'+t.name.replace(/[^\w-]/g,'_').slice(0,48),t.description||t.name,t.inputSchema,'MCP · '+t.name,async args=>{
      const r=await service.client.callTool({name:t.name,arguments:args},undefined,{timeout:12000,signal})
      return (r.content||[]).filter(c=>c.type==='text').map(c=>c.text).join('\n')||JSON.stringify(r.structuredContent||{})
    }))
  }
  return {defs,actions,close:()=>service?.client.close().catch(()=>{}),async call(block,notify){
    const {name,id,input}=block
    const tool=handlers.get(name)
    if(!tool||actions.length>=4)throw Error('工具不可用或已达到本轮调用上限')
    notify({stage:'正在使用 '+tool.title+'…'})
    let content,is_error=false
    try{content=(await tool.handler(input)).slice(0,6000)}
    catch{signal?.throwIfAborted();content='工具调用失败，请核对输入或改用文字分析。';is_error=true}
    actions.push({title:tool.title,input:name==='python'?input.code:JSON.stringify(input),content,files})
    files=[]
    return {type:'tool_result',tool_use_id:id,content,is_error}
  }}
}
