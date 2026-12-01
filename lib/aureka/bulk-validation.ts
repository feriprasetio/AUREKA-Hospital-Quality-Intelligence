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
