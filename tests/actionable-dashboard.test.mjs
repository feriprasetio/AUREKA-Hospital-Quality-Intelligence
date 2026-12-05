import test from 'node:test'
import assert from 'node:assert/strict'
import {localDay,parsePicMonth,parseSafetySnapshot,picProgress,summarizePic,summarizeTargets,matchesTarget,dashboardActionView,dashboardActionStatus} from '../lib/aureka/actionable-dashboard.ts'
const row=(id,room,records,first=null)=>({user_id:id,room_id:room,pic_name:'Synthetic PIC',room_name:'Synthetic unit',records,first_input_at:first,last_input_at:first})
test('PIC count uses unique people, retains partial assignments and no fabricated target',()=>{
 const rows=[row('a',1,2,'2026-11-01T18:00:00Z'),row('a',2,0),row('b',1,0)]
 const s=summarizePic(rows);assert.equal(s.total,2);assert.equal(s.reported,1);assert.equal(s.missing,1);assert.equal(s.partial,1)
 assert.equal(localDay('2026-11-01T18:00:00Z'),'2026-11-02')
 const progress=picProgress(rows,'2026-11-01','2026-11-02');assert.equal(progress[0].value,0);assert.equal(progress[1].value,1);assert.equal(progress[2].value,null)
 assert.equal(summarizePic([]).total,0)
})
test('percentage uses all active profiles and unknown is separate from failure',()=>{
 assert.deepEqual(summarizeTargets([true,false,null,null]),{total:4,met:1,miss:1,unknown:2,percentage:25})
 assert.equal(summarizeTargets([null]).percentage,null)
 assert.equal(matchesTarget(null,'miss'),false);assert.equal(matchesTarget(null,'unknown'),true)
})
test('contracts reject wrong scopes and impossible counts',()=>{
 const good={month:'2026-11-01',generated_at:'2026-11-01T00:00:00Z',scope_complete:true,rows:[row('a',1,0)]}
 assert.equal(parsePicMonth(good,good.month,1).rows.length,1)
 assert.throws(()=>parsePicMonth(good,good.month,2))
 assert.throws(()=>parsePicMonth({...good,rows:[...good.rows,...good.rows]},good.month,1))
 const safe={year:2026,generated_at:good.generated_at,latest:null,draft_count:1,submitted_count:0,fmea_candidates:0}
 assert.equal(parseSafetySnapshot(safe,2026).draft_count,1)
 assert.throws(()=>parseSafetySnapshot({...safe,fmea_candidates:1},2026))
})

test('PIC timestamps are consistent and ordered by actual time across offsets',()=>{
 const early='2026-11-02T00:15:00+08:00'
 const late='2026-11-01T17:30:00Z'
 const rows=[row('a',1,1,early),row('a',2,1,late)]
 const summary=summarizePic(rows).people[0]
 assert.equal(summary.first,early)
 assert.equal(summary.last,late)
 assert.equal(picProgress(rows,'2026-11-01','2026-11-02')[0].value,1)
 const response={month:'2026-11-01',generated_at:late,scope_complete:true}
 assert.throws(()=>parsePicMonth({...response,rows:[{...row('a',1,0),first_input_at:early}]},response.month,1))
 assert.throws(()=>parsePicMonth({...response,rows:[{...row('a',1,1,late),last_input_at:early}]},response.month,1))
})


test('action queue distinguishes positive, zero and unavailable without combining unlike units',()=>{
 const items=[{id:'clear',count:0},{id:'unknown',count:null},{id:'active',count:12},{id:'unread',count:undefined},{id:'active2',count:1}]
 const result=dashboardActionView(items)
 assert.deepEqual(result.counts,{all:5,attention:2,unknown:2,clear:1})
 assert.deepEqual(result.items.map(x=>x.id),['active','active2','unknown','unread','clear'])
 assert.deepEqual(dashboardActionView(items,'attention').items.map(x=>x.id),['active','active2'])
 assert.deepEqual(dashboardActionView(items,'unknown').items.map(x=>x.id),['unknown','unread'])
 assert.deepEqual(dashboardActionView(items,'clear').items.map(x=>x.id),['clear'])
 assert.equal(dashboardActionStatus(0),'clear')
 assert.equal(dashboardActionStatus(null),'unknown')
 assert.equal(dashboardActionView([]).counts.all,0)
})
