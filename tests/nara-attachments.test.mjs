import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { distillFileForAgent } from '../lib/nara/file-distiller.ts'
import { readAttachmentSummary } from '../supabase/functions/aureka-tanya/attachment-summary.ts'

test('quoted multiline CSV yields only approved aggregate data for the provider', async () => {
  const text = 'Nama;Catatan;Kepatuhan;Capaian\r\n"Nama Pasien";"Baris 1\nBaris 2; ""kutipan""";50,5%;999999999\r\n' +
    Array.from({ length: 4 }, (_, index) => `Nama ${index};Catatan rahasia;75%;999999999`).join('\r\n')
  const file = new File([text], 'Rahasia.csv', { type: 'text/csv' })
  const distilled = await distillFileForAgent(file)
  assert.equal(distilled.fileHash, createHash('sha256').update(text).digest('hex'))
  assert.equal(distilled.columns.length, 4)
  assert.deepEqual(JSON.parse(distilled.distilledContext), {
    rowCount: 5, columnCount: 4, metrics: [{ metric: 'kepatuhan', count: 5, average: 70.1 }],
  })
  assert.doesNotMatch(distilled.distilledContext, /rahasia|pasien|999999999/i)
  assert.ok(distilled.distilledTokens < distilled.estimatedRawTokens)
})

test('rejects small, malformed and unsupported uploads', async () => {
  await assert.rejects(distillFileForAgent(new File(['target\n90%'], 'small.csv')), /minimal lima/)
  await assert.rejects(distillFileForAgent(new File(['nama,capaian\nA'], 'bad.csv')), /susunan header/)
  await assert.rejects(distillFileForAgent(new File(['raw'], 'record.docx')), /CSV, TSV, TXT, JSON, XLSX, atau PDF/)
  await assert.rejects(distillFileForAgent(new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'large.csv')), /5 MiB/)
})

test('gateway reconstructs only allowed aggregate fields and rejects invalid metrics', () => {
  const value = {
    rowCount: 10, columnCount: 2, fileName: 'local.csv',
    metrics: [{ metric: 'target', count: 7, average: 25.1234, excerpt: 'secret' }],
  }
  assert.deepEqual(readAttachmentSummary(value), {
    rowCount: 10, columnCount: 2, metrics: [{ metric: 'target', count: 7, average: 25.12 }],
  })
  for (const patch of [{ count: 4 }, { count: 11 }, { average: Infinity }, { metric: 'nama' }]) {
    assert.equal(readAttachmentSummary({ ...value, metrics: [{ ...value.metrics[0], ...patch }] }), null)
  }
})
