import assert from 'node:assert/strict'
import test from 'node:test'
import { buildCacheKey, tokenCount } from '../supabase/functions/aureka-tanya/session-cache.ts'

test('the key sorts fingerprints without mutating callers and separates scope and exact prompts', async () => {
  const params = { moduleSlug: 'riset_statistik', unitScope: 'ICU', periodScope: '2026', fileHashes: ['b', 'a'], prompt: 'Bandingkan A dan a', context: 'profile-1' }
  const key = await buildCacheKey(params)
  assert.match(key, /^[0-9a-f]{64}$/)
  assert.deepEqual(params.fileHashes, ['b', 'a'])
  assert.equal(await buildCacheKey({ ...params, fileHashes: ['a', 'b'], unitScope: ' icu ' }), key)
  for (const patch of [{ prompt: 'bandingkan a dan a' }, { periodScope: '2025' }, { context: 'profile-2' }, { unitScope: 'IGD' }, { fileHashes: ['a'] }, { moduleSlug: 'clinical_pathway' }]) {
    assert.notEqual(await buildCacheKey({ ...params, ...patch }), key)
  }
})

test('token usage accepts only bounded provider counts', () => {
  assert.equal(tokenCount(850), 850)
  for (const value of ['850', NaN, -1, 1.5, 1_000_001, undefined]) assert.equal(tokenCount(value), 0)
})
