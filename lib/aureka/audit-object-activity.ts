/** An activity timeline derived exclusively from the authorized audit result.
 * Audit events are not record snapshots; this does not infer a version or restore a record. */
export type AuditActivityEvent={id:number;object_type:string;object_id:string|null;action:string;created_at:string;actor_role:string|null}
const validId=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0
const validText=(v:unknown):v is string=>typeof v==='string'&&v.trim().length>0
const validEvent=(r:AuditActivityEvent)=>r&&validId(r.id)&&validText(r.object_type)&&validText(r.object_id)&&validText(r.action)&&validText(r.created_at)&&Number.isFinite(Date.parse(r.created_at))
export function resolveAuditActivity<T extends AuditActivityEvent>(rows:readonly T[],anchorId:number){
 const anchors=rows.filter(r=>r?.id===anchorId)
 if(anchors.length!==1||!validEvent(anchors[0]))return {events:[] as T[],ambiguous:anchors.length>1}
 const anchor=anchors[0]
 const matches=rows.filter(r=>r&&r.object_type===anchor.object_type&&r.object_id===anchor.object_id)
 if(matches.some(r=>!validEvent(r))||new Set(matches.map(r=>r.id)).size!==matches.length)return {events:[] as T[],ambiguous:true}
 return {events:[...matches].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)||b.id-a.id),ambiguous:false}
}
export function auditActivityMetadata(a:AuditActivityEvent,b:AuditActivityEvent){
 if(!validEvent(a)||!validEvent(b)||a.id===b.id||a.object_type!==b.object_type||a.object_id!==b.object_id)return null
 return ([['Waktu',a.created_at,b.created_at],['Tindakan tercatat',a.action,b.action],['Role saat peristiwa',a.actor_role,b.actor_role]] as const).map(([label,before,after])=>({label,before,after,changed:before!==after}))
}
