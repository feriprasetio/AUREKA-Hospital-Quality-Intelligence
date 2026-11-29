import test from 'node:test'
import assert from 'node:assert/strict'
import {parseApprovedEncounterAnalytics as parse} from '../lib/aureka/approved-encounter-analytics.ts'
const base={year:2026,room_id:null,as_of:'2027-02-01',basis:'approved_encounter_discharge_year_v1',encounters:3,source_records:4,los_mean_days:3.67,los_median_days:3,same_day:1,one_to_three:1,four_to_seven:0,eight_plus:1,mature_30d:3,overlap_or_same_day:2,eligible_observed_30d:1,repeat_observed_30d:1}
test('approved encounter analytics accepts distinct cohort and rejects wrong scope',()=>{
 assert.deepEqual(parse(base,2026,null),base)
 assert.throws(()=>parse(base,2026,6))
 for(const bad of [{source_records:2},{same_day:2},{repeat_observed_30d:2},{eligible_observed_30d:2},{los_mean_days:null},{as_of:'2026-02-30'}])assert.throws(()=>parse({...base,...bad},2026,null))
})
test('empty approved cohort reports unavailable LOS, never zero average',()=>{
 const empty={...base,encounters:0,source_records:0,los_mean_days:null,los_median_days:null,same_day:0,one_to_three:0,four_to_seven:0,eight_plus:0,mature_30d:0,overlap_or_same_day:0,eligible_observed_30d:0,repeat_observed_30d:0}
 assert.equal(parse(empty,2026,null).los_mean_days,null)
 assert.throws(()=>parse({...empty,los_mean_days:0},2026,null))
})
