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
