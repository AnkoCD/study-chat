import React,{useState} from 'react'

// Only commit on Enter or blur, so typing a sign or decimal never moves the plot.
export default function Range({name,value,unit='',min,max,step=1,update,children,hue='blue'}) {
  const [draft,edit]=useState(null)
  function commit(){
    const n=Number(draft)
    edit(null)
    if(!draft?.trim()||!Number.isFinite(n))return
    const snapped=+(min+Math.round((n-min)/step)*step).toPrecision(12)
    update(Math.max(min,Math.min(max,snapped)))
  }
  return <div className={'parameter '+hue}>
    <span>{name}</span>
    <input aria-label={name} type="range" {...{min,max,step,value}}
      disabled={max<=min} style={{'--progress':(max>min?100*(value-min)/(max-min):0)+'%'}} onChange={e=>update(+e.target.value)}/>
    {draft===null?<button className="number" title={'输入'+name+'（'+min+' ~ '+max+'）'} onClick={()=>edit(String(value))}>
      {+value.toPrecision(6)}{unit}
    </button>:<input autoFocus className="number" aria-label={'输入'+name} value={draft} onFocus={e=>e.target.select()}
      onChange={e=>edit(e.target.value)} onBlur={commit}
      onKeyDown={e=>{
        if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur()}
        if(e.key==='Escape'){e.preventDefault();edit(null)}
      }}/>}
    {children}
  </div>
}
