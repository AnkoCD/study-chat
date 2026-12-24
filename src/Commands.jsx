import React,{useLayoutEffect,useRef} from 'react'
import {Box,ChartNoAxesColumn,MessageSquarePlus,CalendarCheck,BookX,ListChecks,Shrink,Library,Blocks,Braces,BookOpen,Globe,Search,Brain,Download,SquarePen,Settings2} from 'lucide-react'

export function commands({page,startBranch,compactNow,load,search,edit,remember,info,web,network,download,popup,chat,due,pending}){
  const open=name=>()=>page(name)
  const all=[
    ['mcp','MCP','查看服务器和可用工具',Box,open('MCP')],
    ['usage','费用统计','查看用量、缓存命中与节省金额',ChartNoAxesColumn,open('费用统计')],
    ['btw','侧聊','在侧边聊天中提问',MessageSquarePlus,()=>startBranch()],
    ['review','今日复习',due?due+' 道题待复习':'查看间隔复习计划',CalendarCheck,open('今日复习')],
    ['mistakes','错题本','重做错题或查看解析',BookX,open('错题本')],
    ['flashcard','闪卡','准备一组基础判断题',ListChecks,()=>edit('请生成 5 张基础判断题闪卡，主题是')],
    ['compact','压缩','精简早期对话，保留原文',Shrink,compactNow,!chat.id||chat.messages.length<6?'至少需要 3 轮已保存的问答':''],
    ['think','思考强度','切换自动或手动档位',Brain,()=>popup('level')],
    ['library','资料空间','导入或检索知识库',Library,open('资料空间')],
    ['skills','Skills','管理教学技能',Blocks,open('Skills')],
    ['python','Python','打开沙箱与 SymPy 验算',Braces,open('Python')],
    ['memory','学习记忆','管理学习偏好和每日摘要',BookOpen,()=>{remember(info.memory);page('学习记忆')}],
    ['web','联网搜索',web?'关闭联网':'开启联网',Globe,()=>network(!web)],
    ['search','搜索聊天','按标题查找对话',Search,()=>{search('');page('搜索聊天')}],
    ['export','导出聊天','保存为 Markdown 文件',Download,download,!chat.messages.length?'请先打开对话':''],
    ['new','新聊天','开启新的学习对话',SquarePen,()=>load('')],
    ['settings','设置','管理验算、修复和缓存',Settings2,open('接入 DeepSeek')]
  ]
  return all.filter(([id])=>!pending||['btw','usage','review','mistakes'].includes(id))
}
export function matchCommands(items,text){
  if(!/^\/[\w\u4e00-\u9fff-]*$/.test(text))return []
  const q=text.slice(1).toLowerCase()
  const exact=items.find(([id,name])=>id===q||name.toLowerCase()===q)
  return exact?[exact]:items.filter(([id,name,desc])=>(id+' '+name+' '+desc).toLowerCase().includes(q))
}
export function CommandList({items,index,run}){
  const ref=useRef(null)
  useLayoutEffect(()=>{
    const list=ref.current
    function position(){
      const {top,bottom}=list.parentElement.getBoundingClientRect()
      const above=top-14,below=(window.visualViewport?.height||innerHeight)-bottom-14
      const down=above<300&&below>above
      list.classList.toggle('below',down)
      list.style.maxHeight=Math.min(368,Math.max(80,down?below:above))+'px'
    }
    position()
    window.addEventListener('resize',position)
    window.visualViewport?.addEventListener('resize',position)
    return ()=>{window.removeEventListener('resize',position);window.visualViewport?.removeEventListener('resize',position)}
  },[])
  useLayoutEffect(()=>{ref.current.children[index]?.scrollIntoView({block:'nearest'})},[items.length,index])
  return <div id="slash-list" role="listbox" aria-label="快捷命令" ref={ref} className="slashMenu" onMouseDown={e=>e.preventDefault()}>
    {items.map(([id,name,desc,Icon,,reason],i)=>
      <button key={id} id={'cmd-'+id} role="option" aria-selected={i===index} aria-disabled={!!reason}
        tabIndex={-1} type="button" onClick={()=>run(i)}>
        <Icon/><span>{name}</span><small>{reason||desc}</small><code>/{id}</code>
      </button>)}
  </div>
}
