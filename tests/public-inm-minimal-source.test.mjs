import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {readIndicatorResultDataset} from '../supabase/functions/aureka-inm-calculate/quality-result-dataset.ts'
import {calculateIndicatorResultsForProfiles} from '../supabase/functions/aureka-inm-calculate/quality-results-engine.ts'
const sql=readFileSync(new URL('../supabase/migrations/20261210000200_public_inm_minimal_source.sql',import.meta.url),'utf8')
test('minimal source keeps the existing service-only bounded cohort and projection',()=>{
 assert.match(sql,/r\.status='validated' and r\.archived_at is null/)
 assert.match(sql,/order by r\.created_at desc,r\.id offset p_offset limit p_limit/)
 assert.match(sql,/r\.room_id=11 or r\.record_date is null/)
 assert.match(sql,/exclude_from_profile_year_metrics/)
 assert.match(sql,/jsonb_typeof\(coalesce\(r\.core_data->'indicator_values'/)
 assert.match(sql,/end;\$function\$;/)
 assert.match(sql,/revoke all on function public\.aureka_live_dashboard_inm_page\(integer,integer,integer\) from public,anon,authenticated/)
 assert.match(sql,/grant execute on function public\.aureka_live_dashboard_inm_page\(integer,integer,integer\) to service_role/)
})
test('minimal source preserves canonical results for stored and fallback responses, dates, exclusions and waiting-time forms',async()=>{
 const profile={id:'ratio',room_id:1,code:'1.1',title:'Synthetic ratio',indicator_type:'INM',measurement_grain:'daily_metric',numerator_definition:'N',denominator_definition:'D',target_operator:'>=',target_value:80}
 const waiting={...profile,id:'waiting',room_id:11,code:'11.1',title:'Synthetic outpatient wait',schema_json:{threshold_minutes:60}}
 const profiles=[profile,waiting]
 const record=(id,overrides={})=>({id,room_id:1,profile_year:2026,record_date:'2026-02-01',created_at:'2026-02-01T00:00:00Z',status:'validated',indicator_values:{'1.1':{numerator:8,denominator:10}},source_import:{note:'discarded metadata'},form_fields:{'Tanggal Masuk':'2026-01-01',unused:'irrelevant'},review_rows:[],...overrides})
 const review=(id,fields={})=>({record_id:id,indicator_id:'ratio',review_status:'classified',response_code:1,response_label:'Synthetic response',raw_value:{numerator:2,denominator:4},...fields})
 const full=[
 record('stored',{review_rows:[review('stored')]}),
 record('by-id',{indicator_values:{ratio:{numerator:5,denominator:10}},review_rows:[review('by-id')]}),
 record('fallback',{indicator_values:{},review_rows:[review('fallback')]}),
 record('pending',{review_rows:[review('pending',{review_status:'pending'})]}),
 record('no-date',{record_date:null,form_fields:{'Tanggal Masuk':'2026-03-01'}}),
 record('excluded',{source_import:{exclude_from_profile_year_metrics:true,note:'discarded'}}),
 record('waiting',{room_id:11,indicator_values:{},form_fields:{Klinik:'Synthetic clinic',Dokter:'Synthetic provider','Waktu Tunggu Rawat Jalan (Menit)':30}})
 ]
 const slim=full.map(row=>({...row,
  source_import:row.source_import?.exclude_from_profile_year_metrics===true?{exclude_from_profile_year_metrics:true}:null,
  form_fields:row.room_id===11||!row.record_date?row.form_fields:null,
  review_rows:row.review_rows.map(review=>{
   const p=profiles.find(x=>x.id===review.indicator_id)
   const stored=row.indicator_values[p.code]??row.indicator_values[p.id]
   return stored&&typeof stored==='object'?{...review,response_code:null,response_label:null,raw_value:null}:review
  })
 }))
 const compute=async rows=>{
  const d=await readIndicatorResultDataset(null,2026,null,new AbortController().signal,true,'validated',undefined,async()=>({profiles,rows}))
  return calculateIndicatorResultsForProfiles(d.profiles,d.rows,2026,false)
 }
 const baseline=await compute(full)
 assert.equal(baseline[0].observations,4)
 assert.equal(baseline[0].annualNumerator,23)
 assert.equal(baseline[0].annualDenominator,34)
 assert.equal(baseline[1].observations,1)
 assert.equal(baseline[1].annualRate,100)
 assert.deepEqual(await compute(slim),baseline)
})
