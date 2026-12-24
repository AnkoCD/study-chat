import engine from '@jitl/quickjs-singlefile-browser-release-sync'
import {newQuickJSWASMModuleFromVariant} from 'quickjs-emscripten-core'
import {parseMarkup} from './markup.mjs'

const ready=newQuickJSWASMModuleFromVariant(engine)
async function draw(code,values) {
  const wasm=await ready
  const runtime=wasm.newRuntime()
  runtime.setMemoryLimit(6*1024*1024)
  runtime.setMaxStackSize(256*1024)
  const deadline=performance.now()+80
  runtime.setInterruptHandler(()=>performance.now()>deadline)
  const vm=runtime.newContext()
  try {
    const result=vm.evalCode('"use strict";\n'+code+'\n;render('+JSON.stringify(values)+')','diagram.js',{type:'global'})
    if(result.error) {
      result.error.dispose()
      throw Error('invalid')
    }
    try {
      if(vm.typeof(result.value)!=='string') throw Error('type')
      return parseMarkup(vm.getString(result.value))
    } finally {result.value.dispose()}
  } finally {vm.dispose();runtime.dispose()}
}
self.onmessage=async({data})=>{
  try { self.postMessage({tree:await draw(data.code,data.values)}) }
  catch { self.postMessage({failed:true}) }
}
