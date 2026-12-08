import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {publicAggregate,publicInm,liveDomains,closedCandidatePeriods} from '../supabase/functions/aureka-public-dashboard/public-feed.ts'
import {NATIONAL_INDICATORS} from '../lib/aureka/national-indicators.ts'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('public projection only accepts the current three metric domains and canonical labels',()=>{
 assert.deepEqual(liveDomains,['inm','safety','risk'])
 assert.deepEqual(publicAggregate({period:'2026',payload:{monthly:[{label:'2026-01',count:7,patient:'private'}],actions:[{label:'Terbuka',count:1},{label:'Ditutup',count:9}],other:[{label:'private',count:100}]}},'safety'),{period:'2026',payload:{monthly:[{label:'2026-01',count:7}]}})
 assert.equal(publicAggregate({period:'2026',payload:{classifications:[{label:'free text',count:8}]}},'safety'),null)
 assert.equal(publicAggregate({period:'Posisi 2026-12-08 / tren 2026',payload:{levels:[{label:'Tinggi',count:4},{label:'Sedang',count:12}]}},'risk'),null)
})
test('INM projection retains canonical engine, strips raw profile source and suppresses insufficient observations',()=>{
 const results=NATIONAL_INDICATORS.map(([code,title])=>({profile:{code,title,indicator_type:'INM',target_value:80,target_operator:'>='},continuous:false,monthly:[{month:1,validatedRecords:1,rate:90,numerator:9,denominator:10},{month:2,validatedRecords:1,rate:50,numerator:1,denominator:2}]}))
 const output=publicInm(results,2026,1)
 assert.equal(output.payload.indicators.length,13)
 assert.equal(output.payload.indicators[0].source,'Indikator Mutu tervalidasi · 2026-01')
 assert.throws(()=>publicInm(results,2026,2),/Belum ada/)
})
test('fixed read-only API excludes visitor filters and source RPCs are service-only',()=>{
 const edge=read('supabase/functions/aureka-public-dashboard/index.ts')
 const sql=read('supabase/migrations/20261208100000_public_live_dashboard.sql')
 assert.match(edge,/req.method!=='GET'\|\|new URL\(req.url\).search/)
 assert.match(edge,/readIndicatorResultDataset\(service,year,null,signal,true\)/)
 assert.match(edge,/before.fingerprint!==after.fingerprint/)
 assert.doesNotMatch(edge,/\.insert\(|\.update\(|\.delete\(|aureka_register_inm_server_attestation|aureka_auto_sync_public_snapshot/)
 assert.match(sql,/i.status in \('submitted','under_review','investigation','closed'\)/)
 assert.match(sql,/publication_safe_partition/)
 for(const name of ['aureka_live_dashboard_periods\\(\\)','aureka_live_dashboard_inm_scope\\(integer\\)','aureka_live_dashboard_aggregates\\(\\)'])assert.match(sql,new RegExp('revoke all on function public\\.'+name+' from public,anon,authenticated'))
})

test('latest closed periods only, deduplicated and ordered by local reporting timezone',()=>{
 const now=new Date('2026-11-30T17:00:00Z')
 assert.deepEqual(closedCandidatePeriods(['2026-10','2026-12','2026-11'],now),['2026-11','2026-10'])
 assert.deepEqual(closedCandidatePeriods(['2026-11','2026-11'],now),['2026-11'])
 assert.throws(()=>closedCandidatePeriods(['2026-13'],now),/Invalid/)
 assert.throws(()=>closedCandidatePeriods(['2026-01','2026-02','2026-03','2026-04'],now),/Invalid/)
})
