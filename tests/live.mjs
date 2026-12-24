import {ask} from '../deepseek.mjs'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {segments,usable} from '../src/visuals.mjs'
import {decide} from '../visual-plan.mjs'
const key=readFileSync(process.env.DEEPSEEK_KEY_FILE||'key.txt','utf8').trim()
const examples={
  balance:'一根理想弹簧挂上砝码之后，伸长量和砝码的质量有什么关系？',
  hooke:'一根理想弹簧挂上砝码之后，伸长量和砝码的质量有什么关系？',
  pendulum:'用小角度近似来解释单摆的摆长和周期有什么关系？',
  binary:'在 3,7,11,15,18,23,27,31,35 中二分查找 23，为什么能缩小范围？',
  secant:'在 x=2 处，以 y=x² 解释割线如何变成切线。',
  spring:'一根理想弹簧挂上砝码之后，伸长量和砝码的质量有什么关系？',
  span:'为什么 (1,2) 和 (2,4) 线性相关？怎么找到一组非零系数？',
  reduce:'矩阵 [[2,1,0,4],[0,3,1,1],[0,0,0,0]] 的最大无关列组怎么找？非主元列如何表示？',
  slope:'用 y=x² 解释割线如何变成切线，切点取 x=2。',
  water:'光从玻璃进入空气时为什么会发生全反射？折射率取 1.5 和 1。',
  piston:'发动机的活塞为什么在上下止点速度为零？从曲柄滑块的角度讲讲。',
  swing:'单摆的摆长和周期有什么关系？用小角度近似来解释。',
  search:'用一个有序数组举例说明二分查找是如何缩小搜索范围的。',
  words:'“他在学习物理”用英文怎么说？只给一句翻译。',
  crank:'曲柄滑块机构是怎么把旋转运动转换成往复直线运动的？为什么滑块在两端会停一下？',
  math:'导数的几何意义怎么理解？以 y=x² 为例。',
  text:'请把“我明天去图书馆复习”翻译成英文。',
  light:'为什么从水下看，入射角足够大时光线就再也出不了水面？',
  adhoc:'为什么二分查找比从头一个个找更快？'
}
mkdirSync('checks',{recursive:true})
for(const name of process.argv.slice(2)){
  const question=examples[name]
  if(!question)throw Error('unknown lesson')
  const stages=[]
  try{
    const pair=await ask({key,history:[],question,think:process.env.LIVE_THINK==='1',web:false,signal:AbortSignal.timeout(190000),notify:e=>{if(e.stage)stages.push(e.stage)}})
    const text=pair[1].text
    if(text.includes(key))throw Error('secret in response')
    const figures=segments(text).filter(p=>p.lang).map(p=>[p.lang,usable(p)])
    writeFileSync('checks/live-'+name+'.json',JSON.stringify({id:'live-'+name,title:question,messages:pair},null,2))
    console.log({name,mode:decide(question),stages,figures,length:text.length})
  }catch(e){
    console.log(name,/^(DeepSeek \(|模型响应中断|没有收到完整回答|模型未能回答)/.test(e.message)?e.message:'request failed',stages,e.cause?.code||e.name)
    process.exitCode=1
    break
  }
}
