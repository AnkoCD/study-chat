import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {ask} from '../deepseek.mjs'
import {segments,usable} from '../src/visuals.mjs'
const key=readFileSync('key.txt','utf8').trim()
const cases={
  saddle:'如何直观理解二元函数 z=x²-y² 在原点的鞍点？100字以内。',
  cross:'已知空间向量 u=(2,0,1)，v=(0,2,1)，叉积与它们张成的平面有何关系？简洁解释。',
  plane:'三维向量 (1,2,0) 和 (0,1,2) 的线性组合为什么在一个平面内？简短说明。',
  diff:'求导 x^3+sin(x)，请只用文字和公式，简短说明。',
  rank:'如何求矩阵 [[1,2,3],[2,4,6],[0,1,0]] 的秩？请简短讲解。',
  integral:'求 x^2 的不定积分，只用文字和公式，简洁回答。'
}
mkdirSync('checks',{recursive:true})
for(const name of process.argv.slice(2)){
  const question=cases[name]
  if(!question)throw Error('unknown case')
  const stages=[]
  const messages=await ask({key,history:[],question,checkMath:!['cross','plane','saddle'].includes(name),think:false,signal:AbortSignal.timeout(95000),notify:e=>{if(e.stage)stages.push(e.stage)}})
  const m=messages[1]
  if(m.text.includes(key))throw Error('unexpected')
  console.log(name,m.usage,stages,segments(m.text).filter(usable).map(p=>p.body.slice(0,90)),m.check,m.text.slice(0,70))
  writeFileSync('checks/canvas-'+name+'.json',JSON.stringify({id:'canvas-'+name,title:question,messages}))
}
