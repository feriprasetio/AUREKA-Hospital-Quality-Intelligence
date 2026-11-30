const obj=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const str=(v:unknown):v is string=>typeof v==='string'
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0
export type ReviewRow={id:string;kind:'risk'|'training';profile_version:number;status:'pending'|'approved'|'rejected'|'withdrawn';rationale:string;risk_id:string|null;risk_label:string|null;can_review:boolean;can_withdraw:boolean;live:boolean}
export type IndicatorReview={indicator_id:string;version:number;target_text:string|null;risk_allowed:boolean;training_allowed:boolean;total:number;rows:ReviewRow[];risks:{id:string;label:string}[]}
export function parseIndicatorReview(v:unknown,id:string):IndicatorReview{
 const fail=()=>new Error('Kajian indikator tidak sesuai kontrak sumber.')
 if(!obj(v)||v.indicator_id!==id||!count(v.version)||!(v.target_text===null||str(v.target_text))||typeof v.risk_allowed!=='boolean'||typeof v.training_allowed!=='boolean'||!count(v.total)||!Array.isArray(v.rows)||v.rows.length!==Math.min(v.total,100)||!Array.isArray(v.risks)||v.risks.length>50||!v.risks.every(x=>obj(x)&&str(x.id)&&str(x.label))||new Set(v.risks.map(x=>x.id)).size!==v.risks.length)throw fail()
 const ids=new Set<string>()
 for(const r of v.rows){if(!obj(r)||!str(r.id)||ids.has(r.id)||!['risk','training'].includes(String(r.kind))||!count(r.profile_version)||!['pending','approved','rejected','withdrawn'].includes(String(r.status))||!str(r.rationale)||typeof r.can_review!=='boolean'||typeof r.can_withdraw!=='boolean'||typeof r.live!=='boolean'||(r.kind==='risk'?(!str(r.risk_id)||!str(r.risk_label)):(r.risk_id!==null||r.risk_label!==null))||r.can_review&&r.status!=='pending'||r.can_withdraw&&!['pending','approved'].includes(String(r.status)))throw fail();ids.add(r.id)}
 return v as IndicatorReview
}
