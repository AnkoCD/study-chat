export const mul=(a,n)=>a.map(x=>x*n)
export const plus=(a,b)=>a.map((x,i)=>x+b[i])
export const cross=([a,b,c],[d,e,f])=>[b*f-c*e,c*d-a*f,a*e-b*d]
export const norm=a=>Math.hypot(...a)
export const unit=a=>norm(a)>0?mul(a,1/norm(a)):[0,0,0]
export function project([x,y,z],yaw,pitch,scale){
  const d=x*Math.sin(yaw)+y*Math.cos(yaw)
  return [280+scale*(x*Math.cos(yaw)-y*Math.sin(yaw)),177-scale*(z*Math.cos(pitch)+d*Math.sin(pitch))]
}
