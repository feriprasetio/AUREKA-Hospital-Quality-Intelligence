const obj=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0
const str=(v:unknown):v is string=>typeof v==='string'
const date=(v:unknown)=>typeof v==='string'&&Number.isFinite(Date.parse(v))
export type AttendanceRow={id:string;attendee_name:string;attendance_status:string;attendance_at:string|null;invitee_id:string|null;staff_id:string|null;live:boolean}
export type MeetingEvidence={meeting_id:string;basis:'meeting_evidence_v1';invited:number;accepted:number;attendance_records:number;present_records:number;present_invitees:number;linked_staff_records:number;stale_links:number;finalized_minutes:boolean;actions:number;verified_actions:number;rows:AttendanceRow[]}
export function parseMeetingEvidence(v:unknown,id:string):MeetingEvidence{
 const fail=()=>new Error('Bukti rapat tidak sesuai identitas atau kontrak sumber.')
 if(!obj(v)||v.meeting_id!==id||v.basis!=='meeting_evidence_v1'||typeof v.finalized_minutes!=='boolean'||!['invited','accepted','attendance_records','present_records','present_invitees','linked_staff_records','stale_links','actions','verified_actions'].every(k=>count(v[k]))||!Array.isArray(v.rows))throw fail()
 const d=v as MeetingEvidence
 if(d.accepted>d.invited||d.present_records>d.attendance_records||d.present_invitees>Math.min(d.invited,d.present_records)||d.linked_staff_records>d.present_records||d.linked_staff_records+d.stale_links>d.attendance_records||d.verified_actions>d.actions||d.rows.length!==Math.min(100,d.attendance_records))throw fail()
 const ids=new Set<string>()
 for(const a of d.rows){
  if(!obj(a)||!str(a.id)||!str(a.attendee_name)||!['hadir','izin','sakit','tanpa_keterangan'].includes(a.attendance_status)||!(a.attendance_at===null||date(a.attendance_at))||!(a.staff_id===null||str(a.staff_id))||!(a.invitee_id===null||str(a.invitee_id))||typeof a.live!=='boolean'||(a.live&&(!a.staff_id||a.attendance_status!=='hadir'||!a.attendance_at))||ids.has(a.id))throw fail()
  ids.add(a.id)
 }
 return d
}
export type MeetingLinkPreview={attendance_id:string;staff_id:string;display_name:string;employee_code:string;source_digest:string;attendee_name:string;linked:boolean}
export function parseMeetingLink(v:unknown,id:string,code:string,linked:boolean):MeetingLinkPreview{
 if(!obj(v)||v.attendance_id!==id||v.employee_code!==code||!str(v.staff_id)||!str(v.display_name)||!str(v.attendee_name)||typeof v.source_digest!=='string'||!/^([a-f0-9]{64})$/.test(v.source_digest)||v.linked!==linked)throw new Error('Konfirmasi identitas kehadiran tidak sesuai.')
 return v as MeetingLinkPreview
}
export type StaffMeetingHistory={staff_id:string;total:number;rows:{id:string;meeting_code:string;title:string;meeting_date:string}[]}
export function parseStaffMeetingHistory(v:unknown,id:string):StaffMeetingHistory{
 if(!obj(v)||v.staff_id!==id||!count(v.total)||!Array.isArray(v.rows)||v.rows.length!==Math.min(100,v.total)||!v.rows.every(x=>obj(x)&&str(x.id)&&str(x.meeting_code)&&str(x.title)&&date(x.meeting_date))||new Set(v.rows.map(x=>x.id)).size!==v.rows.length)throw new Error('Riwayat rapat tidak sesuai identitas staf.')
 return v as StaffMeetingHistory
}
