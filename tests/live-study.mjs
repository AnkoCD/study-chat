import {ask,summarizeStudy} from '../deepseek.mjs'
import {parsePractice} from '../src/practice.mjs'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
const key=readFileSync('key.txt','utf8').trim()
mkdirSync('checks',{recursive:true})
const cases={
  cards:'给我出5张线性相关性的基础 flashcard',
  exam:'请给我出一套线性代数练习题，3道基础判断题、两道计算大题，每道大题给解析。',
  first:'为什么两个向量的线性组合可以是零？用 (1,2) 和 (2,4) 举例，100字以内。',
  follow:'如果我把第二个向量换成 (2,1) 会怎样？100字以内。'
}
let history=[]
for(const id of process.argv.slice(2)){
  if(id==='memory'){
    console.log('memory',await summarizeStudy(key,'提问 我正在复习线性相关，但还不会用秩判断。希望再多看反例。\n回答 比较矩阵的秩与列数即可。'))
    continue
  }
  const question=cases[id]
  if(!question)throw Error('unknown')
  const pair=await ask({key,question,history:id==='follow'?history:[],effort:'none',notify:()=>{},signal:AbortSignal.timeout(120000)})
  history=pair
  const m=pair[1]
  const {parts,solutions}=parsePractice(m.text)
  console.log(id,m.usage,parts.map(p=>p.items?.length||p.body.slice(0,45)),solutions.map(s=>s.title))
  if(!m.text.includes(key))writeFileSync('checks/study-'+id+'.json',JSON.stringify({id:'study-'+id,title:question,messages:pair}))
}
