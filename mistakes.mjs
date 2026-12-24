import {parsePractice} from './src/practice.mjs'

const gaps=[1,3,7,15,30,60]
const day=(time,plus=0)=>new Date(time+8*3600000+plus*86400000).toISOString().slice(0,10)
export function mistakeBook(db,get,now=Date.now){
  db.exec(`CREATE TABLE IF NOT EXISTS attempts(key TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS mistakes(id INTEGER PRIMARY KEY,question TEXT UNIQUE,answer INTEGER,why TEXT,
    source TEXT,title TEXT,misses INTEGER,mastered INTEGER,stamp INTEGER)`)
  const fields=db.prepare('PRAGMA table_info(mistakes)').all()
  if(!fields.some(f=>f.name==='due'))db.exec(`BEGIN;
    ALTER TABLE mistakes ADD COLUMN due TEXT;
    ALTER TABLE mistakes ADD COLUMN level INTEGER NOT NULL DEFAULT 0;
    UPDATE mistakes SET due=date(stamp/1000,'unixepoch','+8 hours','+1 day');
    COMMIT;`)
  const list=()=>db.prepare('SELECT *,due<=? AS ready FROM mistakes ORDER BY due ASC,stamp DESC,id DESC').all(day(now()))
  const count=()=>db.prepare('SELECT count(*) AS n FROM mistakes WHERE due<=?').get(day(now())).n
  const add=db.prepare(`INSERT INTO mistakes(question,answer,why,source,title,misses,mastered,stamp,due)
    VALUES(?,?,?,?,?,1,0,?,?) ON CONFLICT(question) DO UPDATE SET misses=misses+1,stamp=excluded.stamp,level=0,due=excluded.due,
    mastered=0,answer=excluded.answer,why=excluded.why,source=excluded.source,title=excluded.title`)
  function edit({op,id,storage,picks,attempt,value}){
    if(op==='submit'){
      const match=/^study\.attempt\.([\w-]{1,80})\.(\d+)\.(\d+)$/.exec(storage)
      if(!match||typeof attempt!=='string'||attempt.length>100||!attempt)throw Error('答题记录无效')
      const [,chat,index,part]=match
      const c=get(chat),m=c?.messages[index]
      const parsed=m?.practice&&parsePractice(m.text)
      const items=(m?.practice==='cards'?parsed.parts.filter(p=>p.type==='quiz'):parsed?.parts)?.[part]?.items
      if(!items||!Array.isArray(picks)||items.length!==picks.length||picks.some(p=>typeof p!=='boolean'))throw Error('找不到原练习')
      db.exec('BEGIN IMMEDIATE')
      try{
        const fresh=db.prepare('INSERT OR IGNORE INTO attempts VALUES(?)').run(storage+':'+attempt).changes
        if(fresh)items.forEach((item,i)=>{
          if(item.answer!==picks[i]){const time=now();add.run(item.question,+item.answer,item.why,chat,c.title,time,day(time,1))}
        })
        db.exec('COMMIT')
      }catch(e){db.exec('ROLLBACK');throw e}
      return {saved:true,due:count()}
    }
    if(!Number.isInteger(id)||typeof value!=='boolean'||!['retry','master'].includes(op))throw Error('错题操作无效')
    const row=db.prepare('SELECT * FROM mistakes WHERE id=?').get(id)
    if(!row)throw Error('找不到这道错题')
    const time=now()
    if(op==='master')db.prepare('UPDATE mistakes SET mastered=?,level=0,due=? WHERE id=?').run(+value,day(time,value?1:0),id)
    else{
      const pass=row.answer===+value
      const advance=row.due<=day(time)
      const level=pass?Math.min(row.level+Number(advance),gaps.length-1):0
      const due=pass&&!advance?row.due:day(time,gaps[level])
      db.prepare('UPDATE mistakes SET misses=misses+?,mastered=?,stamp=?,level=?,due=? WHERE id=?')
        .run(+!pass,+pass,time,level,due,id)
    }
    return list()
  }
  return {list,edit,count}
}
