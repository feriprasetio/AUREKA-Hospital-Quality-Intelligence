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
test('publication source invokes server calculator without browser recomputation fallback',()=>{
 const source=read('lib/aureka/public-publication-reader.ts')
 assert.match(source,/functions\.invoke\('aureka-inm-calculate'/)
 assert.doesNotMatch(source,/calculateIndicatorResultsForProfiles|readIndicatorResultDataset/)
})

test('browser and unattended sync reuse the server-only publication reader',()=>{
 const browser=read('lib/aureka/public-publication-source.ts')
 const shared=read('lib/aureka/public-sync-client.ts')
 assert.match(browser,/loadPublicInmFrom\(aurekaSupabase,year,month,signal\)/)
 assert.match(shared,/loadPublicInmFrom\(client,/)
 for(const code of [browser,shared])assert.doesNotMatch(code,/calculateIndicatorResultsForProfiles|readIndicatorResultDataset/)
})
