export type IncidentImprovementTrace={incident_id:string;basis:'explicit_incident_improvement_trace_v1';status:string;investigations:number;investigations_closed:number;reactive_fmea:number;risks:number;mitigation_plans:number;actions:number;actions_evaluated:number;actions_verified_effective:number;similar_reports:null|{window_days:90;observed_days:number;window_complete:boolean;similar_reports:number}}
const obj=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0
export function parseIncidentImprovementTrace(v:unknown,id:string):IncidentImprovementTrace{
 const fail=()=>new Error('Jejak perbaikan insiden tidak sesuai kontrak sumber.')
 if(!obj(v)||v.incident_id!==id||v.basis!=='explicit_incident_improvement_trace_v1'||typeof v.status!=='string'||!['draft','submitted','under_review','investigation','closed'].includes(v.status)||!['investigations','investigations_closed','reactive_fmea','risks','mitigation_plans','actions','actions_evaluated','actions_verified_effective'].every(k=>count(v[k])))throw fail()
 const d=v as IncidentImprovementTrace
 if(d.investigations_closed>d.investigations||d.risks>d.reactive_fmea||d.actions_evaluated>d.actions||d.actions_verified_effective>d.actions_evaluated||(d.risks===0&&d.mitigation_plans!==0))throw fail()
 const a=d.similar_reports
 if(a!==null&&(!obj(a)||d.status==='draft'||a.window_days!==90||!count(a.observed_days)||a.observed_days>90||a.window_complete!==(a.observed_days===90)||!count(a.similar_reports)||(a.observed_days===0&&a.similar_reports!==0)))throw fail()
 return d
}
