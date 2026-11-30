import test from 'node:test'
import assert from 'node:assert/strict'
import {parseApprovedEncounterJourney} from '../lib/aureka/approved-encounter-journey.ts'
const fixture=()=>({record_id:'r',room_id:6,encounter_id:'e',basis:'approved_exact_source_links_v1',admission_day:'2026-01-01',discharge_day:'2026-01-03',total:2,events:[{kind:'logbook',id:'r',source_id:'r',room_id:6,event_date:'2026-01-01',date_basis:'Tanggal record',status:'validated',unit:'IGD'},{kind:'consultation',id:'c',source_id:'r',room_id:6,event_date:'2026-01-02',date_basis:'Tanggal konsultasi tercatat',status:'matched',unit:'IGD'}]})
test('approved journey preserves exact source and date meaning',()=>assert.equal(parseApprovedEncounterJourney(fixture(),'r','e',6).events.length,2))
test('approved journey rejects mismatched scope, unlinked references, duplicates and invalid dates',()=>{
 for(const change of [x=>x.room_id=7,x=>x.events[1].source_id='unlinked',x=>x.events[1]=x.events[0],x=>x.events[1].event_date='2026-02-30',x=>x.events[1].date_basis='Tanggal keluar',x=>x.total=3,x=>x.events[1].room_id=7,x=>x.encounter_id='other']){
  const x=fixture();change(x);assert.throws(()=>parseApprovedEncounterJourney(x,'r','e',6))
 }
})
