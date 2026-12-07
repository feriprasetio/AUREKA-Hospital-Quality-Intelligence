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
test('quality results always use entered rows, without a preview switch, and retain formal exports',()=>{
 const s=read('components/QualityResultsWorkspace.tsx')
 assert.match(s,/enteredQualityRows\(indicatorData\.rows\)/)
 assert.match(s,/indicatorData\.profiles, operationalRows, year, true/)
 assert.doesNotMatch(s,/includeReadyPreference|setIncludeReady|Hitung juga laporan yang belum divalidasi/)
 assert.match(s,/buildInmRows\(officialIndicatorResults/)
 assert.match(s,/const officialIndicatorResults = useMemo\(\(\) => calculateIndicatorResultsForProfiles\(\s*indicatorData\.profiles, indicatorData\.rows, year,\s*\)/)
})

test('record eligibility is independently available when the expensive exact preview fails',()=>{
 const s=read('components/quality/SuperadminBulkValidation.tsx')
 const start=s.indexOf('async function load(clearError=true)')
 const end=s.indexOf('async function loadExact()',start)
 assert.ok(start>=0&&end>start)
 const validation=s.slice(start,end)
 assert.match(validation,/aureka_superadmin_validation_preview/)
 assert.doesNotMatch(validation,/aureka_superadmin_exact_reconciliation_preview|Promise\.all/)
 const exact=s.slice(end,s.indexOf('async function run()',end))
 assert.match(exact,/aureka_superadmin_exact_reconciliation_preview/)
 assert.doesNotMatch(exact,/setPreview\(null\)/)
})
