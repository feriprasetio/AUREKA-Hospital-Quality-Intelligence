import assert from 'node:assert/strict'
import test from 'node:test'
import { distillFileForAgent } from '../lib/nara/file-distiller.ts'
import { buildCacheKey, buildNaraContext } from '../lib/nara/token-router.ts'

test('CSV compression removes over 85% of estimated input tokens in a representative table', async () => {
  const content = 'Kepatuhan;Catatan\n' + Array.from({ length: 90 }, (_, i) => `80%;Catatan per baris ${i}`).join('\n')
  const result = await distillFileForAgent(new File([content], 'mutu.csv'))
  assert.ok(result.distilledTokens / result.estimatedRawTokens < 0.15)
  assert.equal(result.samples.length, 6)
  assert.equal(result.samples.at(-1)[1], 'Catatan per baris 89')
  assert.doesNotMatch(result.distilledContext, /Catatan per baris/)
  assert.deepEqual(buildNaraContext({ unit: 7, period: 2026, module: 'mutu_indikator', attachment: result.summary }), {
    room_id: 7, period_scope: 2026, module_slug: 'mutu_indikator',
    attachment_summary: { rowCount: 90, columnCount: 2, metrics: [{ metric: 'kepatuhan', count: 90, average: 80 }] },
  })
})

test('cache key is deterministic for reordered fingerprints and distinct for different room scopes', async () => {
  const params = { moduleSlug: 'clinical_pathway', unitScope: ' ICU ', periodScope: '2026', fileHashes: ['002', '001'], prompt: ' Analisis LOS ', context: 'auth-revision-1' }
  const key = await buildCacheKey(params)
  assert.equal(key, await buildCacheKey({ ...params, unitScope: 'icu', fileHashes: [...params.fileHashes].reverse() }))
  assert.notEqual(key, await buildCacheKey({ ...params, unitScope: 'IGD' }))
  assert.deepEqual(params.fileHashes, ['002', '001'])
})

test('JSON records preserve a local sample but send only recognized aggregate metrics', async () => {
  const json = JSON.stringify(Array.from({ length: 5 }, () => ({ Capaian: '70%', Catatan: 'contoh lokal' })))
  const result = await distillFileForAgent(new File([json], 'data.json'))
  assert.equal(result.samples.length, 5)
  assert.match(result.samples[0][1], /contoh lokal/)
  assert.deepEqual(result.summary.metrics, [{ metric: 'capaian', count: 5, average: 70 }])
  assert.doesNotMatch(result.distilledContext, /contoh/)
})
