import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
test('evaluation registers reuse existing record and export actions and filter stale scope',()=>{
 const op=read('components/OppeAuditWorkspace.tsx'),fp=read('components/FppeEvaluationWorkspace.tsx')
 assert.match(op,/label="Register riwayat evaluasi OPPE" dataFirst/)
 assert.match(op,/Number\(assessment.period_year\) !== year/)
 assert.match(op,/exportOppePdf\(assessment\)/)
 assert.match(fp,/label="Register evaluasi FPPE" dataFirst/)
 assert.match(fp,/roomRef.current===roomId/)
 assert.match(fp,/Number\(row.room_id\)!==roomId/)
 assert.match(fp,/exportFppePdf\(record\)/)
 assert.match(fp,/eventRevision.current&&String\(activeRef.current\?\.id\)===evaluationId/)
})
