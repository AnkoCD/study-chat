import React,{useState} from 'react'

const operations={diff:'求导',integral:'不定积分',equal:'恒等式',root:'方程根',det:'行列式',rank:'矩阵秩'}
const samples={diff:['x^3+sin(x)','3*x^2+cos(x)'],integral:['x^2','x^3/3'],equal:['(x+1)^2','x^2+2*x+1'],root:['x^2-4','2'],det:['[[1,2],[3,4]]','-2'],rank:['[[1,2],[2,4]]','1']}
export function Verdict({value:c}){
  if(!c)return null
  if(c.state==='failed')return <small>SymPy 未完成验算，可在 Python 面板手动核对。</small>
  return <details className={'verdict '+c.state} open={c.state==='mismatch'}>
    <summary>SymPy · {operations[c.op]}{c.state==='match'?'一致':c.state==='mismatch'?'不一致，请核对':'未能判定'}{c.cached?' · 本地复用':''}</summary>
    <div>输入 <code>{c.expr}</code></div>
    <div>待核对 <code>{c.expected}</code></div>
    <div>{c.op==='root'?'代入后差值':'计算结果'} <code>{c.result}</code></div>
    <small>仅核对此式。积分通过求导核对，定义域及题意需另行确认。</small>
  </details>
}

export function Calculator({api}){
  const [op,choose]=useState('diff'),[[expr,expected],set]=useState(samples.diff)
  const [check,result]=useState(),[busy,wait]=useState(false)
  async function run(){
    wait(true);result(null)
    try{result(await api('verify',{op,expr,expected}))}catch{result({state:'failed'})}finally{wait(false)}
  }
  return <details className="calculator"><summary>SymPy 数学验算</summary>
    <div className="hrow">{Object.entries(operations).map(([id,label])=><button key={id} className={'pill '+(op===id?'active':'')} disabled={busy} onClick={()=>{choose(id);set(samples[id]);result(null)}}>{label}</button>)}</div>
    <label>{op==='root'?'方程左边减右边':op==='rank'||op==='det'?'整数矩阵':'表达式（变量 x）'}<input value={expr} disabled={busy} onChange={e=>{set([e.target.value,expected]);result(null)}}/></label>
    <label>待核对的结果<input value={expected} disabled={busy} onChange={e=>{set([expr,e.target.value]);result(null)}}/></label>
    <button className="primary" onClick={run} disabled={busy||!expr.trim()||!expected.trim()}>{busy?'正在验算…':'本地验算'}</button>
    <Verdict value={check}/>
  </details>
}

export function Usage({usage:u}){
  if(!u)return null
  if(u.local)return <small className="usage">本地复用 · 0 tokens</small>
  return <small className="usage" title={'本次完成的回答请求 '+u.calls+' 次，含工具往返与补图。缓存命中计入输入。'+(u.interrupted?'中止请求可能产生额外费用。':'')}>
    {u.input!=null?'输入 '+u.input+' · 输出 '+(u.output??'—'):'请求 '+u.calls+' 次'}{u.hit!=null?' · 命中 '+u.hit+(u.input?'（'+(100*u.hit/u.input).toFixed(1)+'%）':''):''}{u.interrupted?' · 插话后用量':''}
  </small>
}
