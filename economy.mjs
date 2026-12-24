// Only request metadata and aggregate counts are stored here. No prompts or keys.
export function autoEffort(q,{file,history=[]}={}){
  const hard=/严格证明|完整证明|竞赛|综合题|复杂推导|多种解法|严谨推导|证明题|难题|详细推导|反证法|必要充分|充要条件|深度分析|证明|推导|论证|求解|特征值|积分|递推|微分方程|求秩|求逆|验算|纠错|debug|derive|prove/i
  if(file||hard.test(q)||q.length>420)return 'high'
  if(q.length<140&&/翻译|润色|改写|只给|简短|一句话|^你好|^谢谢|^[-+*/\d.×÷ ()=？?]+$/.test(q))return 'none'
  if(q.length<50&&/继续|这里|上一步|为什么|上一题/.test(q)&&history.at(-1)?.effort==='high')return 'high'
  return 'low'
}
const china=t=>new Date(t+8*3600000)
const dateKey=t=>china(t).toISOString().slice(0,10)
export function estimate({input=0,hit=0,output=0},time){
  const d=china(time),h=d.getUTCHours(),weekday=d.getUTCDay()
  const peak=weekday>0&&weekday<6&&(h>=9&&h<12||h>=14&&h<18)
  const unit=(peak?2:1)/1e6
  return {cost:(Math.max(0,input-hit)+.02*hit+4*output)*unit,saved:hit*.98*unit}
}
export function ledger(db){
  db.exec(`CREATE TABLE IF NOT EXISTS expenses(
    id INTEGER PRIMARY KEY, stamp INTEGER, day TEXT, kind TEXT, calls INTEGER, input INTEGER,
    hit INTEGER, output INTEGER, cost REAL, saved REAL, incomplete INTEGER);
    CREATE INDEX IF NOT EXISTS expense_day ON expenses(day);
    CREATE TABLE IF NOT EXISTS expense_init (id INTEGER PRIMARY KEY)`)
  const insert=db.prepare('INSERT INTO expenses VALUES(NULL,?,?,?,?,?,?,?,?,?,?)')
  function record(kind,u={},stamp=Date.now()){
    const {cost,saved}=estimate(u,stamp)
    insert.run(stamp,dateKey(stamp),kind,u.calls??1,u.input||0,u.hit||0,u.output||0,cost,saved,
      +(!!u.interrupted||!u.local&&(!Number.isFinite(u.input)||!Number.isFinite(u.output))))
  }
  if(!db.prepare('SELECT id FROM expense_init').get()){
    db.exec('BEGIN IMMEDIATE')
    try{
      if(db.prepare('INSERT OR IGNORE INTO expense_init VALUES(1)').run().changes){
        for(const row of db.prepare('SELECT updated,body FROM history').iterate()){
          for(const m of JSON.parse(row.body)){
            if(m.usage&&!m.example)record(m.usage.local?'复用':'历史',m.usage,m.completed||row.updated)
          }
        }
      }
      db.exec('COMMIT')
    }catch(e){db.exec('ROLLBACK');throw e}
  }
  function report(){
    const today=dateKey(Date.now())
    const stats=`sum(input) AS input,sum(output) AS output,sum(hit) AS hit,sum(calls) AS calls,
      sum(cost) AS cost,sum(saved) AS saved,sum(incomplete) AS incomplete,count(*) AS n`
    const rows=db.prepare('SELECT day,kind,'+stats+' FROM expenses GROUP BY day,kind ORDER BY day DESC').all()
    return {today,week:dateKey(Date.now()-6*86400000),month:today.slice(0,7),rows}
  }
  return {record,report}
}
