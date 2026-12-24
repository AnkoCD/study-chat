import {python} from './tools.mjs'

export function needsCheck(question,mode='auto'){
  if(mode==='off'||/不要验算|不必验算|仅翻译|翻译成|不调用工具/.test(question))return false
  return mode==='on'||/求导|导数|积分|微分|行列式|矩阵|求秩|化简|恒等|验算|验证等式|解方程|sympy|differentiate|integrate/i.test(question)
}
export const checkGuide='若有具体可核算的结论，答完后必须另起一行输出一个 ```verify 围栏，内含单行 JSON，例如 {"op":"diff","expr":"x^3","expected":"3*x^2"}。op 可用 diff 求导、integral 不定积分、equal 恒等式、rank 矩阵秩、det 行列式、root 验证一个方程根（expr 为左减右，expected 为根）。expr 和 expected 是字符串，矩阵写成 "[[1,2],[3,4]]"。变量 x，实数，显式 *，支持 sin cos tan exp log sqrt pi。只提交与答案对应的一项，不声称已验证。纯概念无具体式子可省略。'
const script=String.raw`
import sympy as s, ast, json
x=s.Symbol("x",real=True)
def read(n):
    if isinstance(n,ast.Constant) and type(n.value) in (int,float):
        return s.Rational(str(n.value))
    if isinstance(n,ast.Name) and n.id in ("x","pi","E"):
        return dict(x=x,pi=s.pi,E=s.E)[n.id]
    if isinstance(n,ast.UnaryOp) and isinstance(n.op,(ast.UAdd,ast.USub)):
        return -read(n.operand) if isinstance(n.op,ast.USub) else read(n.operand)
    if isinstance(n,ast.BinOp):
        a,b=read(n.left),read(n.right)
        if isinstance(n.op,ast.Add): return a+b
        if isinstance(n.op,ast.Sub): return a-b
        if isinstance(n.op,ast.Mult): return a*b
        if isinstance(n.op,ast.Div) and b!=0: return a/b
        if isinstance(n.op,ast.Pow) and b.is_number and b.is_real and abs(b)<=64: return a**b
    if isinstance(n,ast.Call) and isinstance(n.func,ast.Name) and len(n.args)==1 and not n.keywords:
        f=dict(sin=s.sin,cos=s.cos,tan=s.tan,exp=s.exp,log=s.log,ln=s.log,sqrt=s.sqrt)[n.func.id]
        return f(read(n.args[0]))
    raise ValueError()
def parse(t):
    node=ast.parse(t.strip().replace("^","**"),mode="eval").body
    if sum(1 for _ in ast.walk(node))>160: raise ValueError()
    return read(node)
op,expr,expected=payload
b=parse(expected)
if op in ("det","rank"):
    rows=json.loads(expr)
    if not 1<=len(rows)<=8 or not all(isinstance(row,list) and 1<=len(row)<=8 and all(type(v) is int and abs(v)<=10**6 for v in row) for row in rows): raise ValueError()
    a=s.Matrix(rows)
    result=a.det() if op=="det" else a.rank()
else:
    a=parse(expr)
    if op=="diff": result=s.diff(a,x)
    if op=="integral": result=s.integrate(a,x)
    if op=="equal": result=s.simplify(a)
    if op=="root":
        if b.has(x): raise ValueError()
        result=a.subs(x,b)
result=s.sympify(result)
if result.has(s.nan,s.zoo,s.oo,-s.oo,s.Integral) or b.has(s.nan,s.zoo,s.oo,-s.oo): raise ValueError()
delta=s.simplify(s.diff(b,x)-a if op=="integral" else result if op=="root" else result-b)
state="match" if delta==0 else "mismatch" if delta.is_zero is False or delta.is_polynomial(x) else "unknown"
if state=="unknown":
    for sample in (0,1,-1,2):
        d=delta.subs(x,sample)
        if d.is_finite and d.is_real and d.is_zero is False:
            state="mismatch"
            break
print(json.dumps(dict(state=state,result=str(result)[:480])))
`
const checks=new Map()
export async function verify({op,expr,expected},signal){
  if(!['diff','integral','equal','rank','det','root'].includes(op)||![expr,expected].every(t=>typeof t==='string'&&t.trim()&&t.length<=420))throw Error('请核对运算类型与表达式')
  const id=JSON.stringify([op,expr,expected])
  if(checks.has(id))return {...checks.get(id),cached:true}
  const run=await python('payload='+id+'\n'+script,signal)
  if(!run.ok||run.truncated)throw Error('未能完成验算，请检查表达式、矩阵维度或计算时限')
  const value={op,expr,expected,...JSON.parse(run.output)}
  if(checks.size>=64)checks.delete(checks.keys().next().value)
  checks.set(id,value)
  return value
}
export function splitCheck(text){
  let spec
  const clean=text.replace(/^```verify[ \t]*\r?\n([\s\S]*?)(?:^```[ \t]*\r?$|$(?![\s\S]))/gm,(_,body)=>{
    if(!spec)try{spec=JSON.parse(body)}catch{spec={}}
    return ''
  }).trim()
  return {clean,spec}
}
