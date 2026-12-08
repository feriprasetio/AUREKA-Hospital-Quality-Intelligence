import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=(p)=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('Edge INM calculator mirrors the canonical indicator and publication engines',()=>{
 for(const file of ['quality-results-engine.ts','indicator-engine.ts','outpatient-logbook.ts','public-publication-engine.ts','national-indicators.ts','pagination.ts']){
  assert.equal(read('supabase/functions/aureka-inm-calculate/'+file),read('lib/aureka/'+file),file+' has drifted; regenerate and redeploy the Edge calculator')
 }
 const dataset=read('lib/aureka/quality-result-dataset.ts').replace("from '@supabase/supabase-js'","from 'https://esm.sh/@supabase/supabase-js@2.57.0'").replace("from '@/lib/aureka/pagination'","from './pagination.ts'").replace("from '@/lib/aureka/quality-results-engine'","from './quality-results-engine.ts'")
 assert.equal(read('supabase/functions/aureka-inm-calculate/quality-result-dataset.ts'),dataset)
})
test('both private calculator and public read endpoint reuse canonical server engine',()=>{
 const edge=read('supabase/functions/aureka-public-dashboard/index.ts')
 const browser=read('lib/aureka/public-live-feed.ts')
 assert.match(edge,/readIndicatorResultDataset\(null,year,null,signal,true,'validated',undefined,async/)
 assert.match(edge,/calculateIndicatorResultsForProfiles/)
 assert.match(browser,/functions\/v1\/aureka-public-dashboard/)
 assert.doesNotMatch(browser,/calculateIndicatorResultsForProfiles|readIndicatorResultDataset|SUPABASE_SERVICE_ROLE_KEY/)
 assert.match(read('supabase/functions/aureka-inm-calculate/index.ts'),/readIndicatorResultDataset\(userClient,year,null,req.signal,true\)/)
})
