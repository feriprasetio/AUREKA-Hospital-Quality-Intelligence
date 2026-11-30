export const eventLabels={visite:'Visite aktual',discharge:'Keputusan pulang → keluar',laboratory:'Order → hasil laboratorium',radiology:'Order → hasil radiologi',pharmacy:'Order → penyerahan obat'} as const
export type EventKind=keyof typeof eventLabels
const obj=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const n=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0
const kind=(v:unknown):v is EventKind=>typeof v==='string'&&Object.prototype.hasOwnProperty.call(eventLabels,v)
const stamp=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/.test(v)&&Number.isFinite(Date.parse(v.replace(' ','T')+'+07:00'))
const num=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>=0
export type ClinicalEventRow={id:string;kind:EventKind;started_at:string;ended_at:string|null;unit:string;status:string;staff_name:string|null;staff_code:string|null;can_review:boolean;can_withdraw:boolean;live:boolean}
export type ClinicalEventList={record_id:string;encounter_id:string;total:number;rows:ClinicalEventRow[]}
export function parseClinicalEventList(v:unknown,recordId:string,encounterId:string):ClinicalEventList{
 if(!obj(v)||v.record_id!==recordId||v.encounter_id!==encounterId||!n(v.total)||!Array.isArray(v.rows)||v.rows.length!==Math.min(v.total,100))throw new Error('Cakupan kejadian tidak sesuai.')
 const ids=new Set<string>()
 for(const r of v.rows){if(!obj(r)||typeof r.id!=='string'||ids.has(r.id)||!kind(r.kind)||!stamp(r.started_at)||typeof r.unit!=='string'||!['pending','approved','rejected','withdrawn'].includes(String(r.status))||typeof r.can_review!=='boolean'||typeof r.can_withdraw!=='boolean'||typeof r.live!=='boolean'||(r.can_review&&(r.status!=='pending'||!r.live))||(r.can_withdraw&&!['pending','approved'].includes(String(r.status)))||(r.kind==='visite'?(r.ended_at!==null||typeof r.staff_name!=='string'||typeof r.staff_code!=='string'):(!stamp(r.ended_at)||r.ended_at<r.started_at||r.staff_name!==null||r.staff_code!==null)))throw new Error('Kejadian klinis tidak konsisten.');ids.add(r.id)}
 return v as ClinicalEventList
}
export type ClinicalEventSummary={year:number;room_id:number|null;basis:'reviewed_actual_event_observations_v1';named_allowed:boolean;kinds:{kind:EventKind;n:number;mean_minutes:number|null;median_minutes:number|null}[];doctors:{staff_id:string;name:string;n:number;morning:number;after_14:number;before_06:number}[]}
export function parseClinicalEventSummary(v:unknown,year:number,room:number|null):ClinicalEventSummary{
 if(!obj(v)||v.year!==year||v.room_id!==room||v.basis!=='reviewed_actual_event_observations_v1'||typeof v.named_allowed!=='boolean'||!Array.isArray(v.kinds)||!Array.isArray(v.doctors))throw new Error('Agregat kejadian tidak sesuai cakupan.')
 const d=v as ClinicalEventSummary
 if(!d.kinds.every(k=>obj(k)&&kind(k.kind)&&n(k.n)&&k.n>0&&(k.kind==='visite'||k.n<5?k.mean_minutes===null&&k.median_minutes===null:num(k.mean_minutes)&&num(k.median_minutes)))||new Set(d.kinds.map(k=>k.kind)).size!==d.kinds.length||(!d.named_allowed&&d.doctors.length>0)||!d.doctors.every(x=>obj(x)&&typeof x.staff_id==='string'&&typeof x.name==='string'&&n(x.n)&&x.n>=5&&n(x.morning)&&n(x.after_14)&&n(x.before_06)&&x.morning+x.after_14+x.before_06===x.n)||new Set(d.doctors.map(x=>x.staff_id)).size!==d.doctors.length||d.doctors.reduce((a,x)=>a+x.n,0)>(d.kinds.find(x=>x.kind==='visite')?.n??0))throw new Error('Agregat kejadian tidak konsisten.')
 return d
}
