export type QualityImportOperation={id:string;status:'staging'|'validated'|'committed'|'cancelled';expected_rows:number;staged_rows:number|null;created_at:string;updated_at:string;committed_at:string|null}
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=10000
const date=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v))
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
export function parseQualityImportHistory(value:unknown,room:number,year:number):QualityImportOperation[]{
 if(!obj(value)||value.room_id!==room||value.year!==year||!Array.isArray(value.rows)||value.rows.length>50)throw new Error('Riwayat impor tidak sesuai cakupan.')
 const seen=new Set<string>()
 return value.rows.map(row=>{
  if(!obj(row)||!uuid(row.id)||seen.has(row.id)||!['staging','validated','committed','cancelled'].includes(String(row.status))||!count(row.expected_rows)||(row.staged_rows!==null&&(!count(row.staged_rows)||row.staged_rows>row.expected_rows))||!date(row.created_at)||!date(row.updated_at)||(row.committed_at!==null&&!date(row.committed_at)))throw new Error('Metadata riwayat impor tidak konsisten.')
  if((row.status==='validated'||row.status==='committed')&&row.staged_rows!==row.expected_rows||row.status==='committed'&&row.committed_at===null)throw new Error('Status batch tidak konsisten.')
  seen.add(row.id)
  return {id:row.id,status:row.status as QualityImportOperation['status'],expected_rows:row.expected_rows,staged_rows:row.staged_rows,created_at:row.created_at,updated_at:row.updated_at,committed_at:row.committed_at}
 })
}
export function qualityImportProgress(row:QualityImportOperation):number|null{
 return row.expected_rows>0&&row.staged_rows!==null?Math.floor(row.staged_rows/row.expected_rows*100):null
}
