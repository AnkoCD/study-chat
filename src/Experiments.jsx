import React,{useState,useEffect,useRef} from 'react'
import {Play,Pause,ChevronLeft,ChevronRight} from 'lucide-react'
import {searchSteps,period} from './experiments.mjs'
import Range from './Range.jsx'

export function Binary({s,onChange}){
  const {array}=s
  const [target,T]=useState(s.target),[index,I]=useState(0)
  const steps=searchSteps(array,target)
  const {lo,hi,mid,value}=steps[index]
  const done=index===steps.length-1
  const hit=value===target
  const verdict=hit?'命中下标 '+mid:done?'区间变空，未找到':value<target?'只保留下标 '+(mid+1)+' 到 '+hi:'只保留下标 '+lo+' 到 '+(mid-1)
  function change(t,i){
    T(t);I(i)
    const {lo,hi,mid}=searchSteps(array,t)[i]
    onChange('二分查找 ['+array+']，目标 '+t+'，第 '+(i+1)+' 次比较，区间 ['+lo+','+hi+']，中点下标 '+mid+'，值 '+array[mid])
  }
  return <>
    <div className="searchTitle">当前下标范围 [{lo}, {hi}]　·　中点 {mid}</div>
    <div className="arrayStrip">{array.map((v,i)=>
      <div key={i} className={i===mid?hit?'green':'orange':i<lo||i>hi?'discarded':'blue'}>
        <b>{v}</b><small>{i}</small>
      </div>)}</div>
    <div className="legend"><span className="blue"><i/>搜索区间</span><span className="orange"><i/>中点</span><span className="green"><i/>命中</span></div>
    <div className={'readout '+(hit?'green':'blue')}><strong>{value} {hit?'=':value<target?'<':'>'} {target}</strong>{verdict}</div>
    <div className="steps">
      <button disabled={!index} onClick={()=>change(target,index-1)}><ChevronLeft/>上一步</button>
      <span>第 {index+1} / {steps.length} 次比较</span>
      <button disabled={done} onClick={()=>change(target,index+1)}>下一步<ChevronRight/></button>
    </div>
    <Range name="目标值" value={target} update={v=>change(v,0)} min={Math.min(s.target,array[0]-1)} max={Math.max(s.target,array.at(-1)+1)}/>
  </>
}

function Coil({x,end,color}){
  const points=Array.from({length:32},(_,i)=>
    (x+(i%2?32:-32))+','+(56+(end-72)*(i+0.5)/32))
  return <g stroke={color} fill="none" strokeWidth="4" strokeLinejoin="round">
    <polyline points={[x+',40',x+',56',...points,x+','+(end-16),x+','+end].join(' ')}/>
  </g>
}
export function Spring({s,onChange}){
  const [mass,M]=useState(s.mass),[k,K]=useState(s.k)
  const weight=mass*s.g,extension=weight/k
  const end=160+140*extension/(0.7+extension)
  function change(m,stiffness){
    M(m);K(stiffness)
    onChange('静力平衡，质量 '+m+' kg，劲度系数 '+stiffness+' N/m，g='+s.g+' m/s²，伸长量 '+(m*s.g/stiffness).toPrecision(5)+' m')
  }
  return <>
    <svg className="mechanism" viewBox="0 0 600 360" aria-label="自然状态和悬挂重物后的弹簧">
      <rect x="58" y="29" width="330" height="12" rx="5" fill="var(--muted)"/>
      <Coil x={125} end={160} color="var(--muted)"/>
      <Coil x={320} end={end} color="var(--blue)"/>
      <path d={'M70 160H440 M320 '+end+'H440'} stroke="var(--muted)" strokeDasharray="5 6" fill="none"/>
      {mass>0&&<rect x="284" y={end} width="72" height="40" rx="7" fill="var(--orange)"/>}
      <path d={'M410 160V'+end+' M402 160h16 M402 '+end+'h16'} stroke="var(--green)" strokeWidth="3"/>
      <g fontSize="22" fill="currentColor">
        <text x="125" y="199" textAnchor="middle">自然状态</text>
        <text x="428" y={60+end/2}>伸长量</text>
        <text x="428" y={92+end/2} fill="var(--green)">{+(extension*100).toFixed(3)} cm</text>
      </g>
    </svg>
    <div className="legend"><span>静力平衡 · 长度未按比例绘制</span><span>g = {s.g} m/s²</span></div>
    <div className="controls">
      <Range name="砝码质量" value={mass} min={0} max={5} step={0.01} unit=" kg" hue="orange" update={v=>change(v,k)}/>
      <Range name="劲度系数" value={k} min={10} max={500} step={1} unit=" N/m" update={v=>change(mass,v)}/>
    </div>
    <div className="readout green"><span>弹力 = 重力 = {+weight.toFixed(4)} N</span><span>伸长量 {+extension.toPrecision(5)} m</span></div>
  </>
}

export function Pendulum({s,onChange}){
  const [length,L]=useState(s.length),[angle,A]=useState(s.angle),[g,G]=useState(s.g)
  const [time,tick]=useState(0),[playing,play]=useState(false)
  const svg=useRef()
  const T=period(length,g)
  const theta=t=>angle*Math.cos(2*Math.PI*t/T)
  const rad=theta(time)*Math.PI/180
  const size=196*Math.sqrt(length/4)
  const x=107+size*Math.sin(rad),y=40+size*Math.cos(rad)
  const windowSec=4
  const waveY=t=>147-5*theta(t)
  useEffect(()=>{
    if(!playing)return
    const observer=new IntersectionObserver(([e])=>{if(!e.isIntersecting)play(false)})
    observer.observe(svg.current)
    let start=performance.now()-1000*time
    const timer=setInterval(()=>tick((performance.now()-start)/1000),1000/30)
    return ()=>{clearInterval(timer);observer.disconnect()}
  },[playing])
  function change(l,a,gravity){
    L(l);A(a);G(gravity);tick(0);play(false)
    onChange('小角度单摆，摆长 '+l+' m，初始摆角 '+a+'°，重力加速度 '+gravity+' m/s²，周期 '+period(l,gravity).toFixed(3)+' s')
  }
  const start=Math.floor(time/windowSec)*windowSec
  return <>
    <svg ref={svg} className="mechanism" viewBox="0 0 620 288" aria-label="单摆和摆角随时间的变化">
      <g stroke="var(--muted)"><path d="M64 40H150" strokeWidth="5"/><path d="M107 40V251M230 147H600" strokeDasharray="5 5"/></g>
      <path d={'M107 40L'+x+' '+y} stroke="var(--blue)" strokeWidth="4"/>
      <circle cx="107" cy="40" r="6" fill="var(--ink)"/><circle cx={x} cy={y} r="12" fill="var(--blue)"/>
      <g fontSize="20" fill="currentColor"><text x="107" y="276" textAnchor="middle">{theta(time).toFixed(1)}°</text>
        <text x="230" y="40">摆角 (°)</text><text x="594" y="40" textAnchor="end">时间 (s)</text>
        {Array.from({length:5},(_,i)=><g key={i}>
          <path d={'M'+(230+i*90)+' 56v180'} stroke="var(--line)"/>
          <text x={230+i*90} y="266" textAnchor="middle">{start+i}</text>
        </g>)}
      </g>
      <polyline points={Array.from({length:361},(_,i)=>(230+i)+','+waveY(start+i/90)).join(' ')} stroke="var(--blue)" strokeWidth="3" fill="none"/>
      <circle cx={230+90*(time-start)} cy={waveY(time)} r="7" fill="var(--orange)"/>
    </svg>
    <div className="steps"><button title={playing?'暂停摆动':'播放摆动'} onClick={()=>play(!playing)}>{playing?<Pause/>:<Play/>}{playing?'暂停':'播放'}</button><span>小角度近似 · 摆长示意</span></div>
    <div className="controls">
      <Range name="摆长" value={length} min={0.1} max={4} step={0.01} unit=" m" update={v=>change(v,angle,g)}/>
      <Range name="初始摆角" value={angle} min={1} max={15} step={0.1} unit="°" update={v=>change(length,v,g)}/>
      <Range name="重力加速度" value={g} min={1} max={25} step={0.01} unit=" m/s²" update={v=>change(length,angle,v)}/>
    </div>
    <div className="readout blue">周期 T ≈ {T.toFixed(3)} s　·　频率 {(1/T).toFixed(3)} Hz</div>
  </>
}
