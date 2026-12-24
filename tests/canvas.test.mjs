import test from 'node:test'
import assert from 'node:assert/strict'
import {verify,splitCheck} from '../verify.mjs'
import {account} from '../deepseek.mjs'
import {cross,project} from '../src/space.mjs'
import {validate} from '../src/math.mjs'
import {guidance,decide} from '../visual-plan.mjs'

test('3D schema, projection and opt out',()=>{
  const u=[2,0,1],v=[0,2,1]
  assert.deepEqual(cross(u,v),[-2,-2,4])
  assert.deepEqual(project([0,0,0],0,0,1),[280,177])
  assert.throws(()=>validate({type:'space',u,v:[Infinity,0,0]}))
  assert.equal(validate({type:'surface',expr:'x^2-y^2'}).fn(2,3),-5)
  assert.throws(()=>validate({type:'surface',expr:'window.x'}))
  assert.equal(decide('空间向量怎么理解？不要画图'),'text')
  assert.match(guidance('include','','空间向量怎么理解'),/"space"/)
})
test('usage counts cached and fresh tokens across rounds',()=>{
  const total={}
  account(total,{input_tokens:20,cache_read_input_tokens:100,output_tokens:11})
  account(total,{input_tokens:10,output_tokens:10})
  assert.deepEqual(total,{input:130,output:21,hit:100})
})
test('verification protocol and isolated exact math',async()=>{
  const spec={op:'det',expr:'[[1,2],[3,4]]',expected:'-2'}
  const t=splitCheck('答案\n\n```verify\n'+JSON.stringify(spec)+'\n```')
  assert.equal(t.clean,'答案')
  assert.deepEqual(t.spec,spec)
  assert.equal((await verify(spec)).state,'match')
  assert.equal((await verify(spec)).cached,true)
  const wrong=await verify({op:'rank',expr:'[[1,2],[2,4]]',expected:'2'})
  assert.equal(wrong.state,'mismatch')
  assert.equal(wrong.result,'1')
  await assert.rejects(verify({op:'diff',expr:'x.__class__',expected:'0'}))
})
