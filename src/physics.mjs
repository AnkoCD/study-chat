const rad=Math.PI/180
export function sliderPosition({angle,radius,length}) {
  const t=angle*rad
  const x=radius*Math.cos(t),y=radius*Math.sin(t)
  const pos=x+Math.sqrt(length*length-y*y)
  return {x,y,pos}
}
export function snell({angle,n1,n2}) {
  const sin=n1/n2*Math.sin(angle*rad)
  return {
    critical:n1>n2?Math.asin(n2/n1)/rad:null,
    refracted:sin>1+1e-12?null:Math.asin(Math.min(1,sin))/rad
  }
}
