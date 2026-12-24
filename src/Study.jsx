import React,{useState,useEffect,useId} from 'react'
import {ChevronDown,RotateCcw,Check} from 'lucide-react'
import {parsePractice} from './practice.mjs'
import {api} from './Workspace.jsx'
import './study.css'

function Quiz({items,storage,Text}){
  const prefix=useId()
  const [state,save]=useState(()=>{
    try{
      const old=JSON.parse(localStorage.getItem(storage))
      if(old?.picks?.length===items.length)return old
    }catch{}
    return {picks:items.map(()=>null),graded:false}
  })
  const {picks,graded}=state
  const [sync,mark]=useState('')
  async function collect(result){
    try{
      await api('mistakes',{op:'submit',storage,picks:result.picks,attempt:result.attempt||'legacy'})
      try{
        const record=JSON.parse(localStorage.getItem(storage))
        if(record?.graded&&record.attempt===result.attempt)localStorage.setItem(storage,JSON.stringify({...record,collected:true}))
      }catch{}
      mark('错题已收录')
    }catch{mark('收录失败，点击重试')}
  }
  useEffect(()=>{
    if(graded&&score<items.length){
      if(state.collected)mark('错题已收录')
      else collect(state)
    }
  },[storage,graded])
  const ready=picks.every(v=>typeof v==='boolean')
  const score=items.filter((item,i)=>picks[i]===item.answer).length
  function update(data){
    save(data)
    try{localStorage.setItem(storage,JSON.stringify(data))}catch{}
  }
  return <div className="quiz">
    {items.map(({question,answer,why},i)=><div className="quizItem" key={i} role="group" aria-label={'第 '+(i+1)+' 题'}>
      <Text text={(i+1)+'\\. '+question}/>
      <div className="quizChoices">{[true,false].map(v=><label key={String(v)}>
        <input type="radio" name={prefix+i} checked={picks[i]===v} disabled={graded}
          onChange={()=>update({graded:false,picks:picks.map((old,j)=>i===j?v:old)})}/>{v?'正确':'错误'}
      </label>)}</div>
      {graded&&<div className={'quizNote '+(answer===picks[i]?'pass':'miss')}>
        <b>{answer===picks[i]?'回答正确':'回答有误，答案为“'+(answer?'正确':'错误')+'”'}</b>
        <Text text={why}/>
      </div>}
    </div>)}
    {graded?<div className="quizScore" role="status"><span>答对 {score} / {items.length}<small>按参考答案批改，请核对解析</small>
      {score<items.length&&sync&&(sync.includes('失败')?<button onClick={()=>collect(state)}>{sync}</button>:<small>{sync}</small>)}</span>
      <button onClick={()=>update({picks:items.map(()=>null),graded:false})}><RotateCcw/>重新作答</button></div>:
      <button className="grade" disabled={!ready} onClick={()=>{mark('');update({picks,graded:true,attempt:crypto.randomUUID(),collected:score===items.length})}}>提交并批改</button>}
  </div>
}
export function Practice({message,storage,Text}){
  const parsed=parsePractice(message.text)
  const {parts,solutions}=message.practice==='cards'?{parts:parsed.parts.filter(p=>p.type==='quiz'),solutions:[]}:parsed
  return <>
    {parts.map((p,i)=>p.type==='text'?<Text key={i} text={p.body}/>:<Quiz key={i} items={p.items} Text={Text} storage={'study.attempt.'+storage+'.'+i}/>)}
    {!!solutions.length&&<>
      <h3>综合练习参考答案</h3>
      <div className="solutions">{solutions.map((s,i)=><details key={i}>
        <summary>{s.title}<ChevronDown/></summary><div><Text text={s.body}/></div>
      </details>)}</div>
    </>}
  </>
}

export function Journal(){
  const [data,show]=useState(),[busy,wait]=useState(false),[error,warn]=useState(''),[notice,note]=useState('')
  useEffect(()=>{
    let alive=true,timer
    const load=async()=>{
      try{
        const d=await api('journal')
        if(alive){show(d);if(d.running)timer=setTimeout(load,2000)}
      }catch(e){warn(e.message)}
    }
    load()
    return ()=>{alive=false;clearTimeout(timer)}
  },[])
  async function edit(payload){
    wait(true);warn('');note('')
    try{
      const d=await api('journal',payload)
      show(d)
      if(payload.op==='run'&&!d.error)note(d.records[0]?.id===data.records[0]?.id?'没有需要总结的新对话。':'已保存新增摘要。')
    }catch(e){warn(e.message)}finally{wait(false)}
  }
  return <div className="journal">
    <div className="journalHead"><strong>每日学习摘要</strong>
      {data&&<label><input type="checkbox" checked={data.enabled} disabled={busy} onChange={e=>edit({op:'enable',value:e.target.checked})}/>自动总结与回忆</label>}</div>
    <p>每天 00:00（{data?.zone||'本机时区'}）将新增问答的文字节选发给 DeepSeek 总结，可能产生费用。服务未运行时，下次启动补跑。只在相关提问中引用近期摘要。</p>
    {(error||data?.error)&&<p className="repairNote">{error||data.error}</p>}
    {data&&<>
      <button className="plain" disabled={busy||data.running||!data.enabled} onClick={()=>edit({op:'run'})}>{busy||data.running?'处理中…':'立即总结新增对话'}</button>
      <small role="status">{notice}</small>
      <div className="journalRows">
        {!data.records.length&&<small>暂无摘要，手动偏好仍会生效。</small>}
        {data.records.map(r=><div className="journalRow" key={r.id}>
          <b>{r.title}</b>
          <small>{new Date(r.stamp).toLocaleString('zh-CN')} · 第 {r.start/2+1} 至 {r.end/2} 轮</small>
          <div>{r.summary}</div>
          <button className="plain" disabled={busy} onClick={()=>edit({op:'use',id:r.id,value:!r.active})}>{!!r.active&&<Check/>}{r.active?'已用于回忆':'已停用'}</button>
        </div>)}
      </div>
    </>}
  </div>
}
