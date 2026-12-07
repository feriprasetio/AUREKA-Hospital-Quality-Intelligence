import test from 'node:test'
import assert from 'node:assert/strict'
import { computeQualityInWorker } from '../lib/aureka/browser-quality-computation.ts'
import { computeQualityResults } from '../lib/aureka/quality-computation.ts'
const request={profiles:[{id:'synthetic',room_id:1,code:'1.1',measurement_grain:'daily_metric'}],rows:[{room_id:1,record_date:'2026-01-01',status:'validated',core_data:{indicator_values:{'1.1':{numerator:1,denominator:1}}}}],year:2026,formal:true}
test('worker results keep original profile identity; navigation terminates pending work; unavailable worker uses identical JS',async()=>{
 const saved=globalThis.Worker
 let worker,mode='result'
 class MockWorker {
   constructor(url){this.url=url;this.terminations=0;worker=this}
   postMessage(value){
     if(mode==='pending')return
     queueMicrotask(()=>this.onmessage({data:mode==='unavailable'?{kind:'unavailable'}:mode==='failed'?{kind:'error'}:{kind:'result',data:structuredClone(computeQualityResults(value))}}))
   }
   terminate(){this.terminations++}
 }
 try{
   globalThis.Worker=MockWorker
   const result=await computeQualityInWorker(request,new AbortController().signal)
   assert.deepEqual(result,computeQualityResults(request))
   assert.equal(result.operational[0].profile,request.profiles[0])
   assert.equal(worker.terminations,1)
   mode='pending'
   const controller=new AbortController()
   const pending=computeQualityInWorker(request,controller.signal)
   controller.abort()
   await assert.rejects(pending,/dibatalkan/)
   assert.equal(worker.terminations,1)
   for (const fallbackMode of ['unavailable','failed']) {
     mode=fallbackMode
     assert.deepEqual(await computeQualityInWorker(request,new AbortController().signal),computeQualityResults(request))
     assert.equal(worker.terminations,1)
   }
 }finally{if(saved===undefined)delete globalThis.Worker;else globalThis.Worker=saved}
})
