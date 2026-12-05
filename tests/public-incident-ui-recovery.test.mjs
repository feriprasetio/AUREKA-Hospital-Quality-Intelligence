import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const report=readFileSync(new URL('../components/patient-safety/PublicIncidentReport.tsx',import.meta.url),'utf8')
test('QR lookup is a bounded read while submission is never retried automatically',()=>{
 assert.match(report,/readWithDeadline\(signal=>aurekaSupabase.rpc\('aureka_public_report_link_info'/)
 assert.match(report,/if \(state!=='form'\|\|submitInFlight.current/)
 assert.match(report,/await aurekaSupabase.rpc\('aureka_public_submit_incident'/)
 assert.match(report,/data\?\.ok!==true\|\|typeof data.reference!=='string'/)
 assert.match(report,/setState\('uncertain'\)/)
 assert.match(report,/disabled=\{state !== 'form'\}/)
 assert.doesNotMatch(report,/localStorage|sessionStorage/)
})
test('QR form distinguishes missing links and connection failures and checks actual dates',()=>{
 assert.match(report,/Kode QR diperlukan/)
 assert.match(report,/state === 'unavailable'/)
 assert.match(report,/onClick=\{\(\)=>setAttempt\(v=>v\+1\)\}/)
 assert.match(report,/toISOString\(\).slice\(0,10\)!==date\|\|date>today\(\)/)
 assert.match(report,/TYPES.includes\(f.A7\)/)
 assert.match(report,/Jangan tulis nama atau No. RM pasien/)
 assert.match(report,/fieldset disabled=\{state!=='form'\}/)
})
