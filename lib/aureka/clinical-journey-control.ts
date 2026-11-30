const obj=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const count=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0
const fields=(x:Record<string,unknown>,keys:string[],f:(v:unknown)=>boolean)=>keys.every(k=>f(x[k]))
const str=(x:unknown)=>typeof x==='string'
const nullable=(x:unknown)=>x===null||str(x)
const err=()=>new Error('Kontrak integrasi klinis atau risiko tidak sesuai sumber.')
export type JourneyStage={stage:string;ord:number;label:string;profiles:number;observations:number;source_records:number;approved_observations:number;linked_local_episodes:number;non_episode_observations:number}
type Consultation={n:number;linked:number;timed:number}
type Pathway={n:number;validated:number;source_linked:number;episode_linked:number}
type ClinicalReview={n:number;validated:number;source_linked:number}
export type ClinicalJourney={year:number;room_id:number|null;basis:'source_coverage_not_patient_sequence_v1';stages:JourneyStage[];consultation:Consultation|null;pathway:Pathway;clinical_review:ClinicalReview;stemi_candidates:{n:number;validated:number;local_episodes:number};local_closed_episodes:number;record_count:number}
const stages=['igd','ekg','lab','radiology','intervention','pharmacy','transfer','visite','outcome']
function grouped(v:unknown,keys:string[]){return obj(v)&&fields(v,['n',...keys],count)&&keys.every(k=>Number(v[k])<=Number(v.n))}
export function parseClinicalJourney(v:unknown,year:number,roomId:number|null):ClinicalJourney{
 if(!obj(v)||v.year!==year||v.room_id!==roomId||v.basis!=='source_coverage_not_patient_sequence_v1'||!count(v.local_closed_episodes)||!count(v.record_count)||!Array.isArray(v.stages)||v.stages.length!==stages.length||!v.stages.every((s,i)=>obj(s)&&s.stage===stages[i]&&s.ord===i+1&&str(s.label)&&fields(s,['profiles','observations','source_records','approved_observations','linked_local_episodes','non_episode_observations'],count))||!(v.consultation===null||grouped(v.consultation,['linked','timed']))||!grouped(v.pathway,['validated','source_linked','episode_linked'])||!grouped(v.clinical_review,['validated','source_linked'])||!grouped(v.stemi_candidates,['validated','local_episodes']))throw err()
 const d=v as ClinicalJourney
 if(d.local_closed_episodes>d.record_count||d.pathway.episode_linked>d.pathway.source_linked||d.stemi_candidates.n>d.record_count||d.stemi_candidates.local_episodes>d.local_closed_episodes||(d.consultation&&d.consultation.timed>d.consultation.linked)||(roomId!==null&&roomId!==6&&d.consultation!==null))throw err()
 for(const s of d.stages){if(s.source_records>s.observations||s.source_records>d.record_count||s.approved_observations>s.observations||s.non_episode_observations>s.observations||s.linked_local_episodes>Math.min(s.source_records,d.local_closed_episodes)||(s.profiles===0&&s.observations!==0))throw err()}
 return d
}
type Plan={id:string;plan_code:string;status:string;target_likelihood:number|null;target_impact:number|null}
type Action={id:string;title:string;status:string;due_date:string|null;improvement_method:string;result:string|null;decision:string|null;evaluated_at:string|null;sources:{kind:string;id:string}[]}
export type RiskEffectiveness={risk_id:string;basis:'linked_evaluation_evidence_v1';baseline:number;residual:number|null;plans:Plan[];fmea_count:number;action_count:number;evaluated_count:number;effective_count:number;actions:Action[]}
const score=(x:unknown)=>count(x)&&x>=1&&x<=25
const factor=(x:unknown)=>x===null||(count(x)&&x>=1&&x<=5)
export function parseRiskEffectiveness(v:unknown,id:string):RiskEffectiveness{
 if(!obj(v)||v.risk_id!==id||v.basis!=='linked_evaluation_evidence_v1'||!score(v.baseline)||(v.residual!==null&&!score(v.residual))||!fields(v,['fmea_count','action_count','evaluated_count','effective_count'],count)||!Array.isArray(v.plans)||!v.plans.every(p=>obj(p)&&fields(p,['id','plan_code','status'],str)&&factor(p.target_likelihood)&&factor(p.target_impact)&&(p.target_likelihood===null)===(p.target_impact===null))||!Array.isArray(v.actions)||v.actions.length>100||!v.actions.every(a=>obj(a)&&fields(a,['id','title','status','improvement_method'],str)&&fields(a,['due_date','result','decision','evaluated_at'],nullable)&&Array.isArray(a.sources)&&a.sources.length>0&&a.sources.every(s=>obj(s)&&['risk','mitigation','fmea'].includes(String(s.kind))&&str(s.id))))throw err()
 const d=v as RiskEffectiveness
 if(d.evaluated_count>d.action_count||d.effective_count>d.evaluated_count||d.actions.length!==Math.min(d.action_count,100)||new Set(d.actions.map(a=>a.id)).size!==d.actions.length||new Set(d.plans.map(p=>p.id)).size!==d.plans.length)throw err()
 for(const a of d.actions){if(a.evaluated_at===null?(a.result!==null||a.decision!==null):(!['efektif','sebagian','tidak_efektif'].includes(a.result??'')||!['ditutup','dilanjutkan'].includes(a.decision??'')))throw err()}
 return d
}
