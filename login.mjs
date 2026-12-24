import {timingSafeEqual} from 'node:crypto'
import {isIP} from 'node:net'

const challenge='Basic realm="Study", charset="UTF-8"'
export const lockTime=30*60000
function canonical(ip){
  if(isIP(ip)===4)return ip
  if(isIP(ip)!==6||ip.includes('%'))return ''
  const normalized=new URL('http://['+ip+']/').hostname.slice(1,-1)
  const mapped=/^::ffff:([a-f0-9]+):([a-f0-9]+)$/.exec(normalized)
  if(!mapped)return normalized
  return mapped.slice(1).flatMap(x=>[parseInt(x,16)>>8,parseInt(x,16)&255]).join('.')
}
export function login(db,{password,origin,now=Date.now}){
  if(!password)return (req,res,next)=>next()
  const expected=Buffer.from('Basic '+Buffer.from('study:'+password).toString('base64'))
  db.exec('CREATE TABLE IF NOT EXISTS login_attempts(ip TEXT PRIMARY KEY, failures INTEGER NOT NULL, until_ms INTEGER NOT NULL)')
  const status=db.prepare('SELECT * FROM login_attempts WHERE ip=?')
  const clear=db.prepare('DELETE FROM login_attempts WHERE ip=?')
  const save=db.prepare('INSERT OR REPLACE INTO login_attempts VALUES(?,?,?)')
  const expire=db.prepare('DELETE FROM login_attempts WHERE until_ms>0 AND until_ms<=?')
  let cleanup=0
  return (req,res,next)=>{
    const peer=canonical(req.socket.remoteAddress)
    // PUBLIC_ORIGIN only accepts a loopback proxy that overwrites X-Real-IP.
    const ip=origin?(['127.0.0.1','::1'].includes(peer)&&canonical(req.get('X-Real-IP'))):peer
    if(!ip)return res.sendStatus(403)
    const time=now()
    if(time>=cleanup){expire.run(time);cleanup=time+60000}
    const state=status.get(ip)
    const locked=until=>res.set('Retry-After',String(Math.ceil((until-time)/1000))).status(429)
      .type('text/plain').send('登录失败次数过多。请在 '+Math.ceil((until-time)/60000)+' 分钟后重试。')
    if(state?.until_ms>time)return locked(state.until_ms)
    const header=req.get('authorization')
    const supplied=Buffer.from(header||'')
    if(supplied.length===expected.length&&timingSafeEqual(supplied,expected)){
      if(state)clear.run(ip)
      return next()
    }
    if(header){
      const failures=(state?.until_ms?0:state?.failures||0)+1
      const until=failures>=5?time+lockTime:0
      save.run(ip,failures,until)
      if(until)return locked(until)
    }
    return res.set('WWW-Authenticate',challenge).sendStatus(401)
  }
}
