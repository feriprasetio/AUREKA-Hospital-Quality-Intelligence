import type {SourceKind} from './improvement-source-engine.ts'
export type LinkedAction={id:string;title:string;status:string;due_date:string|null;improvement_method:string;linked_at:string}
export type LinkedSource={actions:LinkedAction[];source_room_id:number|null;source_status:string|null;can_create:boolean}
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
const obj=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)
export function parseLinkedSource(v:unknown,kind:SourceKind,id:string):LinkedSource{
 if(!obj(v)||v.source_kind!==kind||v.source_id!==id||v.limit!==100||!Array.isArray(v.actions)||v.actions.length>100||!v.actions.every(a=>obj(a)&&uuid(a.id)&&typeof a.title==='string'&&typeof a.status==='string'&&(a.due_date===null||typeof a.due_date==='string')&&typeof a.improvement_method==='string'&&typeof a.linked_at==='string')||new Set(v.actions.map(a=>a.id)).size!==v.actions.length)throw new Error('Relasi RTL tidak sesuai sumber.')
 if(v.source_room_id!==null&&!(typeof v.source_room_id==='number'&&Number.isSafeInteger(v.source_room_id)&&v.source_room_id>0)||v.source_status!==null&&typeof v.source_status!=='string'||typeof v.can_create!=='boolean')throw new Error('Cakupan sumber RTL tidak lengkap.')
 return {actions:v.actions as LinkedAction[],source_room_id:v.source_room_id as number|null,source_status:v.source_status as string|null,can_create:v.can_create}
}
export type SourceActionDraft={title:string;description:string;responsible_level:'KABID'|'UNIT'|'DIREKTUR'|'DEWAN_PENGAWAS';assigned_to_name:string;due_date:string;expected_output:string;improvement_method:'PDCA'|'PDSA';cycle_plan:string;cycle_do:string;cycle_study_check:string;cycle_act:string}
export const newSourceAction=():SourceActionDraft=>({title:'',description:'',responsible_level:'KABID',assigned_to_name:'',due_date:'',expected_output:'',improvement_method:'PDSA',cycle_plan:'',cycle_do:'',cycle_study_check:'',cycle_act:''})
export function sourceActionPayload(d:SourceActionDraft,source:LinkedSource){
 if(!source.can_create||!['KABID','UNIT','DIREKTUR','DEWAN_PENGAWAS'].includes(d.responsible_level)||!['PDCA','PDSA'].includes(d.improvement_method)||d.responsible_level==='UNIT'&&source.source_room_id===null)throw new Error('Penanggung jawab atau sumber tidak tersedia.')
 if(!['title','expected_output','cycle_plan','cycle_do','cycle_study_check','cycle_act'].every(k=>{const v=d[k as keyof SourceActionDraft];return v.trim().length>=5&&v.trim().length<=4000})||!/^\d{4}-\d{2}-\d{2}$/.test(d.due_date)||!Number.isFinite(Date.parse(d.due_date))||new Date(d.due_date).toISOString().slice(0,10)!==d.due_date)throw new Error('Lengkapi judul, tenggat, output, dan seluruh siklus.')
 return {...d,assigned_room_id:d.responsible_level==='UNIT'?source.source_room_id:null}
}
export function parseSourceActionReceipt(v:unknown,kind:SourceKind,id:string){
 if(!obj(v)||v.source_kind!==kind||v.source_id!==id||!uuid(v.action_id)||typeof v.replayed!=='boolean')throw new Error('Penyimpanan RTL belum dikonfirmasi.')
 return v.action_id
}
