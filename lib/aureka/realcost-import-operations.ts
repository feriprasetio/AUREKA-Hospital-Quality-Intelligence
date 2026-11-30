export type RealcostImportOperation={id:string;status:'processing'|'completed'|'failed';source_rows:number;imported_rows:number;created_at:string;completed_at:string|null}
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0
const date=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v))
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
export function parseRealcostImportOperations(input:unknown):RealcostImportOperation[]{
 if(!Array.isArray(input)||input.length>50)throw new Error('Riwayat impor tidak sesuai kontrak.')
 const seen=new Set<string>()
 return input.map(row=>{
  if(!object(row)||!uuid(row.id)||seen.has(row.id)||!['processing','completed','failed'].includes(String(row.status))||!count(row.source_rows)||!count(row.imported_rows)||row.imported_rows>row.source_rows||!date(row.created_at)||(row.completed_at!==null&&!date(row.completed_at)))throw new Error('Metadata impor tidak konsisten.')
  if(row.status==='completed'&&(row.imported_rows!==row.source_rows||row.completed_at===null))throw new Error('Status selesai tidak sesuai jumlah server.')
  seen.add(row.id)
  return {id:row.id,status:row.status as RealcostImportOperation['status'],source_rows:row.source_rows,imported_rows:row.imported_rows,created_at:row.created_at,completed_at:row.completed_at}
 })
}
export function importOperationProgress(row:RealcostImportOperation):number|null{
 return row.source_rows>0?Math.floor(row.imported_rows/row.source_rows*100):null
}
