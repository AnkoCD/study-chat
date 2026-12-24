import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {zipSync,strToU8} from 'fflate'
import {library} from '../library.mjs'
import {python,discover,toolsFor} from '../tools.mjs'
import {ask} from '../deepseek.mjs'

test('local Chinese retrieval, source choice, archive and SKILL.md',async()=>{
  const db=new DatabaseSync(':memory:')
  const l=library(db)
  const id=l.add('课堂笔记','绿色小组遇到的问题是电阻发热过大。')
  l.add('文学','读完小说后写一篇文章。')
  assert.equal(l.find('绿色小组遇到了什么问题？')[0].doc,id)
  assert.equal(l.context({question:'随便',knowledge:id}).references.length,1)
  assert.equal(l.context({question:'绿色小组',knowledge:'off'}).references.length,0)
  await l.edit({op:'toggleDoc',id})
  assert.equal(l.find('电阻发热').length,0)
  const state=await l.edit({op:'save',markdown:'---\nname: physics\ndescription: 讲解物理\n---\n优先分析单位。'})
  const skill=state.skills.at(-1).id
  assert.equal(l.context({skill,question:'test'}).skillText,'优先分析单位。')
  await l.edit({op:'toggleSkill',id:skill})
  assert.throws(()=>l.context({skill,question:'test'}))
  db.close()
})
test('local DOCX PPTX and PDF text extraction',async()=>{
  const db=new DatabaseSync(':memory:'),l=library(db)
  for(const [ext,file] of [['docx','word/document.xml'],['pptx','ppt/slides/slide1.xml']]){
    const data=Buffer.from(zipSync({[file]:strToU8('<w:p><w:t>测试课堂内容</w:t></w:p>')})).toString('base64')
    await l.edit({op:'add',file:{name:'demo.'+ext,data}})
  }
  assert.equal(l.find('课堂内容').length,2)
  const pdf='%PDF-1.4\n1 0 obj <</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj <</Type/Pages/Kids [3 0 R]/Count 1>>endobj\n3 0 obj <</Type/Page/Parent 2 0 R/MediaBox [0 0 600 600]/Contents 4 0 R/Resources <</Font <</F1 5 0 R>>>>>>endobj\n4 0 obj <</Length 46>>stream\nBT /F1 12 Tf 10 500 Td (StudyPhysics) Tj ET\nendstream\nendobj\n5 0 obj <</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer <</Root 1 0 R/Size 6>>\n%%EOF'
  await l.edit({op:'add',file:{name:'sample.pdf',data:Buffer.from(pdf).toString('base64')}})
  assert.match(l.find('studyphysics')[0].body,/StudyPhysics/)
  db.close()
})
test('MCP lists and calls only configured tools',async()=>{
  assert.equal((await discover('study')).length,2)
  const t=await toolsFor({mcp:'study'})
  try{
    const r=await t.call({name:t.defs[0].name,id:'test',input:{values:[2,6]}},()=>{})
    assert.equal(JSON.parse(r.content).mean,4)
    await assert.rejects(t.call({name:'unknown'},()=>{}))
  }finally{await t.close()}
})
test('thinking levels sent to provider, no hidden tool use',async t=>{
  for(const effort of ['none','low','high','max']){
    let seen
    const m=t.mock.method(globalThis,'fetch',async (_,opts)=>{
      seen=JSON.parse(opts.body)
      return new Response('data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":"ok"}}\n\ndata: {"type":"message_stop"}\n')
    })
    await ask({key:'fake',question:'你好',effort,history:[],notify:()=>{}})
    assert.equal(seen.thinking.type,effort==='none'?'disabled':'enabled')
    assert.equal(seen.output_config?.effort,effort==='none'?undefined:effort)
    assert.equal(seen.tools,undefined)
    m.mock.restore()
  }
})
test('Python can calculate and export but has no host directory or network',async()=>{
  const r=await python("import os, numpy as np\nprint(np.mean([2,4]))\nassert not os.path.exists('package.json')\nassert not os.path.exists('/package.json')\nassert 'DEEPSEEK_API_KEY' not in os.environ\ntry:\n import socket\n socket.socket()\nexcept (ImportError,OSError,AttributeError): print('offline')\nopen('/out/a.txt','w').write('abc')")
  assert.ok(r.ok,r.error)
  assert.match(r.output,/3.0\noffline/)
  assert.equal(r.files[0].data,'YWJj')
  assert.match((await python("import os; print(os.path.exists('/out/a.txt'))")).output,/False/)
})
test('Python infinite loop is interrupted',async()=>{
  const r=await python('while True: pass')
  assert.ok(r.stopped&&!r.ok)
})
