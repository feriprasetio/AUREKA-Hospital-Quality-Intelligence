import type {RealcostReconciler} from './realcost-engine.ts'
type Exports={memory:WebAssembly.Memory;alloc_f64:(len:number)=>number;free_f64:(ptr:number,len:number)=>void;reconcile_realcost:(ptr:number,len:number)=>number}
export function createWasmRealcostReconciler(exports:WebAssembly.Exports):RealcostReconciler{
  const e=exports as unknown as Exports
  if(!(e.memory instanceof WebAssembly.Memory)||typeof e.alloc_f64!=='function'||typeof e.free_f64!=='function'||typeof e.reconcile_realcost!=='function')throw Error('Invalid Realcost Wasm ABI')
  return values=>{
    if(values.length<42||values.length%42!==0||values.length>1_000_000)throw Error('Invalid Realcost batch')
    const ptr=e.alloc_f64(values.length)
    if(!ptr)throw Error('Realcost allocation unavailable')
    try{
      new Float64Array(e.memory.buffer,ptr,values.length).set(values)
      if(e.reconcile_realcost(ptr,values.length)!==1)throw Error('Realcost kernel failed')
      const out=new Float64Array(e.memory.buffer,ptr,5)
      return {component_total_mismatch_count:out[0],component_total_mismatch_amount:out[1],c2_billing_group_mismatch_count:out[2],c2_total_tarif_mismatch_count:out[3],total_tarif_vs_package_mismatch_count:out[4]}
    }finally{e.free_f64(ptr,values.length)}
  }
}
