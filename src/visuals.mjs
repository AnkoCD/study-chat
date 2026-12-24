import {validate} from './math.mjs'

// A missing language tag is recoverable for built-in data only. Never infer executable code.
const schemas=new Map([
  ['surface',['expr','range']],
  ['space',['u','v']],
  ['spring',['mass','k','g']],
  ['pendulum',['length','angle','g']],['binary',['array','target']],
  ['vectors',['u','v']],['matrix',['rows']],['curve',['expr','x','a','range']],
  ['crank',['angle','radius','length']],['refraction',['angle','n1','n2']]
])
function implicitStudy(raw){
  if(raw.length>24000||!raw.startsWith('{'))return false
  try{
    const obj=JSON.parse(raw)
    const fields=schemas.get(obj.type)
    if(!fields)return false
    const keys=Object.keys(obj)
    if(keys.length<2||keys.some(k=>k!=='type'&&!fields.includes(k)))return false
    validate(obj)
    return true
  }catch{return false}
}

// Preserve ordinary Markdown fences, including examples of the protocol inside them.
export function segments(text,stream=false) {
  const parts=[]
  let normal='',open=null,body=''
  const flush=()=>{if(normal) parts.push({text:normal});normal=''}
  for(const line of text.match(/[^\n]*\n|[^\n]+$/g)||[]) {
    if(!open) {
      const fence=/^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line.trimEnd())
      if(!fence) {normal+=line;continue}
      const lang=fence[2].trim().toLowerCase()
      const visual=lang==='interactive'||lang==='study'
      const candidate=lang===''||lang==='json'
      open={mark:fence[1],lang,visual,candidate,line}
      if(visual) flush()
    } else if(line.trim().length>=open.mark.length&&line.trim()[0]===open.mark[0]&&/^(?:`+|~+)$/.test(line.trim())) {
      const raw=body.trim()
      if(open.visual||open.candidate&&implicitStudy(raw)){
        flush()
        parts.push({lang:open.visual?open.lang:'study',body:raw,closed:true})
      }else normal+=open.line+body+line
      open=null;body=''
    } else body+=line
  }
  if(open){
    if(open.visual||stream&&open.candidate&&/^\s*\{\s*"type"\s*:/.test(body)){
      flush()
      parts.push({lang:open.lang||'study',body,closed:false})
    }else normal+=open.line+body
  }
  flush()
  return parts
}
function invalid(){throw Error('图形格式不符合要求')}
export function parseSpec(lang,body){
  if(body.length>24000) invalid()
  if(lang==='study') return validate(JSON.parse(body))
  const start=body.search(/^\s*function\s+render\s*\(/m)
  if(lang!=='interactive'||start<=0) invalid()
  const {title,controls}=JSON.parse(body.slice(0,start))
  if(typeof title!=='string'||!title.trim()||title.length>64||!Array.isArray(controls)||controls.length<1||controls.length>5) invalid()
  const keys=new Set()
  const inputs=controls.map(({key,label,min,max,value,step=1,unit='',options})=>{
    if(typeof key!=='string'||!/^[a-zA-Z]\w{0,23}$/.test(key)||['constructor','prototype'].includes(key)||keys.has(key)) invalid()
    keys.add(key)
    if(typeof label!=='string'||!label.trim()||label.length>32||typeof unit!=='string'||unit.length>12) invalid()
    if(options!==undefined) {
      if(!Array.isArray(options)||options.length<2||options.length>8||options.some(v=>typeof v!=='string'||v.length>24)||!Number.isInteger(value)||!options[value]) invalid()
      return {key,label,options,value}
    }
    if(![min,max,value,step].every(v=>Number.isFinite(v)&&Math.abs(v)<=1e9)||min>=max||value<min||value>max||step<=0||step>max-min||(max-min)/step>1e6) invalid()
    return {key,label,min,max,value,step,unit}
  })
  return {type:'interactive',title,controls:inputs,code:body.slice(start)}
}
export function usable(part) {
  if(!part.closed) return false
  try {parseSpec(part.lang,part.body);return true} catch{return false}
}
export function formatPart(part) {
  if(part.text!==undefined) return part.text
  return '```'+part.lang+'\n'+part.body+'\n```\n'
}
