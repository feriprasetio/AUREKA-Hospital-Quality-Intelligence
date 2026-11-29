export type AuditObjectEvent={id:number;actor_name:string|null;actor_role:string|null;action:string;object_type:string;object_id:string|null;detail:Record<string,unknown>;created_at:string}
export type AuditObjectRef=Readonly<{type:string;id:string}>
export function auditObjectRef(row:AuditObjectEvent):AuditObjectRef|null {
 return typeof row.object_type==='string'&&row.object_type.trim()!==''&&typeof row.object_id==='string'&&row.object_id.trim()!==''?{type:row.object_type,id:row.object_id}:null
}
export function resolveAuditObjectTimeline(rows:readonly AuditObjectEvent[],ref:AuditObjectRef):{rows:AuditObjectEvent[];invalid:boolean}{
 const matches=rows.filter(r=>r.object_type===ref.type&&r.object_id===ref.id)
 const seen=new Set<number>()
 for(const r of matches){
  if(!Number.isSafeInteger(r.id)||seen.has(r.id)||typeof r.created_at!=='string'||!Number.isFinite(Date.parse(r.created_at))||typeof r.action!=='string'||!r.action.trim())return {rows:[],invalid:true}
  seen.add(r.id)
 }
 return {rows:[...matches].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)||b.id-a.id),invalid:false}
}
// Only compare recorded event metadata, never infer record values or reconstruct a version.
export function compareRecordedAuditEvents(a:AuditObjectEvent,b:AuditObjectEvent){
 const ar=auditObjectRef(a),br=auditObjectRef(b)
 if(!ar||!br||ar.type!==br.type||ar.id!==br.id||a.id===b.id)return null
 const fields=[['Waktu',a.created_at,b.created_at],['Tindakan',a.action,b.action],['Role tercatat',a.actor_role,b.actor_role]] as const
 return fields.map(([label,before,after])=>({label,before,after,changed:before!==after}))
}
