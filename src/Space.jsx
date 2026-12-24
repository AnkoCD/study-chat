import React,{useId,useRef,useState} from 'react'
import {Minus,Plus,Rotate3D} from 'lucide-react'
import {cross,plus,mul,unit,norm,project} from './space.mjs'
import Range from './Range.jsx'

const initial=[-.63,.47]
const xyz=v=>'('+v.map(n=>+n.toPrecision(5)).join(', ')+')'
export default function Space({s:{u,v},onChange}){
  const [a,A]=useState(1),[b,B]=useState(1),[normal,mode]=useState(false)
  const id=useId()
  const n=cross(u,v),independent=norm(n)>norm(u)*norm(v)*1e-12
  const radius=Math.max(norm(u),norm(v))||1
  const result=normal?n:plus(mul(u,a),mul(v,b))
  const extent=normal?radius:Math.max(radius,norm(result),Math.abs(a)*norm(u),Math.abs(b)*norm(v))
  const base=unit(u),second=unit(cross(n,base))
  const plane=(i,j)=>plus(mul(base,i*extent*.28),mul(second,j*extent*.28))
  const grid=[-4,-3,-2,-1,0,1,2,3,4]
  function update(x,y,c){
    A(x);B(y);mode(c)
    onChange('空间向量 u='+xyz(u)+'，v='+xyz(v)+(c?'，叉积 '+xyz(n):'，a='+x+'，b='+y+'，合向量 '+xyz(plus(mul(u,x),mul(v,y)))))
  }
  const arrows=[[u,'blue'],[v,'orange'],[normal?mul(unit(n),radius):result,'green']]
  return <>
    <div className="switch">{['线性组合','叉积'].map((name,i)=><button key={name} aria-pressed={normal===!!i} onClick={()=>update(a,b,!!i)}>{name}</button>)}</div>
    <Viewport extent={extent} label="三维向量">{({pos,poly,axes})=><>
        {independent&&<g fill="var(--blue)" stroke="var(--blue)">
          <polygon points={poly([plane(-4,-4),plane(4,-4),plane(4,4),plane(-4,4)])} fillOpacity=".07" strokeOpacity=".28"/>
          {grid.map(t=><g key={t} opacity=".16"><polyline points={poly([plane(t,-4),plane(t,4)])}/><polyline points={poly([plane(-4,t),plane(4,t)])}/></g>)}
        </g>}
        {axes}
        {!normal&&<polyline points={poly([mul(u,a),result,mul(v,b)])} fill="none" stroke="var(--green)" strokeDasharray="5 4"/>}
        {arrows.map(([vector,color])=>{
          const [x,y]=pos(vector)
          const paint='var(--'+color+')'
          if(Math.hypot(x-280,y-177)<2)return null
          return <g key={color}>
            <marker id={id+color} markerWidth="4" markerHeight="4" refX="3.8" refY="2" orient="auto"><path d="M0 0 L4 2 L0 4 L1 2 Z" fill={paint}/></marker>
            <line x1="280" y1="177" x2={x} y2={y} stroke={paint} strokeWidth="4" markerEnd={'url(#'+id+color+')'}/>
          </g>
        })}
        <circle cx="280" cy="177" r="4" fill="var(--ink)"/>
    </>}</Viewport>
    <div className="legend"><span className="blue"><i/>u = {xyz(u)}</span><span className="orange"><i/>v = {xyz(v)}</span></div>
    {!normal&&<div className="controls">
      <Range name="a" value={a} update={x=>update(x,b,false)} min={-2} max={2} step={.05}/>
      <Range name="b" value={b} update={y=>update(a,y,false)} min={-2} max={2} step={.05} hue="orange"/>
    </div>}
    <div className="readout green"><span className="label">{normal?'u × v':'au + bv'} = {xyz(result)}</span>
      {!independent?'无法张成平面':normal?'箭头仅示方向':'合向量在平面内'}</div>
  </>
}

function Viewport({extent,label,children}){
  const [angles,rotate]=useState(initial),[zoom,scale]=useState(1)
  const pointer=useRef()
  const pos=p=>project(p,...angles,zoom*133/extent)
  const poly=points=>points.map(p=>pos(p).join(',')).join(' ')
  function move(e){
    if(!pointer.current||!e.currentTarget.hasPointerCapture(e.pointerId))return
    const [x,y,yaw,pitch]=pointer.current
    rotate([yaw+(e.clientX-x)*.012,Math.max(-1.55,Math.min(1.55,pitch+(e.clientY-y)*.012))])
  }
  const axes=<>{[0,1,2].map(i=>{
          const axis=[0,0,0];axis[i]=extent*1.13
          const [x,y]=pos(axis)
          return <g key={i}><polyline points={poly([mul(axis,-1),axis])} stroke="var(--muted)" strokeDasharray="5 5" opacity=".65"/>
            <text x={x+7} y={y+3} fill="var(--muted)" fontSize="20">{'xyz'[i]}</text></g>
        })}</>
  return (
    <div className="spatial">
      <svg className="spacePlot" viewBox="0 0 560 354" aria-label={label+'，拖动旋转或用方向键调整'} tabIndex={0}
        onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);pointer.current=[e.clientX,e.clientY,...angles]}}
        onPointerMove={move} onPointerUp={()=>pointer.current=null}
        onKeyDown={e=>{
          if(!e.key.startsWith('Arrow'))return
          e.preventDefault()
          rotate(([y,p])=>[y+(e.key==='ArrowRight'?.1:e.key==='ArrowLeft'?-.1:0),Math.max(-1.55,Math.min(1.55,p+(e.key==='ArrowUp'?-.1:e.key==='ArrowDown'?.1:0)))])
        }}>
        {children({pos,poly,angles,axes})}
      </svg>
      <div className="spaceTools"><button title="缩小视图" onClick={()=>scale(Math.max(.45,zoom/1.2))}><Minus/></button><button title="恢复视角" onClick={()=>{rotate(initial);scale(1)}}><Rotate3D/></button><button title="放大视图" onClick={()=>scale(Math.min(3,zoom*1.2))}><Plus/></button></div>
      <small>拖动旋转</small>
    </div>
  )
}

export function Surface({s,onChange}){
  const {range:r,fn,expr}=s
  const [x,X]=useState(0),[y,Y]=useState(0)
  const z=fn(x,y)
  const valid=t=>Number.isFinite(t)&&Math.abs(t)<1e9
  const {faces,peak}=React.useMemo(()=>{
    const faces=[]
    let peak=0
    const n=24
    const points=Array.from({length:n+1},(_,i)=>Array.from({length:n+1},(_,j)=>{
      const a=(i/n*2-1)*r,b=(j/n*2-1)*r,c=fn(a,b)
      if(valid(c))peak=Math.max(peak,Math.abs(c))
      return [a,b,c]
    }))
    for(let i=0;i<n;i++)for(let j=0;j<n;j++){
      const pts=[points[i][j],points[i+1][j],points[i+1][j+1],points[i][j+1]]
      if(pts.every(p=>valid(p[2])))faces.push(pts)
    }
    return {faces,peak:peak||1}
  },[r,fn])
  const point=(a,b,c=fn(a,b))=>[a/r,b/r,.8*c/peak]
  function change(a,b){
    X(a);Y(b)
    onChange('曲面 z='+expr+'，x='+a+'，y='+b+'，z='+(valid(fn(a,b))?fn(a,b).toPrecision(6):'未定义'))
  }
  return <>
    <Viewport extent={1.25} label="三维曲面">{({pos,poly,angles:[yaw,pitch],axes})=>{
      function section(fixedX){
        let d='',last=false
        for(let i=0;i<=96;i++){
          const t=(i/48-1)*r,p=point(fixedX?x:t,fixedX?t:y)
          if(!Number.isFinite(p[2])||Math.abs(p[2])>1){last=false;continue}
          d+=(last?'L':'M')+pos(p).join(' ')
          last=true
        }
        return d
      }
      const mesh=faces.map((face,i)=>{
        const pts=face.map(p=>point(...p))
        const [a,b,c]=mul(pts.reduce(plus),.25)
        const depth=(a*Math.sin(yaw)+b*Math.cos(yaw))*Math.cos(pitch)-c*Math.sin(pitch)
        return {pts,i,c,depth}
      }).sort((a,b)=>b.depth-a.depth)
      return <>
        {axes}
        <g stroke="var(--bg)" strokeWidth=".7" strokeOpacity=".6">
          {mesh.map(({pts,i,c})=><polygon key={i} points={poly(pts)} fill={'hsl('+(200-43*c)+' 72% '+(52+12*c)+'%)'} fillOpacity=".89"/>)}
        </g>
        <path d={section(false)} stroke="var(--orange)" strokeWidth="3.5" fill="none"/>
        <path d={section(true)} stroke="var(--ink)" strokeWidth="2.5" fill="none"/>
        {valid(z)&&Math.abs(z)<=peak*1.25&&<circle cx={pos(point(x,y))[0]} cy={pos(point(x,y))[1]} r="6" stroke="var(--bg)" strokeWidth="2" fill="var(--ink)"/>}
      </>
    }}</Viewport>
    <div className="legend"><span>z = {expr}</span><span>高度独立缩放 · 截线置顶</span></div>
    <div className="controls">
      <Range name="x" value={x} update={t=>change(t,y)} min={-r} max={r} step={.01} hue="orange"/>
      <Range name="y" value={y} update={t=>change(x,t)} min={-r} max={r} step={.01}/>
    </div>
    <div className="readout blue">{faces.length&&valid(z)?'f('+x+', '+y+') = '+(+z.toPrecision(6)):'未定义或超出采样范围'}</div>
  </>
}
