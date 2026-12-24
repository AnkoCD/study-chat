import {Server} from '@modelcontextprotocol/sdk/server/index.js'
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js'
import {ListToolsRequestSchema,CallToolRequestSchema} from '@modelcontextprotocol/sdk/types.js'

const server=new Server({name:'study-math',version:'1.0.0'},{capabilities:{tools:{}}})
server.setRequestHandler(ListToolsRequestSchema,async()=>({tools:[
  {name:'statistics',description:'计算一组有限实数的均值、中位数、极值和总体标准差。',
    inputSchema:{type:'object',properties:{values:{type:'array',items:{type:'number'},minItems:1,maxItems:10000}},required:['values'],additionalProperties:false}},
  {name:'convert_length',description:'在毫米、厘米、米、英寸之间换算长度。',
    inputSchema:{type:'object',properties:{value:{type:'number'},unit:{type:'string',enum:['mm','cm','m','in']}},required:['value','unit'],additionalProperties:false}}
]}))
server.setRequestHandler(CallToolRequestSchema,async({params})=>{
  const {values,value,unit}=params.arguments||{}
  let result
  if(params.name==='statistics'&&Array.isArray(values)&&values.length&&values.length<=10000&&values.every(Number.isFinite)){
    const sorted=values.toSorted((a,b)=>a-b),n=values.length,i=Math.floor(n/2)
    const mean=values.reduce((s,v)=>s+v/n,0)
    result={count:n,min:sorted[0],max:sorted[n-1],mean,median:n%2?sorted[i]:(sorted[i-1]+sorted[i])/2,std:Math.sqrt(values.reduce((sum,v)=>sum+(v-mean)**2/n,0))}
  }else if(params.name==='convert_length'&&Number.isFinite(value)&&['mm','cm','m','in'].includes(unit)){
    const mm=value*({mm:1,cm:10,m:1000,in:25.4})[unit]
    result={mm,cm:mm/10,m:mm/1000,in:mm/25.4}
  }else return {isError:true,content:[{type:'text',text:'参数无效'}]}
  return {content:[{type:'text',text:JSON.stringify(result)}]}
})
await server.connect(new StdioServerTransport())
