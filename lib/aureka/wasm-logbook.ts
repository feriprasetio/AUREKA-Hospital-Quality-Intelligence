import {parseBulkValidationPreview,type LogbookEvidenceBatch,type BulkValidationPreview} from './bulk-validation.ts'
type Exports={memory:WebAssembly.Memory;alloc_f64:(len:number)=>number;free_f64:(ptr:number,len:number)=>void;preview_logbook:(ptr:number,len:number)=>number}
const states=['validated','not_ready','record_review_required','missing_record_date','inactive_room','response_pending','profile_mismatch','source_warning','missing_response_evidence','eligible'] as const
export function createWasmLogbookPreview(exports:WebAssembly.Exports):(input:LogbookEvidenceBatch)=>BulkValidationPreview{
  const e=exports as unknown as Exports
  if(!(e.memory instanceof WebAssembly.Memory)||typeof e.alloc_f64!=='function'||typeof e.free_f64!=='function'||typeof e.preview_logbook!=='function')throw Error('Invalid logbook Wasm ABI')
  return input=>{
    if(!input.records.length)return {year:input.year,room_id:input.room_id,total:0,eligible:0,validated:0,states:[]}
    const len=input.records.length*10
    if(len>1_000_000)throw Error('Logbook preview exceeds bounded allocation')
    const ptr=e.alloc_f64(len)
    if(!ptr)throw Error('Logbook preview allocation unavailable')
    try{
      const data=new Float64Array(e.memory.buffer,ptr,len)
      let offset=0
      for(const r of input.records){
        data.set([r.status==='archived'?0:r.status==='validated'?1:r.status==='ready'?2:3,Number(r.archived),Number(r.review_required!==false),Number(r.has_record_date),Number(r.active_room),Number(r.response_pending),Number(r.profile_mismatch),Number(r.source_warning),Number(r.has_response_evidence),Number(r.verified_provider_day)],offset)
        offset+=10
      }
      if(e.preview_logbook(ptr,len)!==1)throw Error('Logbook kernel failed')
      const counts=new Float64Array(e.memory.buffer,ptr,10)
      const total=Array.from(counts).reduce((sum,count)=>sum+count,0)
      if(total>input.records.length)throw Error('Invalid preview counts')
      const result={year:input.year,room_id:input.room_id,total,eligible:counts[9],validated:counts[0],states:states.map((state,i)=>({state,count:counts[i]})).filter(r=>r.count!==0).sort((a,b)=>a.state<b.state?-1:a.state>b.state?1:0)}
      return parseBulkValidationPreview(result,input.year,input.room_id)
    }finally{e.free_f64(ptr,len)}
  }
}
