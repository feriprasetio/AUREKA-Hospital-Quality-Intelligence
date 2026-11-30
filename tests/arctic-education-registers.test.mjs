import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('education registers preserve scoped participant and certificate actions',()=>{
 const iht=read('components/InHouseTrainingWorkspace.tsx'),so=read('components/StudentOrientationWorkspace.tsx')
 assert.match(iht,/label="Register peserta dan presensi IHT"/)
 assert.match(iht,/visibleParticipants.map/)
 assert.match(iht,/validateTrainingDetail\(event.id,p.data,c.data\)/)
 assert.match(iht,/markPresent\(p\)/)
 assert.match(iht,/issueCertificate\(p\)/)
 assert.match(so,/label="Register orientasi mahasiswa"/)
 assert.match(so,/loadedYear===selectedYear/)
 assert.match(so,/seq===request.current&&scopeRef.current===selectedYear/)
 assert.match(so,/reserve_student_orientation_certificate/)
 assert.match(so,/freeze_browser_certificate_snapshot/)
 assert.match(so,/row.saved.event_id!==event.id/)
})
