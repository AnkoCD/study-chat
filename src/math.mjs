const bad = () => { throw new Error('不支持的图形参数') }
const abs = a => a < 0n ? -a : a
function frac(n,d=1n) {
  let a=abs(n), b=abs(d)
  while (b) [a,b]=[b,a%b]
  if (d<0n) a=-a
  return [n/a,d/a]
}
const mul=([a,b],[c,d])=>frac(a*c,b*d)
const sub=([a,b],[c,d])=>frac(a*d-b*c,b*d)
const str=([a,b])=>b===1n?String(a):a+'/'+b

// Exact rational row operations keep diagrams and formulas consistent.
export function reduceMatrix(rows) {
  const n=rows?.[0]?.length
  if(!Array.isArray(rows)||!rows.length||rows.length>6||!n||n>8||
    rows.some(r=>!Array.isArray(r)||r.length!==n||r.some(v=>!Number.isInteger(v)||Math.abs(v)>999))) bad()
  const m=rows.map(r=>r.map(v=>frac(BigInt(v))))
  const pivots=[]
  for(let j=0;j<n;j++) {
    const i=pivots.length
    const k=m.findIndex((r,l)=>l>=i&&r[j][0]!==0n)
    if(k<0) continue
    ;[m[k],m[i]]=[m[i],m[k]]
    const [a,b]=m[i][j]
    m[i]=m[i].map(v=>mul(v,[b,a]))
    for(let l=0;l<m.length;l++) if(l!==i) {
      const f=m[l][j]
      m[l]=m[l].map((v,t)=>sub(v,mul(f,m[i][t])))
    }
    pivots.push(j)
  }
  const matrix=m.map(r=>r.map(str))
  const free=Array.from({length:n},(_,i)=>i).filter(j=>!pivots.includes(j))
  return {matrix,pivots,free}
}

export function relation({matrix,pivots},j) {
  let rhs=''
  pivots.forEach((p,i)=>{
    const c=matrix[i][j]
    if(c==='0') return
    const v=c.replace('-','')
    const coeff=v==='1'?'':v.includes('/')?'\\frac{'+v.replace('/','}{')+'}':v
    rhs+=(c.startsWith('-')?'-':rhs?'+':'')+coeff+'a_{'+(p+1)+'}'
  })
  return 'a_{'+(j+1)+'} = '+(rhs||'0')
}

// Limited expression grammar. No generated JavaScript or property access.
const functions={sin:Math.sin,cos:Math.cos,tan:Math.tan,sqrt:Math.sqrt,exp:Math.exp,ln:Math.log,log:Math.log10,abs:Math.abs}
export function parse(expr) {
  if(typeof expr!=='string'||expr.length>140) bad()
  const tokens=expr.replaceAll('π','pi').match(/[a-z]+|(?:\d+\.?\d*|\.\d+)|\S/g)||[]
  let i=0
  const prec={'+':1,'-':1,'*':2,'/':2,'^':4}
  function read(min=0) {
    const t=tokens[i++]
    let f
    if(t==='x') f=x=>x
    else if(t==='a') f=(_,a)=>a
    else if(t==='pi'||t==='e'||Number.isFinite(Number(t))) {
      const v=t==='pi'?Math.PI:t==='e'?Math.E:Number(t)
      f=()=>v
    } else if(t==='-') {
      const g=read(3)
      f=(x,a)=>-g(x,a)
    } else if(t==='('||Object.hasOwn(functions,t)) {
      if(t!=='('&&tokens[i++]!=='(') bad()
      const g=read()
      if(tokens[i++]!==')') bad()
      f=t==='('?g:(x,a)=>functions[t](g(x,a))
    } else bad()
    while(Object.hasOwn(prec,tokens[i])&&prec[tokens[i]]>=min) {
      const op=tokens[i++], left=f, right=read(prec[op]+(op==='^'?0:1))
      f=(x,a)=>{
        const u=left(x,a),v=right(x,a)
        return op==='+'?u+v:op==='-'?u-v:op==='*'?u*v:op==='/'?u/v:u**v
      }
    }
    return f
  }
  const result=read()
  if(i!==tokens.length) bad()
  return result
}
export function validate(s) {
  if(s?.type==='surface'){
    const {expr,range=2}=s
    if(typeof expr!=='string'||/\ba\b/.test(expr)||!Number.isFinite(range)||range<1||range>10)bad()
    return {type:'surface',expr,range,fn:parse(expr.replace(/\by\b/g,'a'))}
  }
  if(s?.type==='space'&&[s.u,s.v].every(v=>Array.isArray(v)&&v.length===3&&v.every(n=>Number.isFinite(n)&&Math.abs(n)<=100)))return {type:'space',u:s.u,v:s.v}
  if(s?.type==='spring'){
    const {mass=1,k=50,g=9.8}=s
    if(![mass,k,g].every(Number.isFinite)||mass<0||mass>5||k<10||k>500||g<1||g>25) bad()
    return {type:s.type,mass,k,g}
  }
  if(s?.type==='pendulum'){
    const {length=1,angle=8,g=9.8}=s
    if(![length,angle,g].every(Number.isFinite)||length<0.1||length>4||angle<1||angle>15||g<1||g>25) bad()
    return {type:s.type,length,angle,g}
  }
  if(s?.type==='binary'){
    const {array,target}=s
    if(!Array.isArray(array)||!array.length||array.length>16||
      array.some((v,i)=>!Number.isInteger(v)||Math.abs(v)>999||v<array[i-1])||
      !Number.isInteger(target)||Math.abs(target)>999) bad()
    return {type:s.type,array,target}
  }
  if(s?.type==='crank'){
    const {angle=45,radius=30,length=100}=s
    if(![angle,radius,length].every(Number.isFinite)||angle<0||angle>360||radius<1||radius>200||length<=radius||length>1000) bad()
    return {type:s.type,angle,radius,length}
  }
  if(s?.type==='refraction'){
    const {angle=30,n1=1.33,n2=1}=s
    if(![angle,n1,n2].every(Number.isFinite)||angle<0||angle>89||Math.min(n1,n2)<1||Math.max(n1,n2)>3) bad()
    return {type:s.type,angle,n1,n2}
  }
  if(s?.type==='matrix') return {...s,...reduceMatrix(s.rows)}
  if(s?.type==='curve') {
    const {expr,x=1,a=1,range=4}=s
    if(![x,a,range].every(Number.isFinite)||range<1||range>20||Math.abs(x)>range||Math.abs(a)>5) bad()
    return {type:s.type,fn:parse(expr),expr,x,a,range}
  }
  if(s?.type==='vectors'&&[s.u,s.v].every(v=>Array.isArray(v)&&v.length===2&&v.every(n=>Number.isFinite(n)&&Math.abs(n)<=10))) return {type:s.type,u:s.u,v:s.v}
  bad()
}
