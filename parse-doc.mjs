import {unzipSync,strFromU8} from 'fflate'
import {SaxesParser} from 'saxes'
async function parse({name,data}){
  const bytes=Buffer.from(data,'base64')
  if(bytes.length>8388608)throw Error()
  if(/\.(txt|md|csv)$/i.test(name)){
    try{return new TextDecoder('utf8',{fatal:true}).decode(bytes)}catch{return new TextDecoder('gb18030').decode(bytes)}
  }
  if(/\.pdf$/i.test(name)){
    const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs')
    const pdf=await getDocument({data:new Uint8Array(bytes),isEvalSupported:false,disableFontFace:true,verbosity:0}).promise
    const lines=[]
    for(let i=1;i<=pdf.numPages;i++){
      const page=await pdf.getPage(i)
      const {items}=await page.getTextContent()
      const content=items.map(item=>(item.str||'')+(item.hasEOL?'\n':'')).join('').trim()
      if(content)lines.push('〔第 '+i+' 页〕\n'+content)
      page.cleanup()
    }
    return lines.join('\n')
  }
  let size=0
  const files=unzipSync(bytes,{filter:entry=>{
    if(!/^(word\/document|ppt\/slides\/slide\d+)\.xml$/.test(entry.name))return false
    size+=entry.originalSize
    if(size>20000000)throw Error()
    return true
  }})
  return Object.keys(files).sort((a,b)=>a.localeCompare(b,'en',{numeric:true})).map(k=>{
    const xml=new SaxesParser()
    let text='',inside=false
    xml.on('opentag',tag=>{if(/:t$/.test(tag.name))inside=true})
    xml.on('text',s=>{if(inside)text+=s})
    xml.on('closetag',tag=>{if(/:t$/.test(tag.name))inside=false;if(/:p$/.test(tag.name))text+='\n'})
    xml.write(strFromU8(files[k])).close()
    return text
  }).join('\n')
}
process.once('message',async file=>{
  try{
    const body=await parse(file)
    process.send(body.trim()?{body}:{error:'未提取到文字，扫描件请先做 OCR'})
  }catch{process.send({error:'文档解析失败，请检查格式和大小'})}
  finally{process.disconnect()}
})
