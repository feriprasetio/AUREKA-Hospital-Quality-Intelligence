export const spoKinds={indicator:'Indikator mutu',pathway:'Audit Clinical Pathway',fmea:'FMEA',education:'Pendidikan / IHT',clinical_audit:'Audit klinis',action:'RTL'} as const
export type SpoKind=keyof typeof spoKinds
export type TargetKind=Exclude<SpoKind,'action'>
const obj=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const str=(v:unknown):v is string=>typeof v==='string'
const n=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0
const stamp=(v:unknown)=>str(v)&&Number.isFinite(Date.parse(v))
const status=(v:unknown)=>['draft','pending_review','approved','archived'].includes(String(v))
const kind=(v:unknown):v is SpoKind=>str(v)&&Object.prototype.hasOwnProperty.call(spoKinds,v)
export type ReferenceRow={id:string;target_kind:SpoKind;target_id:string;label:string;linked_at:string;withdrawn_at:string|null;status_at_link:string;revision:string|null;content_matches:boolean}
export type ReferenceHistory={sop_id:string;status:string;revision:string;total:number;rows:ReferenceRow[]}
export function parseSpoHistory(v:unknown,id:string):ReferenceHistory{
 if(!obj(v)||v.sop_id!==id||!status(v.status)||!str(v.revision)||!n(v.total)||!Array.isArray(v.rows)||v.rows.length!==Math.min(v.total,100))throw new Error('Riwayat referensi SPO tidak sesuai.')
 const ids=new Set<string>()
 for(const r of v.rows){if(!obj(r)||!str(r.id)||ids.has(r.id)||!kind(r.target_kind)||!str(r.target_id)||!str(r.label)||!stamp(r.linked_at)||!(r.withdrawn_at===null||stamp(r.withdrawn_at))||!status(r.status_at_link)||!(r.revision===null||str(r.revision))||typeof r.content_matches!=='boolean')throw new Error('Referensi SPO tidak konsisten.');ids.add(r.id)}
 return v as ReferenceHistory
}
export type ReferenceCandidate={source_id:string;label:string;source_status:string}
export function parseSpoCandidates(v:unknown,id:string,k:TargetKind):ReferenceCandidate[]{
 if(!obj(v)||v.sop_id!==id||v.kind!==k||!Array.isArray(v.rows)||v.rows.length>50||!v.rows.every(r=>obj(r)&&str(r.source_id)&&str(r.label)&&str(r.source_status))||new Set(v.rows.map(r=>r.source_id)).size!==v.rows.length)throw new Error('Katalog referensi SPO tidak sesuai.')
 return v.rows as ReferenceCandidate[]
}
