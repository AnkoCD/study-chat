import test from 'node:test'
import assert from 'node:assert/strict'
import {lessons} from '../lessons.mjs'
import {validate,parse,reduceMatrix,relation} from '../src/math.mjs'
import {ask} from '../deepseek.mjs'
import {create} from '../server.mjs'

test('screenshot column relations and exact fractions',()=>{
  const s=validate(JSON.parse(lessons[0].messages[1].text.split('```study\n')[1].split('\n')[0]))
  assert.deepEqual(s.pivots,[0,1,2])
  assert.equal(relation(s,3),'a_{4} = a_{1}+3a_{2}-a_{3}')
  assert.equal(relation(s,4),'a_{5} = -a_{2}+a_{3}')
  assert.equal(relation(reduceMatrix([[0,2,3],[0,4,6]]),2),'a_{3} = \\frac{3}{2}a_{2}')
  assert.equal(relation(reduceMatrix([[0,0]]),0),'a_{1} = 0')
  assert.deepEqual(reduceMatrix([[0,4],[1,0]]).matrix,[['1','0'],['0','1']])
})
test('formula precedence and safe expressions',()=>{
  assert.equal(parse('-x^2+a')(3,2),-7)
  assert.equal(parse('2^3^2')(0,0),512)
  assert.equal(parse('a*sin(pi/2)+log(10)')(0,2),3)
  for(const bad of ['alert(1)','x;globalThis','x.constructor','x x','((x)','Math.sin(x)','__proto__']) assert.throws(()=>parse(bad))
  assert.throws(()=>validate({type:'matrix',rows:[[1],[1,2]]}))
  assert.throws(()=>validate({type:'curve',range:0,expr:'1'}))
  assert.throws(()=>validate({type:'html'}))
})
test('streamed model output, search citations, file ID, no private reasoning in history',async t=>{
  const mock=[
    {type:'content_block_start',index:0,content_block:{type:'thinking'}},
    {type:'content_block_delta',index:0,delta:{type:'thinking_delta',thinking:'PRIVATE'}},
    {type:'content_block_start',index:1,content_block:{type:'server_tool_use',name:'deepseek_web_search'}},
    {type:'content_block_start',index:2,content_block:{type:'text',text:''}},
    {type:'content_block_delta',index:2,delta:{type:'text_delta',text:'正弦曲线'}},
    {type:'content_block_delta',index:2,delta:{type:'citations_delta',citation:{title:'资料',url:'https://example.org/'}}},
    {type:'message_stop'}
  ].map(e=>'data: '+JSON.stringify(e)+'\r\n\r\n').join('')
  let body
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    if(url.endsWith('/files')) {
      assert.equal(opts.body.get('purpose'),'rich_layout_recognition')
      return Response.json({id:'file-test'})
    }
    body=JSON.parse(opts.body)
    const bytes=new TextEncoder().encode(mock)
    return new Response(new ReadableStream({start(c){for(let i=0;i<bytes.length;i+=7)c.enqueue(bytes.slice(i,i+7));c.close()}}))
  })
  const result=await ask({history:[],question:'说明',file:{name:'a.pdf',data:'YQ=='},visual:'a=3',think:true,web:true,memory:'简短',notify:()=>{},key:'fake'})
  assert.match(body.system,/简短/)
  assert.equal(body.tools.length,2)
  assert.equal(body.messages[0].content[0].source.file_id,'file-test')
  assert.match(body.messages[0].content[1].text,/a=3/)
  assert.equal(result[1].text,'正弦曲线')
  assert.equal(result[1].sources.length,1)
  assert.ok(!JSON.stringify(result).includes('PRIVATE'))
})
test('refuse public origin without credentials',()=>{
  assert.throws(()=>create({origin:'https://test.example'}))
})
