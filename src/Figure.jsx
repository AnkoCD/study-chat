import React,{useId,useMemo,useState,useRef} from 'react'
import {Maximize2,Minimize2,RotateCcw,ChartSpline,Grid2x2,MoveUpRight,Shapes,Settings2,Lightbulb} from 'lucide-react'
import {Crank,Refraction} from './Physics.jsx'
import katex from 'katex'
import {relation} from './math.mjs'
import {parseSpec} from './visuals.mjs'
import Interactive from './Interactive.jsx'
import Range from './Range.jsx'
import {Binary,Pendulum,Spring} from './Experiments.jsx'
import './figures.css'
import Space,{Surface} from './Space.jsx'
import {Box,PanelRightOpen,PanelRightClose} from 'lucide-react'

const digits=n=>Number.isFinite(n)?String(+n.toFixed(3)).replace('-','−'):'未定义'
const sub=n=>String(n).replace(/\d/g,x=>'₀₁₂₃₄₅₆₇₈₉'[+x])
function Formula({value}) {
  return <span dangerouslySetInnerHTML={{__html:katex.renderToString(value,{throwOnError:false,trust:false})}}/>
}
function Matrix({s,onChange}) {
  const {matrix,pivots,free}=s
  const [col,pick]=useState(free[0]??0)
  const [original,toggle]=useState(false)
  const rows=original?s.rows.map(r=>r.map(String)):matrix
  const indices=rows[0].map((_,i)=>i)
  const reduced=JSON.stringify(s.rows.map(r=>r.map(String)))===JSON.stringify(matrix)
  const color=j=>pivots.includes(j)?'green':free.indexOf(j)%2?'orange':'blue'
  const choose=j=>{
    pick(j)
    onChange('矩阵 '+JSON.stringify(s.rows)+'，选中第 '+(j+1)+' 列，'+(pivots.includes(j)?'主元列':relation(s,j)))
  }
  return <>
    {!reduced&&<div className="switch">{['原矩阵','行最简形'].map((label,i)=><button key={label} aria-pressed={Number(!original)===i} onClick={()=>toggle(!i)}>{label}</button>)}</div>}
    <div className="matrixScroll">
      <div className="matrix" style={{'--n':indices.length,'--r':rows.length}}>
        {indices.map(j=><button key={j} className={'col '+color(j)+(pivots.includes(j-1)&&pivots.includes(j)?' linkedL':'')+(pivots.includes(j+1)&&pivots.includes(j)?' linkedR':'')}
          aria-pressed={col===j} aria-label={'第 '+(j+1)+' 列'} onClick={()=>choose(j)}>
          <b>a{sub(j+1)}</b>
          <span className="cells">{rows.map((r,i)=><span key={i}>{r[j].includes('/')?<Formula value={'\\frac{'+r[j].replace('/','}{')+'}'}/>:r[j].replace('-','−')}</span>)}</span>
        </button>)}
      </div>
    </div>
    <div className="legend"><span>秩 {pivots.length}</span>{!!pivots.length&&<span className="green"><i/>主元列</span>}{free.map(j=><button key={j} className={color(j)} onClick={()=>choose(j)}><i/>第 {j+1} 列</button>)}</div>
    <div className={'readout '+color(col)} aria-live="polite">
      <span className="label">第 {col+1} 列</span>
      {pivots.includes(col)?<span>主元列 · {original?'属于原矩阵的列基':'主元位于第 '+(pivots.indexOf(col)+1)+' 行'}</span>:<Formula value={relation(s,col)}/>}
    </div>
  </>
}

function ticks(extent,unit,space){
  const wanted=space/unit
  const power=10**Math.floor(Math.log10(wanted))
  const step=[1,2,5,10].find(n=>n*power>=wanted)*power
  const count=Math.floor(extent/(unit*step))
  return Array.from({length:2*count+1},(_,i)=>+(step*(i-count)).toPrecision(8))
}
function Axis({max,domain,drag,children}) {
  const svg=useRef()
  const [width,resize]=useState(600)
  React.useLayoutEffect(()=>{
    const observer=new ResizeObserver(([entry])=>resize(Math.min(640,Math.max(380,Math.round(entry.contentRect.width)))))
    observer.observe(svg.current)
    return ()=>observer.disconnect()
  },[])
  const cx=width/2,cy=162,uy=125/max,ux=domain?(cx-30)/domain:uy
  function move(e){
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(e.currentTarget.getScreenCTM().inverse())
    drag(+((p.x-cx)/ux).toFixed(2))
  }
  return <svg ref={svg} viewBox={'0 0 '+width+' 324'} className={'plot'+(drag?' drag':'')} aria-label="平面直角坐标系"
    onPointerDown={drag?e=>{e.currentTarget.setPointerCapture(e.pointerId);move(e)}:undefined}
    onPointerMove={drag?e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))move(e)}:undefined}>
    {ticks(cx,ux,40).map(v=><g key={v} className={v===0?'axis':'grid'}>
      <path d={'M'+(cx+v*ux)+' 0v324'}/>
      {v!==0&&Math.abs(v*ux)<cx-15&&<text x={cx+v*ux} y={cy+20} textAnchor="middle">{v}</text>}
    </g>)}
    {ticks(cy,uy,30).map(v=><g key={v} className={v===0?'axis':'grid'}>
      <path d={'M0 '+(cy-v*uy)+'h'+width}/>
      {v!==0&&Math.abs(v*uy)<cy-12&&<text x={cx-9} y={cy+5-v*uy} textAnchor="end">{v}</text>}
    </g>)}
    <text x={width-17} y={cy-10}>x</text><text x={cx+9} y={17}>y</text>
    <g transform={'translate('+cx+' '+cy+') scale('+ux+' '+(-uy)+')'}>
      {typeof children==='function'?children(ux,uy):children}
    </g>
  </svg>
}
function Curve({s,onChange}){
  const {fn,expr,range:r}=s
  const [x,setX]=useState(s.x),[a,setA]=useState(s.a)
  const [dx,setDx]=useState(0.5)
  const [secant,setSecant]=useState(s.secant)
  const y=fn(x,a),h=0.00001
  const l=(y-fn(x-h,a))/h,k=(fn(x+h,a)-y)/h
  const slope=Math.abs(l-k)<0.002?(l+k)/2:NaN
  const q=fn(x+dx,a),m=dx===0?NaN:(q-y)/dx
  const valid=v=>Number.isFinite(v)&&Math.abs(v)<1e12
  const showSecond=secant&&dx!==0&&valid(y)&&valid(q)
  const domain=r+(secant?Math.abs(dx):0)
  const extent=Math.max(r,valid(y)?Math.abs(y):0,showSecond?Math.abs(q):0)
  function change(px,pa,step=dx,show=secant) {
    setX(px);setA(pa);setDx(step);setSecant(show)
    onChange('y='+expr+(/\ba\b/.test(expr)?'，a='+pa:'')+'，切点 x='+px+'，y≈'+digits(fn(px,pa))+(show?'，割线 Δx='+step:''))
  }
  const d=useMemo(()=>{
    let path='',prev
    for(let i=-1000;i<=1000;i++) {
      const t=i*domain/800,v=fn(t,a)
      if(!Number.isFinite(v)||Math.abs(v)>extent*2) {prev=undefined;continue}
      path+=(prev===undefined||Math.abs(prev-v)>extent?'M':'L')+t+' '+v
      prev=v
    }
    return path
  },[fn,a,extent,domain])
  const line=v=>'M'+(-2*domain)+' '+(y-v*(x+2*domain))+'L'+2*domain+' '+(y+v*(2*domain-x))
  return <>
    <Axis max={extent} domain={domain} drag={v=>change(Math.max(-r,Math.min(r,v)),a)}>{(ux,uy)=><>
      <path d={d} stroke="var(--blue)" strokeWidth="3" vectorEffect="non-scaling-stroke" fill="none"/>
      {valid(y)&&valid(slope)&&<path d={line(slope)} stroke="var(--orange)" vectorEffect="non-scaling-stroke" strokeWidth="2.4"/>}
      {showSecond&&valid(m)&&<g>
        <path d={line(m)} stroke="var(--green)" strokeDasharray="7 5" strokeWidth="2.3" vectorEffect="non-scaling-stroke"/>
        <ellipse cx={x+dx} cy={q} rx={6/ux} ry={6/uy} fill="var(--green)" stroke="var(--bg)" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
      </g>}
      {valid(y)&&<g>
        <path d={'M0 '+y+'H'+x+'V0'} fill="none" stroke="var(--blue)" opacity=".55" strokeDasharray="4 4" vectorEffect="non-scaling-stroke"/>
        <ellipse cx={x} cy={y} rx={7/ux} ry={7/uy} fill="var(--blue)" stroke="var(--bg)" strokeWidth="2.5" vectorEffect="non-scaling-stroke"/>
      </g>}
    </>}</Axis>
    <div className="legend"><span className="blue"><i/>y = {expr.replaceAll('*',' · ').replace(/\^2(?![\d.^])/g,'²').replace(/\^3(?![\d.^])/g,'³')}</span><span className="orange"><i/>切线</span>
      <button className="green" aria-pressed={secant} onClick={()=>change(x,a,dx,!secant)}><i/>{secant?'隐藏割线':'显示割线'}</button></div>
    <div className="controls">
      <Range name="x" value={x} update={v=>change(v,a)} min={-r} max={r} step={0.01}/>
      {/\ba\b/.test(expr)&&<Range name="a" value={a} update={v=>change(x,v)} min={-5} max={5} step={0.05}/>}
      {secant&&<Range name="Δx" value={dx} update={v=>change(x,a,v)} min={-r} max={r} hue="green" step={0.01}/>}
    </div>
    <div className="readout blue">
      <span>函数值 {digits(y)}</span><span className="orange">切线斜率 ≈ {digits(slope)}</span>
      {secant&&<span className="green">{dx===0?'两点重合，无割线':'割线斜率 ≈ '+digits(m)}</span>}
      {!valid(y)&&<span>该点未定义或超出绘图范围</span>}
    </div>
  </>
}
function Vectors({s,onChange}) {
  const [a,A]=useState(1),[b,B]=useState(1)
  const prefix=useId()
  const [x,y]=s.u.map(v=>v*a),[z,w]=s.v.map(v=>v*b)
  const collinear=Math.abs(s.u[0]*s.v[1]-s.u[1]*s.v[0])<1e-10
  const zero=Math.hypot(x+z,y+w)<1e-10
  const arrows=[[x,y,'blue'],[z,w,'orange'],[x+z,y+w,'green']]
  // Paint long arrows first so the resultant cannot cover the shorter arrowheads.
  if(collinear)arrows.sort(([i,j],[k,l])=>Math.hypot(k,l)-Math.hypot(i,j))
  const r=Math.max(3,Math.ceil(Math.max(...[x,y,z,w,x+z,y+w].map(Math.abs))))
  const unit=r/125
  const axis=s.u.some(Boolean)?s.u:s.v
  const angle=Math.atan2(axis[1],axis[0])*180/Math.PI
  function update(m,n){
    A(m);B(n)
    onChange('二维向量 '+m+'×('+s.u+') + '+n+'×('+s.v+')')
  }
  return <>
    <Axis max={r}>
      {collinear?axis.some(Boolean)&&<line x1={-3*r} x2={3*r} transform={'rotate('+angle+')'} stroke="var(--muted)" opacity=".55" strokeDasharray={5*unit} strokeWidth={1.5*unit}/>:<path d={'M'+x+' '+y+'L'+(x+z)+' '+(y+w)+'L'+z+' '+w} stroke="var(--muted)" strokeDasharray={r/24} strokeWidth={r/100} fill="none"/>}
      {arrows.map(([dx,dy,color],i)=>{
        const id=prefix+color
        const head=Math.min(14*unit,Math.hypot(dx,dy)*0.65)
        return <g key={id}>
          {head>0.00001&&<>
            <marker id={id} markerUnits="userSpaceOnUse" viewBox="0 0 5 5" markerWidth={head} markerHeight={head} refX="4.8" refY="2.5" orient="auto"><path d="M0 0L5 2.5L0 5L1.2 2.5Z" fill={'var(--'+color+')'}/></marker>
            <line x2={dx} y2={dy} stroke={'var(--'+color+')'} strokeWidth={unit*(collinear?6-i*1.6:3)} markerEnd={'url(#'+id+')'}/>
          </>}
        </g>
      })}
      {zero&&<circle aria-label="合向量为零" r={6*unit} fill="var(--green)" stroke="var(--bg)" strokeWidth={2*unit}/>}
    </Axis>
    <div className="legend"><span className="blue"><i/>c₁u</span><span className="orange"><i/>c₂v</span><span className="green"><i/>合向量</span><span>{collinear?'线性相关':'线性无关'}</span></div>
    <div className="controls">
      <Range name="c₁" value={a} update={m=>update(m,b)} min={-2} max={2} step={0.05}/>
      <Range name="c₂" value={b} update={n=>update(a,n)} min={-2} max={2} step={0.05} hue="orange"/>
    </div>
    <div className="readout green" aria-live="polite"><Formula value={a+'('+s.u+') '+(b<0?'-':'+')+Math.abs(b)+'('+s.v+') = ('+digits(x+z)+','+digits(y+w)+')'}/>{zero&&<span className="label">合向量为零</span>}</div>
  </>
}
const kinds={matrix:[Grid2x2,'列向量的线性组合',Matrix],curve:[ChartSpline,'函数与切线',Curve],vectors:[MoveUpRight,'二维向量的线性组合',Vectors]}
kinds.crank=[Settings2,'曲柄滑块的往复运动',Crank]
kinds.refraction=[Lightbulb,'折射与全反射',Refraction]
kinds.pendulum=[Settings2,'小角度单摆',Pendulum]
kinds.binary=[Grid2x2,'二分查找',Binary]
kinds.spring=[Settings2,'弹簧伸长与受力平衡',Spring]
kinds.space=[Box,'三维向量与平面',Space]
kinds.surface=[Box,'二元函数曲面',Surface]
export function Figure({lang,spec,onChange,secant,docked,onDock,onRepair}) {
  const ref=useRef()
  const [full,setFull]=useState(false),[version,reset]=useState(0)
  const s=useMemo(()=>{try{return {...parseSpec(lang,spec),secant}}catch{return null}},[lang,spec,secant])
  if(!s) return <details><summary>图形参数不支持，查看原始数据</summary><pre>{spec}</pre></details>
  const [Icon,title,Display]=s.type==='interactive'?[Shapes,s.title,Interactive]:kinds[s.type]
  function expand(){
    const dialog=ref.current
    if(full) {
      dialog.close()
      dialog.open=true
    } else {
      dialog.open=false
      dialog.showModal()
    }
    setFull(!full)
  }
  const body=<div className="figbody">
    <div className="fighead"><Icon size={18}/><strong>{title}</strong>
      {!full&&<button title={docked?'收回画布':'在独立画布打开'} onClick={()=>onDock(!docked)}>{docked?<PanelRightClose/>:<PanelRightOpen/>}</button>}
      <button title="重置图形" onClick={()=>{reset(version+1);onChange('')}}><RotateCcw/></button>
      <button title={full?'退出放大':'放大图形'} onClick={expand}>{full?<Minimize2/>:<Maximize2/>}</button>
    </div>
    <Display key={version+'-'+spec} s={s} onChange={onChange} onRepair={onRepair}/>
  </div>
  return <div className={'figure'+(docked?' docked':'')}>
    {docked&&<button className="dockLink" onClick={()=>onDock(false)}><Icon/>{title} · 收回画布</button>}
    <dialog ref={ref} open aria-label={title} className={full?'zoom':'inlineFigure'}
    onCancel={e=>{e.preventDefault();expand()}}>{body}</dialog></div>
}
