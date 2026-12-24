import test from 'node:test'
import assert from 'node:assert/strict'
import {decide,inspectAnswer} from '../visual-plan.mjs'
import {parseSpec,segments,usable} from '../src/visuals.mjs'
import {parseMarkup} from '../src/markup.mjs'
import {ask} from '../deepseek.mjs'
import {sliderPosition,snell} from '../src/physics.mjs'
import {period,searchSteps} from '../src/experiments.mjs'
test('binary search comparisons, empty intervals and small-angle period',()=>{
  const a=[3,7,11,15,18,23,27,31,35]
  assert.deepEqual(searchSteps(a,23).map(v=>v.value),[18,27,23])
  for(let t=-1;t<40;t++){
    const steps=searchSteps(a,t)
    assert.equal(steps.at(-1).value===t,a.includes(t))
    assert.ok(steps.length<=4)
    assert.ok(steps.every(({lo,hi,mid})=>lo<=mid&&mid<=hi))
  }
  assert.equal(period(4,9.8),2*period(1,9.8))
  for(const obj of [{type:'spring',k:0},{type:'pendulum',length:-1},{type:'binary',array:[5,3],target:3}]){
    assert.throws(()=>parseSpec('study',JSON.stringify(obj)))
  }
})
import {lessons} from '../lessons.mjs'

const block='```study\n{"type":"curve","expr":"x^2"}\n```'
test('recover untagged or json-fenced figures in place without requesting another drawing',()=>{
  const body='{"type":"vectors","u":[1,2],"v":[2,4]}'
  for(const tag of ['','json','JSON','study']){
    const text='看一张图\n\n```'+tag+'\n'+body+'\n```\n\n先观察'
    const parts=segments(text)
    assert.equal(parts.length,3)
    assert.equal(parts[1].lang,'study')
    assert.equal(parts[1].body,body)
    assert.equal(inspectAnswer(text,'include').retry,false)
    assert.equal(inspectAnswer(text,'include').clean,'看一张图\n\n```study\n'+body+'\n```\n\n先观察')
    assert.equal(segments(text.split(body)[0]+body,true).at(-1).closed,false)
  }
  for(const raw of ['```js\n'+body+'\n```','```\n{"type":"vectors","u":[1],"v":[1]}\n```','```json\n{"type":"vectors","u":[1,2],"v":[2,4],"extra":"sample"}\n```','```\n{"key":123}\n```','```\nfunction render(p){}\n```']){
    assert.deepEqual(segments(raw),[{text:raw}])
  }
})
test('automatic routing without drawing requests and explicit opt-out',()=>{
  assert.equal(decide('讲解线性代数的线性相关性'),'include')
  for(const q of ['导数怎么理解？','曲柄为什么会使滑块往复运动？','为什么单摆的长度会影响周期？','为什么二分查找比从头找更快？'])assert.equal(decide(q),'include')
  for(const q of ['导数怎么理解？不要画图','你好','请把曲柄的英文翻译成中文','请翻译一下这句话','只给答案'])assert.equal(decide(q),'text')
  assert.equal(decide('这个角度为什么是这样？','角度=5'),'follow')
  assert.equal(decide('为什么晴天的天空看起来是蓝色的？'),'auto')
  assert.equal(inspectAnswer('原文\n'+block,'text').clean,'原文')
})
test('all local demos parse, nested Markdown does not run, broken components are rejected',()=>{
  for(const lesson of lessons.filter(l=>l.id!=='practice'))assert.ok(segments(lesson.messages[1].text).some(usable))
  assert.ok(!segments('````md\n'+block+'\n````').some(usable))
  assert.ok(inspectAnswer('第一段\n```study\n{"type":"bad"}\n```\n第二段','auto').retry)
  assert.throws(()=>parseSpec('interactive','{"title":"A","controls":[]}\nfunction render(p){}'))
})
test('diagram markup is restricted and plain math comparison signs are readable',()=>{
  const render=x=>parseMarkup('<svg viewBox="0 0 320 200">'+x+'</svg>')
  for(const tag of ['script','foreignObject','image','iframe','style','use','animate'])assert.throws(()=>render('<'+tag+'/>'))
  assert.throws(()=>render('<path stroke="url(https://example.org/)"/>'))
  const node=render('<text onclick="foo" class="foo" style="width:12">7 < 9 & 5</text>')[0].children[0]
  assert.deepEqual(node.props,{})
  assert.equal(node.children[0],'7 < 9 & 5')
})
test('slider constraints, crank pin distances, stroke and critical angle',()=>{
  const s={radius:30,length:100}
  for(let angle=0;angle<=360;angle++){
    const {x,y,pos}=sliderPosition({...s,angle})
    assert.ok(Math.abs(Math.hypot(pos-x,y)-100)<1e-9)
    assert.ok(pos>=70&&pos<=130)
  }
  assert.equal(sliderPosition({...s,angle:180}).pos,70)
  assert.equal(sliderPosition({...s,angle:0}).pos,130)
  assert.equal(snell({n1:1.33,n2:1,angle:50}).refracted,null)
  assert.ok(snell({n1:1.33,n2:1,angle:48}).refracted>48)
  assert.equal(snell({n1:1,n2:1.33,angle:85}).critical,null)
  assert.throws(()=>parseSpec('study','{"type":"crank","length":12,"radius":14}'))
})
for(const scenario of ['success','error','disabled','unnecessary','invalid']){
  test('single repair request: '+scenario,async t=>{
    let count=0
    const first='正文'+(scenario==='invalid'?'\n```interactive\nbad\n```':'')
    t.mock.method(globalThis,'fetch',async(url,opts)=>{
      count++
      if(count===1) {
        const events=[{type:'content_block_start',index:0,content_block:{type:'text',text:first}},{type:'message_stop'}]
        return new Response(events.map(e=>'data: '+JSON.stringify(e)+'\n').join('\n'))
      }
      const body=JSON.parse(opts.body)
      assert.equal(body.tools,undefined)
      assert.equal(body.stream,false)
      return scenario==='error'?new Response('',{status:429}):Response.json({content:[{type:'text',text:block}]})
    })
    const [,a]=await ask({key:'test',question:scenario==='unnecessary'?'请翻译':'导数的几何意义是什么？',history:[],notify:()=>{},autoRepair:scenario!=='disabled'})
    assert.equal(count,['disabled','unnecessary'].includes(scenario)?1:2)
    assert.equal(a.text,['success','invalid'].includes(scenario)?'正文\n\n'+block:'正文')
  })
}
