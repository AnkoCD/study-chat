import React,{useState,useEffect} from 'react'
import {Pause,Play} from 'lucide-react'
import {sliderPosition,snell} from './physics.mjs'
const fmt=x=>+x.toFixed(2)
import Range from './Range.jsx'

export function Crank({s,onChange}) {
  const [angle,A]=useState(s.angle),[radius,R]=useState(s.radius),[length,L]=useState(s.length)
  const [playing,play]=useState(false)
  const plot=React.useRef()
  const {x,y,pos}=sliderPosition({angle,radius,length})
  const scale=Math.min(90/radius,440/(length+radius))
  const ox=143,oy=128,ax=ox+x*scale,ay=oy-y*scale,bx=ox+pos*scale
  const left=ox+(length-radius)*scale,right=ox+(length+radius)*scale
  function set(a,r,l){
    A(a);R(r);L(l)
    const b=sliderPosition({angle:a,radius:r,length:l})
    onChange('对心曲柄滑块，角度 '+a+'°，半径 '+r+' mm，连杆 '+l+' mm，滑块距轴心 '+fmt(b.pos)+' mm')
  }
  useEffect(()=>{
    if(!playing)return
    let a=angle
    const observer=new IntersectionObserver(([e])=>{if(!e.isIntersecting)play(false)})
    observer.observe(plot.current)
    const timer=setInterval(()=>{a=(a+2)%360;set(a,radius,length)},1000/30)
    return ()=>{observer.disconnect();clearInterval(timer)}
  },[playing,radius,length])
  return <>
    <svg ref={plot} viewBox="0 0 640 292" className="mechanism" aria-label="对心曲柄滑块运动示意图">
      <path d="M22 128H614" stroke="var(--muted)" strokeDasharray="6 5" opacity=".55"/>
      <circle cx={ox} cy={oy} r={radius*scale} stroke="var(--blue)" strokeDasharray="5 5" fill="none" opacity=".65"/>
      <rect x={left-29} y={oy-24} width={right-left+58} height="48" rx="7" fill="var(--hover)"/>
      {[oy-23,oy+23].map(y=><line key={y} x1={left-31} y1={y} x2={right+31} y2={y} stroke="var(--muted)" strokeWidth="3" strokeLinecap="round"/>)}
      <rect x={bx-22} y={oy-18} width="44" height="36" rx="6" fill="var(--green)"/>
      <line x1={ox} y1={oy} x2={ax} y2={ay} stroke="var(--blue)" strokeWidth="14" strokeLinecap="round"/>
      <line x1={ax} y1={ay} x2={bx} y2={oy} stroke="var(--orange)" strokeWidth="10" strokeLinecap="round"/>
      {[[ox,oy,'blue'],[ax,ay,'orange'],[bx,oy,'green']].map(([x,y,c])=><circle key={c} cx={x} cy={y} r="9" fill="var(--bg)" stroke={'var(--'+c+')'} strokeWidth="4"/>)}
      <path d={'M'+left+' 157V254M'+right+' 157V254'} stroke="var(--muted)" strokeDasharray="5 5" opacity=".6"/>
      <path d={'M'+left+' 249H'+right+'m0 -6v12M'+left+' 243v12'} stroke="var(--green)" strokeWidth="2"/>
      <circle cx={bx} cy="249" r="5" fill="var(--green)"/>
      <text x={(left+right)/2} y="278" textAnchor="middle" fontSize="18" fill="var(--green)">行程 {fmt(2*radius)} mm</text>
      <text x="26" y="278" fontSize="19" fill="currentColor">θ = {fmt(angle)}°</text>
    </svg>
    <div className="legend"><span className="blue"><i/>曲柄</span><span className="orange"><i/>连杆</span><span className="green"><i/>滑块</span>
      {[180,0].map(v=><button key={v} onClick={()=>{play(false);set(v,radius,length)}}>{v?'左止点':'右止点'}</button>)}
    </div>
    <div className="controls">
      <Range name="曲柄转角" min={0} max={360} value={angle} unit="°" update={v=>{play(false);set(v,radius,length)}}>
        <button title={playing?'暂停转动':'播放转动'} onClick={()=>play(!playing)}>{playing?<Pause/>:<Play/>}</button>
      </Range>
      <Range hue="blue" name="曲柄半径" min={1} max={Math.min(200,(Math.ceil(length*10)-1)/10)} step={0.1} value={radius} unit=" mm" update={v=>set(angle,v,length)}/>
      <Range hue="orange" name="连杆长度" min={(Math.floor(radius*10)+1)/10} max={Math.min(1000,Math.max(240,s.length))} step={0.1} value={length} unit=" mm" update={v=>set(angle,radius,v)}/>
    </div>
    <div className="readout green">滑块距轴心 {fmt(pos)} mm　·　{angle%180===0?'到达止点，瞬时速度为零':angle<180?'增大角度，滑块向左':'增大角度，滑块向右'}</div>
  </>
}

function Ray({angle,color,reverse=false}) {
  const sign=reverse?-1:1
  return <g transform={'translate(320 151) rotate('+angle+')'} fill={'var(--'+color+')'}>
    <path d="M0 0V-128" stroke={'var(--'+color+')'} strokeWidth="3.5" strokeLinecap="round"/>
    <path d="M0 -10L-6 5H6Z" transform={'translate(0 '+(reverse?-95:-68)+') scale('+sign+')'}/>
  </g>
}
export function Refraction({s,onChange}) {
  const [angle,A]=useState(s.angle),[n1,N1]=useState(s.n1),[n2,N2]=useState(s.n2)
  const {critical,refracted}=snell({angle,n1,n2})
  function set(a,i,j) {
    A(a);N1(i);N2(j)
    onChange('折射实验，入射角 '+a+'°，入射介质 n1='+i+'，透射介质 n2='+j)
  }
  return <>
    <svg className="mechanism" viewBox="0 0 640 302" aria-label="折射与全反射光路">
      <rect width="640" height="302" fill="var(--side)"/>
      <rect y="151" width="640" height="151" fill="var(--blue)" opacity=".10"/>
      <path d="M0 151H640" stroke="var(--blue)" strokeWidth="2" opacity=".6"/>
      <path d="M320 8V294" stroke="var(--muted)" strokeDasharray="6 4"/>
      <g fill="currentColor" fontSize="21">
        <text x="20" y="32">n₂ = {n2}</text><text x="20" y="278">n₁ = {n1}</text>
        <text x="620" y="32" textAnchor="end">{refracted===null?'无传播折射光':'折射角 '+fmt(refracted)+'°'}</text>
        <text x="620" y="278" textAnchor="end">入射角 {fmt(angle)}°</text>
      </g>
      <Ray angle={180+angle} color="orange" reverse/>
      <Ray angle={180-angle} color="green"/>
      {refracted!==null&&<Ray angle={refracted} color="blue"/>}
      {[[-angle,'orange',-1],[refracted,'blue',1]].map(([deg,color,side])=>{
        if(!deg)return null
        const t=deg*Math.PI/180
        return <path key={color} transform="translate(320 151)" d={'M0 '+(-side*46)+' A46 46 0 0 1 '+(46*Math.sin(t))+' '+(-side*46*Math.cos(t))} stroke={'var(--'+color+')'} strokeWidth="2.5" fill="none"/>
      })}
      <circle cx="320" cy="151" r="4" fill="var(--ink)"/>
    </svg>
    <div className="legend"><span className="orange"><i/>入射光</span><span className="green"><i/>反射光</span><span className="blue"><i/>折射光</span>
      {critical!==null&&critical<=89&&<button onClick={()=>set(critical,n1,n2)}>跳到临界角</button>}
    </div>
    <div className="controls">
      <Range hue="orange" name="入射角" min={0} max={89} step={0.1} value={angle} unit="°" update={v=>set(v,n1,n2)}/>
      <Range name="折射率 n₁" min={1} max={3} step={0.01} value={n1} update={v=>set(angle,v,n2)}/>
      <Range name="折射率 n₂" min={1} max={3} step={0.01} value={n2} update={v=>set(angle,n1,v)}/>
    </div>
    <div className="readout blue">{critical===null?'当前方向不会发生全反射':('临界角 '+fmt(critical)+'°')}　·　{refracted===null?'已发生全反射':'折射角 '+fmt(refracted)+'°'}</div>
  </>
}
