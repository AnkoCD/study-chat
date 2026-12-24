import {randomUUID} from 'node:crypto'
import {fork} from 'node:child_process'
import {parse} from 'yaml'

const presets=[
  ['tutor','循序讲解','从直觉到推导','先用一句话给出直观解释，再以一个具体例子逐步推导。标注易错点，最后出一道检验理解的小题，不直接公布练习答案。'],
  ['hint','只给提示','陪你独立解题','每轮只给一个关键提示和一个引导问题。除非用户明确要求完整解法，否则不要给最终结果。'],
  ['review','错题复盘','定位错误并变式练习','先指出用户解法中第一个出现问题的步骤，解释原因，给出更正，再提供一道改变条件的变式题。没有解题过程时先询问。']
]
const requireText=(v,max)=>{
  if(typeof v!=='string'||!v.trim()||v.length>max)throw Error('内容为空或过长')
  return v.trim()
}
export function skillFromMarkdown(markdown){
  const m=/^---\r?\n([\s\S]*?)\r?\n---\s*\n([\s\S]+)$/.exec(markdown.trim())
  if(!m) throw Error('SKILL.md 需包含 name 和 description 配置头')
  let config
  try{config=parse(m[1],{maxAliasCount:0})}catch{throw Error('技能配置格式错误')}
  return {name:requireText(config?.name,60),description:requireText(config?.description,1024),body:requireText(m[2],12000)}
}

function extract(file){
  if(!file||typeof file.data!=='string'||file.data.length>11200000||!/\.(md|txt|csv|pdf|pptx|docx)$/i.test(file.name))throw Error('请选择 8 MB 以内的文档')
  return new Promise((resolve,reject)=>{
    const w=fork(new URL('./parse-doc.mjs',import.meta.url),[],{execArgv:['--max-old-space-size=256'],windowsHide:true,env:{SystemRoot:process.env.SystemRoot},stdio:['ignore','ignore','ignore','ipc']})
    const timer=setTimeout(()=>{w.kill();reject(Error('文档解析超时，请拆分后再试'))},25000)
    w.once('error',()=>reject(Error('文档解析失败，请检查文件格式')))
    w.once('exit',()=>{clearTimeout(timer);reject(Error('无法解析文档'))})
    w.once('message',({body,error})=>{
      clearTimeout(timer)
      if(error)reject(Error(error))
      else resolve(body)
    })
    w.send(file)
  })
}
function terms(query){
  const tokens=new Set()
  const q=query.toLowerCase().replace(/请问|帮我|什么|如何|为什么|根据|资料|文档|里面|解释|一下|这个|一下|内容|知识库|多少|关于|讲解|中的/g,' ')
  for(const word of q.match(/[\p{Script=Han}]+|[a-z0-9]+/gu)||[]){
    if(/^[a-z0-9]/.test(word)||word.length===1){
      if(!/^[的是了请我有和在吗呢与及中为用到]|^(is|the|of|a|in|to|as)$/.test(word))tokens.add(word)
    }else for(let i=0;i<word.length-1;i++)tokens.add(word.slice(i,i+2))
    if(tokens.size>100)break
  }
  return [...tokens].slice(0,100)
}

export function library(db){
  db.exec(`CREATE TABLE IF NOT EXISTS resources(id TEXT PRIMARY KEY,name TEXT,body TEXT,active INTEGER,created INTEGER);
    CREATE TABLE IF NOT EXISTS passages(doc TEXT,idx INTEGER,body TEXT,PRIMARY KEY(doc,idx));
    CREATE TABLE IF NOT EXISTS skills(id TEXT PRIMARY KEY,name TEXT,description TEXT,body TEXT,active INTEGER);`)
  for(const p of presets)db.prepare('INSERT OR IGNORE INTO skills VALUES(?,?,?,?,1)').run(...p)
  const list=()=>({
    docs:db.prepare('SELECT id,name,active,length(body) size FROM resources ORDER BY created DESC').all(),
    skills:db.prepare('SELECT * FROM skills ORDER BY rowid').all()
  })
  function add(name,body){
    const title=requireText(name,160)
    const text=requireText(body,1000000).replaceAll('\0','').replace(/\r/g,'')
    const id=randomUUID()
    db.exec('BEGIN')
    try{
      db.prepare('INSERT INTO resources VALUES(?,?,?,1,?)').run(id,title,text,Date.now())
      const insert=db.prepare('INSERT INTO passages VALUES(?,?,?)')
      for(let i=0;i<text.length;i+=660)insert.run(id,i/660+1,text.slice(i,i+780))
      db.exec('COMMIT')
    }catch(e){db.exec('ROLLBACK');throw e}
    return id
  }
  function find(query,doc){
    const tokens=terms(query)
    if(!tokens.length&&!doc)return []
    const matches=[]
    const rows=db.prepare('SELECT doc,idx,p.body,r.name FROM passages p JOIN resources r ON p.doc=r.id WHERE active=1 AND (? IS NULL OR doc=?)').iterate(doc||null,doc||null)
    for(const r of rows){
      const value=r.body.toLowerCase(),name=r.name.toLowerCase()
      let score=0
      for(const token of tokens){
        const n=token.length===1?0.35:1
        if(name.includes(token))score+=n*1.6
        const at=value.indexOf(token)
        if(at>=0)score+=n*(value.indexOf(token,at+token.length)>=0?1.4:1)
      }
      if(doc||score>=Math.min(2,Math.max(0.3,tokens.length/4)))matches.push({...r,score})
    }
    return matches.sort((a,b)=>b.score-a.score).slice(0,5)
  }
  function context({question,knowledge,skill}){
    const hit=skill&&db.prepare('SELECT * FROM skills WHERE active=1 AND id=?').get(skill)
    if(skill&&!hit)throw Error('所选技能已停用，请重新选择')
    if(knowledge&&knowledge!=='off'&&knowledge!=='auto'&&!db.prepare('SELECT id FROM resources WHERE active=1 AND id=?').get(knowledge))throw Error('所选资料已归档，请重新选择')
    const references=knowledge==='off'?[]:find(question,knowledge==='auto'?null:knowledge)
    return {skill:hit?.name,skillText:hit?.body||'',references}
  }
  async function edit(data){
    const {op,id}=data
    if(op==='add'){
      add(data.file?.name||data.name,data.file?await extract(data.file):data.body)
    }else if(op==='save'){
      const record=data.markdown?skillFromMarkdown(requireText(data.markdown,16000)):data
      const args=[requireText(record.name,60),requireText(record.description,1024),requireText(record.body,12000)]
      if(id)db.prepare('UPDATE skills SET name=?,description=?,body=? WHERE id=?').run(...args,id)
      else db.prepare('INSERT INTO skills VALUES(?,?,?,?,1)').run(randomUUID(),...args)
    }else if(op==='toggleDoc'||op==='toggleSkill'){
      const table=op==='toggleDoc'?'resources':'skills'
      db.prepare('UPDATE '+table+' SET active=1-active WHERE id=?').run(id)
    }else throw Error('操作无效')
    return list()
  }
  return {list,add,edit,context,find}
}
