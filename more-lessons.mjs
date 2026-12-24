function lesson(id,title,question,intro,figure,summary){
  const block=typeof figure==='string'?'```interactive\n'+figure:'```study\n'+JSON.stringify(figure)
  return {id,title,messages:[{role:'user',text:question},{role:'assistant',text:intro+'\n\n'+block+'\n```\n\n'+summary}]}
}

function render(p){
  const x=320-44*p.arm
  const left=p.arm*p.force,right=120
  const result=left===right?'恰好平衡':left>right?'左侧下沉':'右侧下沉'
  function arrow(cx,len,color,name){
    return '<g transform="translate('+cx+' 143)" fill="'+color+'">'+
      '<path d="M0 -'+len+'V-11" stroke="'+color+'" stroke-width="4" stroke-linecap="round"/>'+
      '<polygon points="-7,-14 7,-14 0,0"/>'+
      '<text y="'+(-len-14)+'" text-anchor="middle" font-size="19">'+name+'</text></g>'
  }
  function dim(start,end,label,color){
    return '<path d="M'+start+' 208H'+end+'m0 -6v12M'+start+' 202v12" stroke="'+color+'" stroke-width="2"/>'+
      '<text x="'+(start+end)/2+'" y="235" fill="'+color+'" font-size="18" text-anchor="middle">'+label+'</text>'
  }
  const blue=p.dark?'#8bbaff':'#3168df',orange=p.dark?'#ffbb6c':'#c76311'
  return '<svg viewBox="0 0 640 265"><rect x="38" y="146" width="564" height="10" rx="5" fill="#8494aa"/>'+
    '<polygon points="320,155 294,190 346,190" fill="#8494aa"/><circle cx="320" cy="151" r="6" fill="currentColor"/>'+
    arrow(x,18+p.force,blue,p.force+' N')+arrow(452,58,orange,'40 N')+
    dim(x,320,p.arm+' m',blue)+dim(320,452,'3 m',orange)+'</svg>'+
    '<p>左力矩 '+left+' N·m　｜　右力矩 120 N·m　｜　<strong>'+result+'</strong></p>'
}
const program=JSON.stringify({title:'杠杆两侧的力矩',controls:[
  {key:'force',label:'左侧作用力',value:30,min:5,max:80,step:5,unit:' N'},
  {key:'arm',label:'左侧力臂',value:4,min:1,max:6,step:0.5,unit:' m'}
]})+'\n'+render.toString().replace(/^function\s+\w+\(/,'function render(')

export const moreLessons=[
  lesson('crank','曲柄怎样带动滑块','为什么曲柄一直在转，滑块到两端却会停一下？',
    '## 圆周运动怎样变成直线运动？\n\n蓝色曲柄绕轴心转动，橙色连杆推动绿色滑块沿导轨移动。点播放，观察转角接近 $0°$ 和 $180°$ 时滑块的位置变化。',
    {type:'crank',angle:45,radius:30,length:100},
    '曲柄和连杆共线时，滑块到达止点，**瞬时速度为零**。曲柄继续转，滑块立刻换向。试着增大曲柄半径 $r$，你会看到行程始终等于 $2r$。'),
  lesson('light','光为什么会全反射','光从水中射向空气，为什么角度大了就出不去？',
    '## 折射光越来越靠近水面\n\n角度从虚线法线开始量。把入射角从 $30°$ 逐渐调到 $50°$，观察蓝色折射光怎样消失。',
    {type:'refraction',angle:36,n1:1.33,n2:1},
    '折射定律给出 $n_1\\sin\\theta_1=n_2\\sin\\theta_2$。当 $n_1>n_2$ 且入射角超过 $\\arcsin(n_2/n_1)$ 时，不再有向上传播的折射光。这里用射线表示传播方向，不表示光强。'),
  lesson('lever','杠杆为什么能省力','为什么离支点远一点，用更小的力也能撬动物体？',
    '## 起作用的是力矩\n\n保持杠杆水平，比较两边即将转动的趋势。把左侧力臂从 4 米调到 6 米，再把左侧作用力减到 20 牛，观察两边的力矩。',program,
    '当作用力垂直于杠杆时，力矩大小等于力乘力臂。右边是 $40×3=120$ 牛·米，左边只需 $20×6=120$ 牛·米就能平衡。')
]
