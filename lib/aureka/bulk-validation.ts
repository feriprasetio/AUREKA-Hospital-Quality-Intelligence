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

export type SafeValidationPipelineResult={responsesChanged:number;recordsValidated:number;stopped:boolean}
export async function runSafeValidationPipeline(options:{
 exact:ExactPreview; preview:BulkValidationPreview;
 reconcile:(limit:number)=>Promise<unknown>;
 refresh:()=>Promise<unknown>;
 validate:(limit:number)=>Promise<unknown>;
 stop:()=>boolean;
 onProgress?:(phase:'exact'|'validate',done:number)=>void;
}):Promise<SafeValidationPipelineResult>{
 const {year,room_id:room}=options.preview
 const exact=parseExactPreview(options.exact,year,room)
 let responsesChanged=0,recordsValidated=0
 // Bound rounds and count; never retry an empty batch indefinitely.
 const rounds=Math.ceil(exact.eligible_records/150)+2
 for(let i=0;i<rounds&&responsesChanged<exact.eligible_responses&&!options.stop();i++){
  const result=parseExactBatch(await options.reconcile(150),year,room,150)
  responsesChanged+=result.responses_changed
  options.onProgress?.('exact',responsesChanged)
  if(!result.responses_changed||!result.remaining_responses)break
 }
 if(options.stop())return {responsesChanged,recordsValidated,stopped:true}
 // Always ask the server to recompute eligibility after reconciliation.
 const current=parseBulkValidationPreview(await options.refresh(),year,room)
 for(let i=0;i<Math.ceil(current.eligible/100)&&recordsValidated<current.eligible&&!options.stop();i++){
  const limit=Math.min(100,current.eligible-recordsValidated)
  const result=parseBulkValidationBatch(await options.validate(limit),year,room,limit)
  recordsValidated+=result.validatedNow
  options.onProgress?.('validate',recordsValidated)
  if(!result.validatedNow||!result.remainingEligible)break
 }
 return {responsesChanged,recordsValidated,stopped:options.stop()}
}
