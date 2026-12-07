export type BulkValidationPreview={year:number;room_id:number|null;total:number;eligible:number;validated:number;states:{state:string;count:number}[]}
const states=['validated','not_ready','record_review_required','missing_record_date','inactive_room','response_pending','profile_mismatch','source_warning','missing_response_evidence','eligible']
const obj=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0
export function parseBulkValidationPreview(v:unknown,year:number,roomId:number|null):BulkValidationPreview{
 if(!obj(v)||v.year!==year||v.room_id!==roomId||!count(v.total)||!count(v.eligible)||!count(v.validated)||!Array.isArray(v.states)||!v.states.every(s=>obj(s)&&typeof s.state==='string'&&states.includes(s.state)&&count(s.count)))throw new Error('Pratinjau validasi tidak sesuai cakupan.')
 const d=v as BulkValidationPreview
 if(new Set(d.states.map(s=>s.state)).size!==d.states.length||d.states.reduce((n,s)=>n+s.count,0)!==d.total||(d.states.find(s=>s.state==='eligible')?.count??0)!==d.eligible||(d.states.find(s=>s.state==='validated')?.count??0)!==d.validated)throw new Error('Jumlah record validasi tidak konsisten.')
 return d
}
export function parseBulkValidationBatch(v:unknown,year:number,roomId:number|null,limit:number){
 if(!obj(v)||v.year!==year||v.room_id!==roomId||!count(v.validated_now)||v.validated_now>limit||!count(v.remaining_eligible))throw new Error('Hasil batch validasi tidak dapat diverifikasi.')
 return {validatedNow:v.validated_now,remainingEligible:v.remaining_eligible}
}

export type ExactPreview={year:number;room_id:number|null;eligible_responses:number;eligible_records:number}
export function parseExactPreview(v:unknown,year:number,roomId:number|null):ExactPreview{
 if(!obj(v)||v.year!==year||v.room_id!==roomId||!count(v.eligible_responses)||!count(v.eligible_records)||v.eligible_records>v.eligible_responses)throw new Error('Pratinjau rekonsiliasi otomatis tidak sesuai sumber.')
 return v as ExactPreview
}
export function parseExactBatch(v:unknown,year:number,roomId:number|null,limit:number){
 if(!obj(v)||v.year!==year||v.room_id!==roomId||!count(v.responses_changed)||!count(v.records_changed)||v.records_changed>limit||v.records_changed>v.responses_changed||!count(v.remaining_responses)||!count(v.remaining_records)||v.remaining_records>v.remaining_responses)throw new Error('Hasil rekonsiliasi otomatis tidak konsisten.')
 return {responses_changed:v.responses_changed,records_changed:v.records_changed,remaining_responses:v.remaining_responses,remaining_records:v.remaining_records}
}


export type FinalizationProgress={phase:'exact'|'validate';responses:number;records:number}
type FinalizationIO={
 exactBatch:(limit:number)=>Promise<unknown>;
 validationPreview:()=>Promise<unknown>;
 validateBatch:(limit:number)=>Promise<unknown>;
 shouldStop:()=>boolean;
 onProgress:(progress:FinalizationProgress)=>void;
}
export async function finalizeEligibleRecords(
 initial:BulkValidationPreview, exact:ExactPreview, io:FinalizationIO,
):Promise<FinalizationProgress>{
 const {year,room_id:roomId}=initial
 const exactForScope=parseExactPreview(exact,year,roomId)
 const progress:FinalizationProgress={phase:'exact',responses:0,records:0}
 const publish=()=>io.onProgress({...progress})
 const maxRounds=Math.ceil(exactForScope.eligible_records/150)+2
 let remaining=exactForScope.eligible_records
 publish()
 for(let round=0;round<maxRounds&&remaining>0&&!io.shouldStop();round++){
  const limit=Math.min(150,remaining)
  const batch=parseExactBatch(await io.exactBatch(limit),year,roomId,limit)
  progress.responses+=batch.responses_changed
  remaining=Math.min(Math.max(0,remaining-batch.records_changed),batch.remaining_records)
  publish()
  if(!batch.records_changed||!batch.remaining_responses)break
 }
 if(io.shouldStop())return {...progress}
 // A fresh preview is essential: reconciliation can change eligibility.
 const fresh=parseBulkValidationPreview(await io.validationPreview(),year,roomId)
 const budget=Math.min(fresh.eligible,Math.max(0,initial.total-initial.validated))
 progress.phase='validate';publish()
 while(progress.records<budget&&!io.shouldStop()){
  const limit=Math.min(100,budget-progress.records)
  const batch=parseBulkValidationBatch(await io.validateBatch(limit),year,roomId,limit)
  progress.records+=batch.validatedNow
  publish()
  if(!batch.validatedNow||!batch.remainingEligible)break
 }
 return {...progress}
}

/** Facts projected from previously scoped logbook data, without patient identifiers. */
export type LogbookEvidenceBatch = {
  year: number
  room_id: number | null
  records: {
    status: string
    archived: boolean
    review_required: boolean | null
    has_record_date: boolean
    active_room: boolean
    response_pending: boolean
    profile_mismatch: boolean
    source_warning: boolean
    has_response_evidence: boolean
    verified_provider_day: boolean
  }[]
}

function classifyLogbookEvidence(row: LogbookEvidenceBatch['records'][number]) {
  if (row.archived || row.status === 'archived') return null
  if (row.status === 'validated') return 'validated'
  if (row.status !== 'ready') return 'not_ready'
  if (row.review_required !== false) return 'record_review_required'
  if (!row.has_record_date) return 'missing_record_date'
  if (!row.active_room) return 'inactive_room'
  if (row.response_pending) return 'response_pending'
  if (row.profile_mismatch) return 'profile_mismatch'
  if (row.source_warning) return 'source_warning'
  if (!row.has_response_evidence && !row.verified_provider_day) return 'missing_response_evidence'
  return 'eligible'
}

/** Local technical preview. The server applies the actual authorization and validation. */
export function previewLogbookEvidence(
  input: LogbookEvidenceBatch,
  accelerate?: (input: LogbookEvidenceBatch) => BulkValidationPreview,
): BulkValidationPreview {
  if (accelerate) {
    try { return parseBulkValidationPreview(accelerate(input), input.year, input.room_id) }
    catch { /* Recover with the same local classification rules. */ }
  }
  const counts = new Map<string, number>()
  let total = 0
  for (const row of input.records) {
    const state = classifyLogbookEvidence(row)
    if (state == null) continue
    counts.set(state, (counts.get(state) ?? 0) + 1)
    total++
  }
  return {
    year: input.year,
    room_id: input.room_id,
    total,
    eligible: counts.get('eligible') ?? 0,
    validated: counts.get('validated') ?? 0,
    states: [...counts.keys()].sort().map(state => ({ state, count: counts.get(state) ?? 0 })),
  }
}

type LogbookWasmExports={memory:WebAssembly.Memory;alloc_f64:(len:number)=>number;free_f64:(ptr:number,len:number)=>void;preview_logbook:(ptr:number,len:number)=>number}
export function createWasmLogbookPreview(exports:WebAssembly.Exports):(input:LogbookEvidenceBatch)=>BulkValidationPreview{
  const e=exports as unknown as LogbookWasmExports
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
