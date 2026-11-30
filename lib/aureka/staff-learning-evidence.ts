export type LearningRow={participant_id:string;event_id:string;title:string;event_type:string;room_id:number|null;start_at:string|null;end_at:string|null;assessments:number;passed_assessments:number;not_passed_assessments:number;later_oppe:number;later_fppe:number}
export type StaffLearningEvidence={staff_id:string;basis:'recorded_assessment_temporal_followup_v1';window_days:180;total:number;rows:LearningRow[]}
const obj=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const n=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0
const s=(v:unknown):v is string=>typeof v==='string'&&v.trim().length>0
const date=(v:unknown)=>v===null||(s(v)&&Number.isFinite(Date.parse(v)))
export function parseStaffLearningEvidence(v:unknown,id:string):StaffLearningEvidence{
 const fail=()=>new Error('Bukti pembelajaran tidak sesuai kontrak identitas atau cakupan.')
 if(!obj(v)||v.staff_id!==id||v.basis!=='recorded_assessment_temporal_followup_v1'||v.window_days!==180||!n(v.total)||!Array.isArray(v.rows)||v.rows.length!==Math.min(100,v.total))throw fail()
 const ids=new Set<string>()
 for(const row of v.rows){
  if(!obj(row)||!s(row.participant_id)||!s(row.event_id)||!s(row.title)||!s(row.event_type)||!(row.room_id===null||(n(row.room_id)&&row.room_id>0))||!date(row.start_at)||!date(row.end_at)||!n(row.assessments)||!n(row.passed_assessments)||!n(row.not_passed_assessments)||!n(row.later_oppe)||!n(row.later_fppe)||row.passed_assessments+row.not_passed_assessments>row.assessments||(row.end_at===null&&(row.later_oppe!==0||row.later_fppe!==0))||ids.has(row.participant_id))throw fail()
  ids.add(row.participant_id)
 }
 return v as StaffLearningEvidence
}
