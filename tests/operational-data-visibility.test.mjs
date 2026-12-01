import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
test('patient care operational preview includes ready records by default, with explicit official-only option',()=>{
 const s=read('components/patient-registry/PatientCarePatternPanel.tsx')
 assert.match(s,/\[ready,setReady\]=useState\(true\)/)
 assert.match(s,/p_include_ready:scope\.ready/)
 assert.match(s,/value="validated">Tervalidasi/)
 assert.match(s,/bukan hasil resmi OPPE atau publikasi/)
 assert.match(s,/data&&!ready&&data\.records===0/)
})
test('quality results retain ready preview even after partial official validation',()=>{
 const s=read('components/QualityResultsWorkspace.tsx')
 assert.match(s,/includeReadyPreference \?\? \(rawReadyCount > 0\)/)
 assert.match(s,/initialDashboardFocus\?\.preview \?\? null/)
 assert.match(s,/const officialIndicatorResults = useMemo\(\(\) => calculateIndicatorResultsForProfiles\(\s*indicatorData\.profiles, indicatorData\.rows, year,\s*\)/)
})
