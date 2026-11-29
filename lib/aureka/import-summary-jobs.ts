export type ImportSummary = {scope:'all_modes'|'data_only';sample_limit:50;sample_count:number;staging:number;validated:number;committed:number;cancelled:number;snapshot_at:string}
export type ImportSummaryJob={id:string;status:'queued'|'completed'|'failed'|'cancelled';created_at:string;finished_at:string|null;result:ImportSummary|null}
const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(v)
const date=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v))
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=50
export function parseImportSummaryJobs(value:unknown,room:number,year:number):ImportSummaryJob[]{
 if(!object(value)||value.room_id!==room||value.year!==year||!Array.isArray(value.rows)||value.rows.length>30)throw new Error('Cakupan pekerjaan tidak valid.')
 const seen=new Set<string>()
 return value.rows.map(r=>{
  if(!object(r)||!uuid(r.id)||seen.has(r.id)||typeof r.status!=='string'||!['queued','completed','failed','cancelled'].includes(r.status)||!date(r.created_at)||(r.finished_at!==null&&!date(r.finished_at)))throw new Error('Metadata pekerjaan tidak konsisten.')
  if((r.status==='queued')!==(r.finished_at===null)||r.status!=='completed'&&r.result!==null)throw new Error('Status pekerjaan tidak konsisten.')
  let result:ImportSummary|null=null
  if(r.result!==null){
   const s=r.result
   if(!object(s)||(s.scope!=='all_modes'&&s.scope!=='data_only')||s.sample_limit!==50||!count(s.sample_count)||!count(s.staging)||!count(s.validated)||!count(s.committed)||!count(s.cancelled)||s.staging+s.validated+s.committed+s.cancelled!==s.sample_count||!date(s.snapshot_at))throw new Error('Ringkasan pekerjaan tidak konsisten.')
   result={scope:s.scope,sample_limit:50,sample_count:s.sample_count,staging:s.staging,validated:s.validated,committed:s.committed,cancelled:s.cancelled,snapshot_at:s.snapshot_at}
  }
  seen.add(r.id)
  return {id:r.id,status:r.status as ImportSummaryJob['status'],created_at:r.created_at,finished_at:r.finished_at,result}
 })
}
export function importSummaryCsv(result:ImportSummary,room:number,year:number):string{
 if(!Number.isSafeInteger(room)||room<=0||!Number.isSafeInteger(year)||year<2000||year>2100)throw new Error('Cakupan ekspor tidak valid.')
 const rows=[['unit_id',room],['tahun',year],['snapshot_utc',new Date(result.snapshot_at).toISOString()],['cakupan',result.scope],['batas_sampel',result.sample_limit],['jumlah_batch',result.sample_count],['staging',result.staging],['validated',result.validated],['committed',result.committed],['cancelled',result.cancelled]]
 return 'metrik,nilai\r\n'+rows.map(row=>row.join(',')).join('\r\n')+'\r\n'
}
