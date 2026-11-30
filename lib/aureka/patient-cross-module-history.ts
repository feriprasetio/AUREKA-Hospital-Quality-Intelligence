type Episode={id:string;local_episode_id?:string|null;diagnosis_items?:{term:string;code:string|null;title:string|null;status:string}[];record_date:string|null;profile_year:number;unit:string|null;status:string;review_required:boolean;validated_at:string|null;validation_note:string|null;indicators:{code:string;title:string;category:string|null;answer:string|null;review_required:boolean}[]}
type Incident={id:string;incident_code:string;incident_date:string;unit_name:string;incident_type:string;status:string;summary:string|null}
type Pathway={id:string;template_code:string;template_name:string;template_version:number;admission_date:string|null;discharge_date:string|null;status:string;unit:string|null;validated_at:string|null;source_quality_record_id:string|null}
type Review={id:string;audit_type:string;review_period:string;status:string;unit:string|null;validated_at:string|null;created_at:string;source_record_id:string|null}
type Cost={id:string;admission_date:string|null;discharge_date:string;inacbg_code:string;class_code:string;los:number;tarif_rs:number;tariff_inacbg:number;link_state:'mrn_candidate'}
export type PatientCrossModuleHistory={episodes:Episode[];incidents:Incident[];pathways:Pathway[];clinical_reviews:Review[];realcost_candidates:Cost[];incidents_visible:boolean;clinical_visible:boolean;realcost_visible:boolean;room_id:number|null;limit:100}
const obj=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const str=(x:unknown):x is string=>typeof x==='string'
const nullable=(x:unknown)=>x===null||str(x)
const num=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x)
const fields=(x:Record<string,unknown>,keys:string[],predicate:(v:unknown)=>boolean)=>keys.every(k=>predicate(x[k]))
function list(x:unknown,check:(r:Record<string,unknown>)=>boolean):boolean{
 return Array.isArray(x)&&x.length<=100&&x.every(r=>obj(r)&&str(r.id)&&check(r))&&new Set(x.map(r=>r.id)).size===x.length
}
export function parsePatientCrossModuleHistory(x:unknown,roomId:number|null):PatientCrossModuleHistory{
 const err=()=>new Error('Riwayat pasien lintas modul tidak sesuai cakupan atau kontrak.')
 if(!obj(x)||x.room_id!==roomId||x.limit!==100||!fields(x,['incidents_visible','clinical_visible','realcost_visible'],v=>typeof v==='boolean'))throw err()
 if(!list(x.episodes,r=>fields(r,['record_date','unit','validated_at','validation_note'],nullable)&&(r.local_episode_id===undefined||nullable(r.local_episode_id))&&(r.diagnosis_items===undefined||(Array.isArray(r.diagnosis_items)&&r.diagnosis_items.every(i=>obj(i)&&str(i.term)&&nullable(i.code)&&nullable(i.title)&&str(i.status))))&&num(r.profile_year)&&str(r.status)&&typeof r.review_required==='boolean'&&Array.isArray(r.indicators)&&r.indicators.every(i=>obj(i)&&fields(i,['code','title'],str)&&fields(i,['category','answer'],nullable)&&typeof i.review_required==='boolean')))throw err()
 if(!list(x.incidents,r=>fields(r,['incident_code','incident_date','unit_name','incident_type','status'],str)&&nullable(r.summary)))throw err()
 if(!list(x.pathways,r=>fields(r,['template_code','template_name','status'],str)&&num(r.template_version)&&fields(r,['admission_date','discharge_date','unit','validated_at','source_quality_record_id'],nullable)))throw err()
 if(!list(x.clinical_reviews,r=>fields(r,['audit_type','review_period','status','created_at'],str)&&fields(r,['unit','validated_at','source_record_id'],nullable)))throw err()
 if(!list(x.realcost_candidates,r=>fields(r,['discharge_date','inacbg_code','class_code'],str)&&nullable(r.admission_date)&&fields(r,['los','tarif_rs','tariff_inacbg'],num)&&r.link_state==='mrn_candidate'))throw err()
 const d=x as PatientCrossModuleHistory
 if((!d.incidents_visible&&d.incidents.length)||(!d.clinical_visible&&(d.pathways.length||d.clinical_reviews.length||d.episodes.some(r=>r.indicators.length||r.validation_note!==null||r.local_episode_id!=null||!!r.diagnosis_items?.length)))||(!d.realcost_visible&&d.realcost_candidates.length)||(roomId!==null&&d.realcost_visible))throw err()
 return d
}
