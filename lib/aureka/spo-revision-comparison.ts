// Compare persisted records under the existing unique (document_number,revision_number) contract.
export type SpoRevision={id:string;document_number:string|null;revision_number:string;title:string;status:string;page_count:number|null;issue_date:string|null;understanding:string;purpose:string;policy:string;procedure_steps:readonly {step_number:number;content:string}[];related_units:readonly string[];flowchart:{format?:string;code?:string;labels?:string[];note?:string;page_number?:number}|null;updated_at:string}
export function resolveSpoRevisions<T extends SpoRevision>(rows:readonly T[],anchor:T):{rows:T[];ambiguous:boolean}{
 if(!anchor.document_number?.trim())return {rows:[],ambiguous:false}
 const matches=rows.filter(r=>r.document_number===anchor.document_number)
 const ids=new Set<string>(),revisions=new Set<string>()
 for(const r of matches){
  if(!r.id||!r.revision_number?.trim()||ids.has(r.id)||revisions.has(r.revision_number))return {rows:[],ambiguous:true}
  ids.add(r.id);revisions.add(r.revision_number)
 }
 if(!matches.some(r=>r.id===anchor.id&&r.revision_number===anchor.revision_number&&r.updated_at===anchor.updated_at))return {rows:[],ambiguous:true}
 return {rows:[...matches].sort((a,b)=>b.updated_at.localeCompare(a.updated_at)||a.id.localeCompare(b.id)),ambiguous:false}
}
const text=(v:unknown)=>typeof v==='string'?v:v==null?'':String(v)
const steps=(r:SpoRevision)=>r.procedure_steps.map(s=>s.step_number+'. '+s.content).join('\n')
const flow=(r:SpoRevision)=>r.flowchart?[r.flowchart.format,r.flowchart.code,...(r.flowchart.labels||[]),r.flowchart.note,r.flowchart.page_number].filter(v=>v!=null&&v!=='').join('\n'):''
export function compareSpoRevisions(before:SpoRevision,after:SpoRevision){
 if(!before.document_number?.trim()||before.document_number!==after.document_number||before.id===after.id||before.revision_number===after.revision_number)return null
 const fields=[
  ['Judul',before.title,after.title],['Status tersimpan',before.status,after.status],['Tanggal terbit',before.issue_date,after.issue_date],['Jumlah halaman',before.page_count,after.page_count],
  ['Pengertian',before.understanding,after.understanding],['Tujuan',before.purpose,after.purpose],['Kebijakan',before.policy,after.policy],
  ['Prosedur (urutan tersimpan)',steps(before),steps(after)],['Unit terkait',before.related_units.join('\n'),after.related_units.join('\n')],['Flowchart',flow(before),flow(after)]
 ] as const
 return fields.map(([label,b,a])=>({label,before:text(b),after:text(a),changed:b!==a}))
}
