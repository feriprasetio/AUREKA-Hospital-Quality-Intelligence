type CountState={state:string;count:number}
export type Reconciliation={year:number;room_id:number|null;records:number;ready:number;validated:number;episode_verified:number;dpjp_verified:number|null;episode_states:CountState[];dpjp_states:CountState[]|null}
type Cohort={code:string;title:string|null;n:number;validated_n:number;proposed_n:number;closed_n:number;mean_los:number|null;median_los:number|null;p25_los:number|null;p75_los:number|null}
type UnitGroup={unit:string;code:string;n:number;closed_n:number;mean_los:number|null}
export type CaseMix={year:number;room_id:number|null;records:number;records_with_terms:number;terms:number;records_multi_diagnosis:number;coded_records:number;coded_terms:number;validated_terms:number;proposed_terms:number;context_review_terms:number;unmapped_terms:number;closed_source_verified:number;multi_code_records:number;top_codes:Cohort[];unit_groups:UnitGroup[];age_known_closed:number;age_groups:{band:string;code:string;n:number;mean_los:number}[];minimum_group:5;basis:'all_nonarchived_records_including_unvalidated';method:'multi_label_descriptive_v1'}
const obj=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0
const metric=(v:unknown)=>v===null||(typeof v==='number'&&Number.isFinite(v)&&v>=0)
const fields=(v:Record<string,unknown>,keys:string[],test:(x:unknown)=>boolean)=>keys.every(k=>test(v[k]))
const code=(v:unknown)=>typeof v==='string'&&/^[A-Z][0-9]{2}(\.[0-9])?$/.test(v)
const stateList=(v:unknown):v is CountState[]=>Array.isArray(v)&&v.every(x=>obj(x)&&typeof x.state==='string'&&count(x.count))&&new Set(v.map(x=>x.state)).size===v.length
const err=()=>new Error('Ringkasan rekonsiliasi atau case mix tidak sesuai kontrak sumber.')
const total=(r:CountState[])=>r.reduce((n,x)=>n+x.count,0)
export function parseHistoricalReconciliation(v:unknown,year:number,room:number|null):Reconciliation{
 if(!obj(v)||v.year!==year||v.room_id!==room||!fields(v,['records','ready','validated','episode_verified'],count)||(v.dpjp_verified!==null&&!count(v.dpjp_verified))||!stateList(v.episode_states)||(v.dpjp_states!==null&&!stateList(v.dpjp_states)))throw err()
 const d=v as Reconciliation
 if(d.ready+d.validated>d.records||d.episode_verified>d.records||total(d.episode_states)!==d.records||(d.dpjp_verified===null)!==(d.dpjp_states===null)||(d.dpjp_verified??0)>d.records||(d.dpjp_states&&total(d.dpjp_states)!==d.records))throw err()
 return d
}
export function parseClinicalCaseMix(v:unknown,year:number,room:number|null):CaseMix{
 if(!obj(v)||v.year!==year||v.room_id!==room||v.minimum_group!==5||v.method!=='multi_label_descriptive_v1'||v.basis!=='all_nonarchived_records_including_unvalidated'||!fields(v,['records','records_with_terms','terms','records_multi_diagnosis','coded_records','coded_terms','validated_terms','proposed_terms','context_review_terms','unmapped_terms','closed_source_verified','multi_code_records','age_known_closed'],count)||!Array.isArray(v.age_groups)||v.age_groups.length>100||!v.age_groups.every(x=>obj(x)&&typeof x.band==='string'&&['<1','1–4','5–17','18–44','45–64','65+'].includes(x.band)&&code(x.code)&&count(x.n)&&typeof x.mean_los==='number'&&metric(x.mean_los))||!Array.isArray(v.top_codes)||v.top_codes.length>50||!v.top_codes.every(x=>obj(x)&&code(x.code)&&(x.title===null||typeof x.title==='string')&&fields(x,['n','validated_n','proposed_n','closed_n'],count)&&fields(x,['mean_los','median_los','p25_los','p75_los'],metric))||!Array.isArray(v.unit_groups)||v.unit_groups.length>100||!v.unit_groups.every(x=>obj(x)&&typeof x.unit==='string'&&code(x.code)&&fields(x,['n','closed_n'],count)&&metric(x.mean_los)))throw err()
 const d=v as CaseMix
 if(d.records_with_terms>d.records||d.records_with_terms>d.terms||d.records_multi_diagnosis>d.records_with_terms||d.coded_records>d.records_with_terms||d.coded_records>d.coded_terms||d.multi_code_records>d.coded_records||d.closed_source_verified>d.records||d.age_known_closed>d.closed_source_verified||d.coded_terms!==d.validated_terms+d.proposed_terms||d.terms!==d.coded_terms+d.context_review_terms+d.unmapped_terms)throw err()
 for(const r of d.top_codes){if(r.n<5||r.n>d.coded_records||r.closed_n>Math.min(r.n,d.closed_source_verified)||r.validated_n+r.proposed_n!==r.n||(r.closed_n<5&&[r.mean_los,r.median_los,r.p25_los,r.p75_los].some(x=>x!==null))||(r.closed_n>=5&&(r.mean_los===null||r.median_los===null||r.p25_los===null||r.p75_los===null||r.p25_los>r.median_los||r.median_los>r.p75_los)))throw err()}
 for(const r of d.age_groups){if(r.n<5||r.n>d.age_known_closed||r.n>d.coded_records)throw err()}
 for(const r of d.unit_groups){if(r.n<5||r.n>d.coded_records||r.closed_n>r.n||(r.closed_n<5&&r.mean_los!==null))throw err()}
 return d
}
