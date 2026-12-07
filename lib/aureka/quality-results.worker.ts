import {computeQualityResults,type QualityComputeRequest,type QualityComputed} from './quality-computation.ts'
import {createWasmObservationSum,jsObservationSum} from './wasm-observation-sum.ts'
import type {ObservationSum} from './quality-results-engine.ts'
type Reply={kind:'result';data:QualityComputed}|{kind:'error';message:string}
const scope=globalThis as unknown as {aurekaWasmAvailable?:boolean;location:Location;onmessage:((event:MessageEvent<QualityComputeRequest>)=>void)|null;postMessage:(reply:Reply)=>void}
async function backend():Promise<ObservationSum>{
  if(!scope.aurekaWasmAvailable || typeof WebAssembly==='undefined')return jsObservationSum
  try{
    const response=await fetch(new URL('./aureka_engine.wasm',scope.location.href))
    if(!response.ok)return jsObservationSum
    const {instance}=await WebAssembly.instantiate(await response.arrayBuffer())
    return createWasmObservationSum(instance.exports)
  }catch{return jsObservationSum}
}
const sum=backend()
scope.onmessage=event=>{
  void sum.then(numeric=>computeQualityResults(event.data,numeric)).then(data=>scope.postMessage({kind:'result',data}),()=>scope.postMessage({kind:'error',message:'Perhitungan indikator tidak dapat diselesaikan.'}))
}
