import {SaxesParser} from 'saxes'

const svg=new Set('svg g line circle ellipse rect path polyline polygon text tspan'.split(' '))
const html=new Set('div p span b strong em'.split(' '))
const attributes=new Set('x y x1 x2 y1 y2 dx dy width height rx ry r cx cy points d transform viewBox fill stroke opacity'.split(' '))
const names=new Map(Object.entries({'stroke-width':'strokeWidth','stroke-dasharray':'strokeDasharray','stroke-linecap':'strokeLinecap','stroke-linejoin':'strokeLinejoin','fill-opacity':'fillOpacity','stroke-opacity':'strokeOpacity','font-size':'fontSize','font-weight':'fontWeight','text-anchor':'textAnchor','dominant-baseline':'dominantBaseline'}))
function bad(){throw Error('无法安全显示绘图结果')}
function properties(tag,attrs){
  const result={}
  for(const [key,v] of Object.entries(attrs)){
    if(!attributes.has(key)&&!names.has(key)) continue
    if(key==='stroke'||key==='fill'){
      if(!/^(?:#[\da-f]{3,8}|[a-z]{1,25}|rgba?\([\d.,%\s]+\))$/i.test(v)) bad()
    } else if(key==='transform'){
      if(!/^(?:(?:rotate|scale|translate|matrix|skewX|skewY)\s*\([0-9eE,.+\s-]*\)[\s,]*)+$/.test(v.trim())) bad()
    } else if(key==='d') {
      if(v.length>30000||/[^MLHVCSQTAZ0-9e,.+\s-]/i.test(v)) bad()
    } else if(key==='points'||key==='stroke-dasharray') {
      if(v.length>16000||!/^[0-9eE,.+\s-]+$/.test(v)) bad()
    } else if(!/^[\w,.+\s%-]{1,140}$/.test(v)) bad()
    result[names.get(key)||key]=v
  }
  if(tag==='svg') {
    const box=(result.viewBox||'').trim().split(/[,\s]+/).map(Number)
    if(box.length!==4||box.some(v=>!Number.isFinite(v)||Math.abs(v)>100000)||box[2]<1||box[3]<1||box[2]/box[3]<0.5||box[2]/box[3]>10) bad()
    return {viewBox:result.viewBox}
  }
  return result
}

// Build a small tree of data. No raw markup, scripts, CSS or URL attributes reach the DOM.
export function parseMarkup(markup){
  if(typeof markup!=='string'||markup.length>90000||/<!|<\?/.test(markup)) bad()
  const parser=new SaxesParser({fragment:true})
  const root={children:[]},stack=[root]
  let count=0,seen=false,inside=false
  parser.on('opentag',({name,attributes:attrs})=>{
    if(++count>600||stack.length>20) bad()
    if(name==='svg'){
      if(seen||inside) bad()
      seen=inside=true
    }
    if(!(inside?svg:html).has(name)) bad()
    const node={tag:name,props:inside?properties(name,attrs):{},children:[]}
    stack.at(-1).children.push(node)
    stack.push(node)
  })
  parser.on('text',t=>{
    if(t.trim()) stack.at(-1).children.push(t)
  })
  parser.on('closetag',({name})=>{
    if(name==='svg') inside=false
    stack.pop()
  })
  // Models often leave math comparisons such as "7 < 9" unescaped in text nodes.
  const xml=markup.replace(/<(?=[\s\d=+-])/g,'&lt;').replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);)/g,'&amp;')
  parser.write(xml).close()
  if(!seen||count<2) bad()
  return root.children
}
