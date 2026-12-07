import type {ObservationSum} from './quality-results-engine.ts'
type NumericExports={memory:WebAssembly.Memory;alloc_f64:(len:number)=>number;sum_f64:(ptr:number,len:number)=>number;free_f64:(ptr:number,len:number)=>void}
export const jsObservationSum:ObservationSum=values=>values.reduce((sum,value)=>sum+value,0)
/** The Wasm kernel performs the same ordered IEEE-754 addition as JS. Small arrays stay JS. */
export function createWasmObservationSum(exports:WebAssembly.Exports):ObservationSum{
  const e=exports as unknown as NumericExports
  if(!(e.memory instanceof WebAssembly.Memory)||typeof e.alloc_f64!=='function'||typeof e.sum_f64!=='function'||typeof e.free_f64!=='function')throw Error('Invalid numeric Wasm ABI')
  return values=>{
    if(values.length<2048 || values.length>1_000_000)return jsObservationSum(values)
    let ptr=0
    try{
      ptr=e.alloc_f64(values.length)
      if(!ptr)return jsObservationSum(values)
      new Float64Array(e.memory.buffer,ptr,values.length).set(values)
      return e.sum_f64(ptr,values.length)
    }catch{return jsObservationSum(values)}
    finally{if(ptr)e.free_f64(ptr,values.length)}
  }
}
