
export type EncounterReviewState={record_id:string;source_state:string;admission_day:string|null;discharge_day:string|null;eligible:boolean;status:'unlinked'|'pending'|'approved'|'stale';canonical_id:string|null;can_propose:boolean;can_review:boolean;can_reject:boolean;can_withdraw:boolean}
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const day=(v:unknown):boolean=>v===null||(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v)
export const validEncounterReference=(v:string)=>/^[A-Za-z0-9][A-Za-z0-9._:/-]{2,127}$/.test(v.trim())
export function parseEncounterReview(v:unknown,recordId:string):EncounterReviewState{
 const error=()=>new Error('Kontrak rekonsiliasi encounter tidak sesuai sumber.')
 if(!object(v)||!uuid(recordId)||v.record_id!==recordId||typeof v.source_state!=='string'||!day(v.admission_day)||!day(v.discharge_day)||!['unlinked','pending','approved','stale'].includes(String(v.status))||!['eligible','can_propose','can_review','can_reject','can_withdraw'].every(k=>typeof v[k]==='boolean')||(v.canonical_id!==null&&!uuid(v.canonical_id)))throw error()
 const d=v as EncounterReviewState
 if((d.status==='approved')!==(d.canonical_id!==null)||(d.eligible&&(!d.admission_day||!d.discharge_day||d.discharge_day<d.admission_day||!['source_unique','repeated_key'].includes(d.source_state)))||(d.status==='approved'&&!d.eligible)||(d.can_propose&&(!d.eligible||d.status!=='unlinked'))||(d.can_review&&(!d.eligible||d.status!=='pending'))||(d.can_reject&&!['pending','stale'].includes(d.status))||(d.can_withdraw&&!['approved','stale'].includes(d.status)))throw error()
 return d
}
export function assertEncounterMutation(v:unknown,recordId:string,status:string):void{
 if(!object(v)||v.record_id!==recordId||v.status!==status)throw new Error('Perubahan encounter belum dikonfirmasi.')
}

const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0
export type EncounterCoverage={year:number;room_id:number|null;basis:'source_records_and_approved_links_v1';records:number;ready_technical:number;validated_technical:number;pending_live:number;approved_records:number;canonical_encounters:number;stale_links:number;pathway_links:number;clinical_review_links:number;consultation_links:number}
export function parseEncounterCoverage(v:unknown,year:number,room:number|null):EncounterCoverage{
 const keys=['records','ready_technical','validated_technical','pending_live','approved_records','canonical_encounters','stale_links','pathway_links','clinical_review_links','consultation_links']
 if(!object(v)||v.year!==year||v.room_id!==room||v.basis!=='source_records_and_approved_links_v1'||!keys.every(k=>count(v[k])))throw new Error('Cakupan encounter tidak sesuai kontrak.')
 const d=v as EncounterCoverage
 if(d.ready_technical+d.validated_technical>d.records||d.pending_live+d.approved_records>d.validated_technical||d.stale_links+d.pending_live+d.approved_records>d.records||d.canonical_encounters>d.approved_records||(d.approved_records===0&&(d.pathway_links+d.clinical_review_links+d.consultation_links>0)))throw new Error('Jumlah cakupan encounter tidak konsisten.')
 return d
}
