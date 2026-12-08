import test from 'node:test'
import assert from 'node:assert/strict'
import { naraVisualTable, readNaraTables } from '../lib/nara-artifacts.ts'
import { buildCsvTable } from '../lib/aureka/csv-export.ts'

test('extracts multiple response tables with escaped pipes, leaving narrative and code intact', () => {
  const result = readNaraTables('Hasil\n\n| Unit | Catatan |\n| :--- | ---: |\n| ICU | A \\| B |\n\nTindak lanjut\n\nKode | Status\n--- | ---\nA01 | Usulan\n\n~~~\nx | y\n--- | ---\na | b\n~~~')
  assert.deepEqual(result.tables, [
    { columns: ['Unit', 'Catatan'], rows: [['ICU', 'A | B']] },
    { columns: ['Kode', 'Status'], rows: [['A01', 'Usulan']] },
  ])
  assert.equal(result.summary, 'Hasil\n\n\nTindak lanjut\n\n\n~~~\nx | y\n--- | ---\na | b\n~~~')
})

test('preserves suppressed risk cells and uses the formula-safe CSV helper', () => {
  const table = naraVisualTable({
    chartType: 'risk_matrix', title: 'Risiko', series: [],
    data: [{ likelihood: 2, impact: 3, count: 'disembunyikan' }],
  })
  assert.deepEqual(table.rows, [['2', '3', 'disembunyikan']])
  assert.match(buildCsvTable(table.columns, [...table.rows, ['2', '4', '=1+1']]), /2;4;'=1\+1/)
})
