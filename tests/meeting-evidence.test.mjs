import test from 'node:test'
import assert from 'node:assert/strict'
import {parseMeetingEvidence,parseMeetingLink,parseStaffMeetingHistory} from '../lib/aureka/meeting-evidence.ts'
const row={id:'a',attendee_name:'Synthetic',attendance_status:'hadir',attendance_at:'2026-11-29T10:00:00Z',invitee_id:'i',staff_id:'s',live:true}
const d={meeting_id:'m',basis:'meeting_evidence_v1',invited:2,accepted:2,attendance_records:1,present_records:1,present_invitees:1,linked_staff_records:1,stale_links:0,finalized_minutes:false,actions:1,verified_actions:0,rows:[row]}
test('meeting evidence refuses invitations counted as presence and wrong scope',()=>{
 assert.deepEqual(parseMeetingEvidence(d,'m'),d)
 assert.throws(()=>parseMeetingEvidence(d,'other'))
 for(const bad of [{present_invitees:2},{linked_staff_records:2},{stale_links:1},{verified_actions:2},{rows:[{...row,attendance_status:'izin'}]}])assert.throws(()=>parseMeetingEvidence({...d,...bad},'m'))
})
test('preview is distinct from confirmed link and bound to attendance',()=>{
 const x={attendance_id:'a',staff_id:'s',employee_code:'E01',display_name:'Synthetic',attendee_name:'Synthetic',source_digest:'a'.repeat(64),linked:false}
 assert.deepEqual(parseMeetingLink(x,'a','E01',false),x)
 assert.throws(()=>parseMeetingLink(x,'a','E01',true))
 assert.throws(()=>parseMeetingLink(x,'b','E01',false))
})
test('staff history does not double count meetings',()=>{
 const x={id:'m',meeting_code:'M1',title:'Synthetic meeting',meeting_date:'2026-11-29'}
 assert.equal(parseStaffMeetingHistory({staff_id:'s',total:1,rows:[x]},'s').total,1)
 assert.throws(()=>parseStaffMeetingHistory({staff_id:'s',total:2,rows:[x,x]},'s'))
})
