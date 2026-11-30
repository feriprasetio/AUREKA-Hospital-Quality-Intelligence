
export type ClosureEvidence={action_id:string;status:string;method:'PDCA'|'PDSA';sources_total:number;sources_visible:number;sources_inactive:number;sources_unavailable:number;expected_output:boolean;action_evidence:boolean;cycle:{plan:boolean;do:boolean;study_check:boolean;act:boolean};evaluation:{result:'efektif'|'sebagian'|'tidak_efektif';decision:'ditutup'|'dilanjutkan';evaluated_at:string;has_evidence:boolean}|null;closure_review_required:boolean}
const obj=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0
export function parseClosureEvidence(v:unknown,id:string):ClosureEvidence{
 const invalid=()=>new Error('Kontrak bukti RTL tidak konsisten.')
 if(!obj(v)||v.action_id!==id||!['terbuka','berjalan','selesai','terverifikasi','dibatalkan'].includes(String(v.status))||!['PDCA','PDSA'].includes(String(v.method))||!['sources_total','sources_visible','sources_inactive','sources_unavailable'].every(k=>count(v[k]))||!['expected_output','action_evidence','closure_review_required'].every(k=>typeof v[k]==='boolean'))throw invalid()
 const c=v.cycle
 if(!obj(c)||!['plan','do','study_check','act'].every(k=>typeof c[k]==='boolean'))throw invalid()
 const e=v.evaluation
 if(e!==null&&(!obj(e)||!['efektif','sebagian','tidak_efektif'].includes(String(e.result))||!['ditutup','dilanjutkan'].includes(String(e.decision))||typeof e.evaluated_at!=='string'||!Number.isFinite(Date.parse(e.evaluated_at))||typeof e.has_evidence!=='boolean'))throw invalid()
 const d=v as ClosureEvidence
 if(d.sources_visible+d.sources_unavailable!==d.sources_total||d.sources_inactive>d.sources_visible)throw invalid()
 const review=d.status==='terverifikasi'&&(!d.evaluation||d.evaluation.decision!=='ditutup'||d.evaluation.result!=='efektif'||!d.sources_total||d.sources_unavailable>0||d.sources_inactive>0||!d.expected_output||!(d.action_evidence||d.evaluation?.has_evidence)||Object.values(d.cycle).some(x=>!x))
 if(d.closure_review_required!==review)throw invalid()
 return d
}
