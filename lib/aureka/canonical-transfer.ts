const obj=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const n=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0
const str=(v:unknown):v is string=>typeof v==='string'&&v.trim().length>0
const stamp=(v:unknown):v is string=>str(v)&&/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/.test(v)&&Number.isFinite(Date.parse(v.replace(' ','T')+'+07:00'))
const ms=(v:string)=>Date.parse(v.replace(' ','T')+'+07:00')
const metric=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>=0
export type TransferRow={id:string;origin:string;destination:string;departed_at:string;arrived_at:string;status:string;can_review:boolean;can_withdraw:boolean;live:boolean}
export type TransferList={record_id:string;encounter_id:string;total:number;candidates:{record_id:string;room_id:number;name:string}[];rows:TransferRow[]}
export function parseTransferList(v:unknown,recordId:string,encounterId:string):TransferList{
 const fail=()=>new Error('Riwayat perpindahan tidak sesuai kontrak sumber.')
 if(!obj(v)||v.record_id!==recordId||v.encounter_id!==encounterId||!n(v.total)||!Array.isArray(v.rows)||v.rows.length!==Math.min(v.total,100)||!Array.isArray(v.candidates)||!v.candidates.every(c=>obj(c)&&str(c.record_id)&&c.record_id!==recordId&&n(c.room_id)&&c.room_id>0&&str(c.name))||new Set(v.candidates.map(c=>c.room_id)).size!==v.candidates.length)throw fail()
 const ids=new Set<string>()
 for(const r of v.rows){if(!obj(r)||!str(r.id)||ids.has(r.id)||!str(r.origin)||!str(r.destination)||!stamp(r.departed_at)||!stamp(r.arrived_at)||ms(r.arrived_at)<ms(r.departed_at)||!['pending','approved','rejected','withdrawn'].includes(String(r.status))||typeof r.can_review!=='boolean'||typeof r.can_withdraw!=='boolean'||typeof r.live!=='boolean'||r.live&&r.status!=='approved'||r.can_review&&r.status!=='pending'||r.can_withdraw&&!['pending','approved'].includes(String(r.status)))throw fail();ids.add(r.id)}
 return v as TransferList
}
export type TransferSummary={year:number;room_id:number|null;transfers:number;encounters:number;mean_minutes:number|null;median_minutes:number|null}
export function parseTransferSummary(v:unknown,year:number,room:number|null):TransferSummary{
 if(!obj(v)||v.year!==year||v.room_id!==room||!n(v.transfers)||!n(v.encounters)||v.encounters>v.transfers||(v.transfers>0&&v.encounters===0)||(v.transfers<5?(v.mean_minutes!==null||v.median_minutes!==null):(!metric(v.mean_minutes)||!metric(v.median_minutes))))throw new Error('Agregat transfer tidak sesuai cakupan.')
 return v as TransferSummary
}
