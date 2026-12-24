import React,{useEffect,useState,useRef} from 'react'
import {Play,Pause,AlertCircle} from 'lucide-react'
import Range from './Range.jsx'

// Move only horizontal labels. Recompute against the original geometry on every frame.
function separateLabels(svg,w,h){
  const labels=svg.querySelectorAll('text')
  if(labels.length>90)return
  const placed=[]
  const root=svg.getCTM()
  if(!root)return
  for(const node of labels){
    const prev=node.dataset.offset
    if(prev){
      const t=node.getAttribute('transform')||''
      if(t===prev)node.removeAttribute('transform')
      delete node.dataset.offset
    }
    const m=node.getCTM()
    if(!m||node.hasAttribute('transform'))continue
    const local=root.inverse().multiply(m)
    if(Math.abs(local.b)+Math.abs(local.c)>1e-6||local.d<=0||local.a<=0)continue
    const b=node.getBBox(),x=b.x*local.a+local.e,y=b.y*local.d+local.f
    const width=b.width*local.a,height=b.height*local.d
    if(!height||height>h/4||width>w)continue
    const dy=[0,1,-1,2,-2].map(n=>n*(height+3)).find(d=>
      !placed.some(r=>x<r.x+r.width+2&&x+width+2>r.x&&y+d<r.y+r.height+1&&y+d+height+1>r.y))||0
    if(dy){
      node.dataset.offset='translate(0 '+dy/local.d+')'
      node.setAttribute('transform',node.dataset.offset)
    }
    placed.push({x,y:y+dy,width,height})
  }
}

// Preserve the authored coordinate system, adding space for labels near an edge.
// Ignore extreme coordinates and intentionally clipped backgrounds/plot paths.
function SceneSvg({viewBox,children}){
  const ref=useRef()
  React.useLayoutEffect(()=>{
    const svg=ref.current
    const [x,y,w,h]=viewBox.trim().split(/[,\s]+/).map(Number)
    separateLabels(svg,w,h)
    let left=x,top=y,right=x+w,bottom=y+h
    for(const node of svg.querySelectorAll('text,circle,ellipse')){
      const bounds=node.getBBox(),matrix=node.getCTM()
      if(!matrix)continue
      const local=svg.getCTM()?.inverse().multiply(matrix)
      if(!local)continue
      const {x:a,y:b,width,height}=bounds
      for(const u of [a,a+width])for(const v of [b,b+height]){
        const point=new DOMPoint(u,v).matrixTransform(local)
        if(Math.abs(point.x-x-w/2)<=w*.85&&Math.abs(point.y-y-h/2)<=h*.95){
          left=Math.min(left,point.x-6);right=Math.max(right,point.x+6)
          top=Math.min(top,point.y-6);bottom=Math.max(bottom,point.y+6)
        }
      }
    }
    svg.setAttribute('viewBox',[left,top,right-left,bottom-top].join(' '))
  },[viewBox,children])
  return <svg ref={ref} viewBox={viewBox}>{children}</svg>
}

function elements(tree,step){
  return tree.map((n,key)=>{
    if(n.tag==='svg')return <SceneSvg key={key} viewBox={n.props.viewBox}>{elements(n.children,step)}</SceneSvg>
    if(typeof n!=='string')return React.createElement(n.tag,{...n.props,key},elements(n.children,step))
    // A step counter belongs to the control. Avoid a second, inconsistent counter in the caption.
    return step==null?n:n.replace(/^第\s*\d+\s*次比较\s*[：:]/,'当前比较 · ')
  })
}
function describe(s,v) {
  return s.title+' · '+s.controls.map(c=>c.label+'='+ (c.options?c.options[v[c.key]]:v[c.key]+c.unit)).join('，')
}
export default function Interactive({s,onChange,onRepair}) {
  const [values,update]=useState(()=>Object.fromEntries(s.controls.map(c=>[c.key,c.value])))
  const [tree,display]=useState(null),[failed,fail]=useState(false)
  const [playing,play]=useState(''),[visible,show]=useState(false)
  const [dark,setDark]=useState(document.documentElement.dataset.theme==='dark')
  const holder=useRef(),request=useRef(),active=useRef(false)
  const repair=useRef()
  repair.current=onRepair
  const [fixing,fix]=useState(false)
  useEffect(()=>{
    const observer=new IntersectionObserver(([e])=>{
      show(e.isIntersecting)
      if(!e.isIntersecting) play('')
    },{rootMargin:'200px'})
    observer.observe(holder.current)
    const theme=new MutationObserver(()=>setDark(document.documentElement.dataset.theme==='dark'))
    theme.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']})
    return ()=>{observer.disconnect();theme.disconnect()}
  },[])
  useEffect(()=>{
    if(!visible||failed) return
    const worker=new Worker(new URL('./drawing.js',import.meta.url),{type:'module'})
    let busy=false,next=null,timer,stopped=false
    function stop(){
      stopped=true
      clearTimeout(timer)
      worker.terminate()
    }
    function error(remote=false){
      if(stopped)return
      stop();fail(true);play('')
      if(remote===true&&repair.current){
        fix(true)
        Promise.resolve(repair.current()).finally(()=>fix(false))
      }
    }
    function send(message){
      if(stopped) return
      if(busy) {next=message;return}
      busy=true
      timer=setTimeout(error,6000)
      worker.postMessage(message)
    }
    request.current=send
    worker.onerror=error
    worker.onmessage=({data})=>{
      clearTimeout(timer);busy=false
      if(data.failed) {error(true);return}
      const step=s.controls.find(c=>/^(步骤|第几步|step)$/i.test(c.label))
      display(elements(data.tree,step?true:null))
      if(next){const last=next;next=null;send(last)}
    }
    return ()=>{stop();request.current=null}
  },[visible,s,failed])
  useEffect(()=>{
    request.current?.({code:s.code,values:{...values,dark}})
  },[values,s,dark,visible])
  useEffect(()=>{
    if(active.current) onChange(describe(s,values))
  },[values,s,onChange])
  useEffect(()=>{
    if(!playing) return
    const {min,max,step}=s.controls.find(c=>c.key===playing)
    const steps=Math.max(1,Math.ceil((max-min)/step/150))
    const timer=setInterval(()=>update(v=>{
      const n=+(v[playing]+step*steps).toPrecision(10)
      return {...v,[playing]:n>max?min:n}
    }),Math.max(50,Math.min(850,7000*step/(max-min))))
    return ()=>clearInterval(timer)
  },[playing,s])
  function change(c,n) {
    play('');active.current=true;update(v=>({...v,[c.key]:n}))
  }
  return <div className="dynamic" ref={holder}>
    {failed?<div className="drawError"><AlertCircle size={16}/>{fixing?'正在修复图形…':'图形运行失败，已停止。可以重置或追问换一种演示。'}</div>:
      <>
        <div className="scene" aria-label={s.title}>{tree||<span>正在绘制互动图…</span>}</div>
        <div className="controls">{s.controls.map(c=>c.options?<div key={c.key} className="parameter">
          <span>{c.label}</span>
          <div className="choices">{c.options.map((o,i)=><button key={i} aria-pressed={values[c.key]===i} onClick={()=>change(c,i)}>{o}</button>)}</div>
        </div>:
            <Range key={c.key} name={c.label} value={values[c.key]} min={c.min} max={c.max} step={c.step} unit={c.unit} update={v=>change(c,v)}>
              <button title={(playing===c.key?'暂停':'播放')+c.label} onClick={()=>{active.current=true;play(playing===c.key?'':c.key)}}>{playing===c.key?<Pause/>:<Play/>}</button>
            </Range>)}</div>
      </>}
  </div>
}
