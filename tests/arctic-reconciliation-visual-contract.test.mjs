import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const source=readFileSync(new URL('../components/QualityReconciliationWorkspace.tsx',import.meta.url),'utf8')
test('reconciliation work queues have named keyboard-scrollable table regions and accessible draft controls',()=>{
  assert.match(source,/label="Antrean rekonsiliasi respons indikator" dataFirst=\{dataFirst\}/)
  assert.match(source,/label="Antrean warning sumber workbook" dataFirst=\{dataFirst\}/)
  assert.equal((source.match(/data-ak-cards="off"/g)||[]).length,2)
  assert.match(source,/aria-label=\{"Opsi master untuk "\+item.indicator_title\}/)
  assert.match(source,/aria-label=\{"Alasan keputusan untuk "\+item.indicator_title\}/)
  assert.match(source,/aria-label=\{"Catatan telaah warning unit "\+item.room_name\}/)
  assert.match(source,/Terapkan rekonsiliasi\?/)
  assert.match(source,/Simpan hasil telaah\?/)
  assert.match(source,/draft.reason.trim\(\).length < 10/)
})
