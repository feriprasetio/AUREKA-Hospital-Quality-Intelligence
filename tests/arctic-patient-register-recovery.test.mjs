import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const source=readFileSync(new URL('../components/patient-registry/PatientIndexTab.tsx',import.meta.url),'utf8')
test('patient list uses one scoped, exact-count request and discards aborted requests',()=>{
 assert.match(source,/controller\.abort\(\)/)
 assert.match(source,/if \(controller\.signal\.aborted\) return/)
 assert.match(source,/const roomId = lockRoomScope \? initialRoomId : selectedRoomId/)
 assert.match(source,/p_room: roomId/)
 assert.match(source,/count: 'exact'/)
 assert.match(source,/\.range\(offset, offset \+ 24\)/)
 assert.doesNotMatch(source,/aureka_patient_index_(?:overview|summary|search)/)
})
test('patient directory preserves privacy and requests visit history by selected id',()=>{
 assert.match(source,/requestSensitiveAccess\('patient_identity'/)
 assert.match(source,/p_id: patient\.id/)
 assert.match(source,/PatientTimeline key=\{detail\.id\}/)
 assert.doesNotMatch(source,/localStorage|sessionStorage/)
})
