import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('CP PDF import uses the local validated reader and never uploads the original file', () => {
  const panel = read('components/ClinicalPathwayTextMiningPanel.tsx')
  assert.match(panel, /type="file" accept="\.pdf,application\/pdf"/)
  assert.match(panel, /readLocalDocument\(file, \{ requireCompletePdfText: true \}\)/)
  assert.match(panel, /file\.size > MAX_LOCAL_FILE_BYTES/)
  assert.match(panel, /setSoap\(parsed\.extractedText\)/)
  assert.doesNotMatch(panel, /fetch\(|\.upload\(|localStorage|sessionStorage|createObjectURL/)
  const reader = read('lib/aureka/local-documents.ts')
  assert.match(reader, /requireCompleteText && pageLines\.length === 0/)
  assert.match(reader, /if \(requireCompleteText\) throw new Error\('Teks PDF/)
})

test('imported SOAP needs review, stale imports are ignored, and edits invalidate suggestions', () => {
  const panel = read('components/ClinicalPathwayTextMiningPanel.tsx')
  assert.match(panel, /if \(!isCurrent\(\)\) return/)
  assert.match(panel, /setPdfReviewed\(false\)/)
  assert.match(panel, /pdfSource && !pdfReviewed/)
  assert.match(panel, /setSoap\(event\.target\.value\); setPdfReviewed\(false\); resetSuggestions\(\)/)
  const workspace = read('components/ClinicalPathwayWorkspace.tsx')
  assert.match(workspace, /key=\{JSON\.stringify\(\[form\.id, form\.template\.code, form\.room_id, form\.source_quality_record_id, form\.medical_record_no, form\.patient_name, form\.admission_date, inputMode, !isAdmin && form\.status === 'validated'\]\)\}/)
})
