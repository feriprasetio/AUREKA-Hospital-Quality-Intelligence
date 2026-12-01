import test from 'node:test'
import assert from 'node:assert/strict'
import { reportingSnapshot, reportingPeriodState,latestClosedReportingPeriod,reportingCsvCell } from '../lib/aureka/spm-reporting.ts'
const year=2026,month=11
const rooms=[{id:3,name:'Ambulans',code:'AMB'},{id:22,name:'Anak',code:'A'},{id:23,name:'Bedah',code:'B'},{id:99,name:'Tidak wajib',code:'X'}]
const i=(id,group_name,owner_room_id,source_mode='standalone')=>({id,code:id,title:id,group_name,owner_room_id,source_mode,profile_year:year,calculation_config:{method:'ratio',result_unit:'proporsi'},target_value:1})
const indicators=[i('A','Ambulans',3),i('B','Instalasi Rawat Inap',null),i('C','Instalasi Rawat Inap',null,'quality_linked'),i('D','Instalasi Rawat Inap',null,'quality_denominator_linked'),i('E','Belum dipetakan',null)]
const row=(indicator_id,room_id,status,input_json,period_month=month)=>({indicator_id,room_id,status,input_json,period_month,profile_year:year,updated_at:'2026-11-30T00:00:00Z'})
test('reporting obligations count unit grain, exclude shared and unmapped and non-obligated units',()=>{
 const r=reportingSnapshot(indicators,[],rooms,year,month)
 assert.equal(r.units.length,3);assert.equal(r.total.expected,3);assert.equal(r.total.missing,3);assert.equal(r.unmapped.length,1);assert.equal(r.shared.length,2);assert.ok(r.units.every(u=>u.state==='none'))
})
test('reporting isolates inpatient units and months, does not use installation aggregate for room',()=>{
 const r=reportingSnapshot(indicators,[row('B',null,'validated',{numerator:1,denominator:1}),row('B',22,'validated',{numerator:1,denominator:1}),row('B',23,'submitted',{numerator:1,denominator:1},10)],rooms,year,month)
 assert.equal(r.total.reported,1);assert.equal(r.units.find(u=>u.room.id===23).state,'none');assert.equal(r.units.find(u=>u.room.id===22).validated,1)
})
test('zero is reported, draft is not submitted, invalid submitted needs correction, target is distinct',()=>{
 const r=reportingSnapshot(indicators,[row('A',null,'submitted',{numerator:0,denominator:1}),row('B',22,'draft',{numerator:1,denominator:1}),row('B',23,'validated',{numerator:2,denominator:1})],rooms,year,month)
 assert.equal(r.total.reported,2);assert.equal(r.total.draft,1);assert.equal(r.total.validated,0);assert.equal(r.total.review,1);assert.equal(r.total.notMet,1);assert.equal(r.units.find(u=>u.room.id===23).state,'review');assert.equal(r.units.find(u=>u.room.id===3).state,'complete')
})
test('authorized room scope excludes other rooms and prior years',()=>{
 const r=reportingSnapshot([...indicators,{...indicators[0],id:'old',profile_year:2025}],[],[rooms[1]],year,month)
 assert.equal(r.total.expected,1);assert.equal(r.units[0].room.id,22)
})
test('reporting dates use WIB and CSV prevents formula injection',()=>{
 const now=new Date('2026-12-01T00:00:00+07:00')
 assert.equal(reportingPeriodState(2026,11,now),'closed');assert.equal(reportingPeriodState(2026,12,now),'ongoing');assert.equal(reportingPeriodState(2027,1,now),'future')
 assert.deepEqual(latestClosedReportingPeriod(new Date('2027-01-01T00:00:00+07:00')),{year:2026,month:12})
 assert.equal(reportingCsvCell('=SUM(1,2)'),'"\'=SUM(1,2)"')
 assert.equal(reportingCsvCell('a"b'),'"a""b"')
})

import {reportingMonths,reportingFrequency,reportingRoomApplicable} from '../lib/aureka/spm-schedule.ts'
test('2026 workbook schedules use period end months, not observed data',()=>{
 for(const code of ['SPM-006','SPM-014','SPM-025','SPM-045','SPM-052','SPM-056','SPM-059','SPM-063','SPM-076','SPM-080','SPM-082'])assert.deepEqual(reportingMonths({code,profile_year:2026}),[3,6,9,12])
 assert.deepEqual(reportingMonths({code:'SPM-077',profile_year:2026}),[2,4,6,8,10,12]);assert.deepEqual(reportingMonths({code:'SPM-078',profile_year:2026}),[4,8,12]);assert.deepEqual(reportingMonths({code:'SPM-084',profile_year:2026}),[6,12]);assert.equal(reportingFrequency({code:'SPM-001',calculation_config:{reporting_months:[12]}}),'Tahunan');assert.equal(reportingMonths({code:'SPM-011',profile_year:2026}),null)
})
test('off-schedule and centralized obligations are not missing PIC reports',()=>{
 const quarterly={...i('SPM-006','Ambulans',3),code:'SPM-006'};const central={...i('SPM-025','Instalasi Rawat Inap',null),code:'SPM-025'}
 const r=reportingSnapshot([quarterly,central],[],rooms,year,11);assert.equal(r.total.expected,0);assert.equal(r.units[0].state,'not_due');assert.equal(r.central.length,1)
 assert.equal(reportingSnapshot([quarterly,central],[],rooms,year,12).total.expected,1);assert.equal(reportingRoomApplicable({code:'SPM-020'},22),false);assert.equal(reportingRoomApplicable({code:'SPM-026'},24),true)
})
