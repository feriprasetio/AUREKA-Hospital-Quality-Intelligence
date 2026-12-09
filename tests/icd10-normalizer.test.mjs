import test from 'node:test'
import assert from 'node:assert/strict'
import { aggregateEpisodesToIcd10, diagnosisKey, parseEpisode, parseStackedDpjpDiagnosis as parse } from '../lib/aureka/icd10-normalizer.ts'

test('splits DPJP stacks, strips procedures, fixes known typos and preserves documented roles', () => {
  const items = parse('1. Diagnosis utama: thallasemia mayor pro trasnfusi PRC; 2. Diagnosa sekunder: Anemia gravis, COVID-19 + post-op SC')
  assert.deepEqual(items.map(({ code, role }) => [code, role]), [
    ['D56.1', 'primary'], ['D64.9', 'secondary'], ['U07.1', 'unspecified'],
  ])
  assert.equal(items[0].segments[0], 'thallasemia mayor pro trasnfusi PRC')
})

test('splits short acronym chains, deduplicates synonyms and scopes neonatal shorthand', () => {
  const items = parse('BBLR CB KMK IUGR SC', { unit: 'Perina' })
  assert.equal(items[0].code, 'P07.1')
  assert.deepEqual(items.find(item => item.code === 'P05.9').segments, ['KMK', 'IUGR'])
  assert.equal(items.find(item => item.segments.includes('SC')).code, 'UNMAPPED')
  assert.equal(parse('hipoglikemi', { unit: 'NICU' })[0].code, 'P70.4')
  assert.equal(parse('hipoglikemi', { unit: 'Dewasa' })[0].code, 'E16.2')
})

test('retains uncertain and negated mentions without promoting them to auto-coded diagnoses', () => {
  const items = parse('DD / DBD; pneumoniaa; HAP; SH; DBDX; tidak ada pneumonia')
  assert.deepEqual(items.map(({ code, status, role }) => [code, status, role]), [
    ['A91', 'suggested', 'suggested'], ['J18.9', 'suggested', 'suggested'],
    ['UNMAPPED', 'unmapped', 'unspecified'], ['UNMAPPED', 'unmapped', 'unspecified'],
    ['UNMAPPED', 'unmapped', 'unspecified'], ['UNMAPPED', 'unmapped', 'unspecified'],
  ])
  assert.deepEqual(items[0].segments, ['DD / DBD'])
})

test('keeps recorded codes with or without text and gives confirmed text priority over DD', () => {
  assert.deepEqual(parse(null, { explicitIcd10: 'I10 / Z00.0' }).map(item => item.code), ['I10', 'Z00.0'])
  const [dengue, recorded] = parse('DD/ DBD; Diagnosa Utama: DBD', { explicitIcd10: 'A91; I10' })
  assert.equal(dengue.status, 'recorded')
  assert.equal(dengue.role, 'primary')
  assert.equal(recorded.role, 'unspecified')
})

test('applies exact overrides and counts each assignment and variant correctly', () => {
  const episode = { id: 'synthetic', room_id: 1, unit: 'Perina', diagnosis: 'KMK + IUGR + KMK; lainnya',
    no_rm: null, los_days: 3, explicit_icd10: null, primary_diagnosis: 'KMK' }
  const overrides = new Map([[diagnosisKey('lainnya'), { code: 'A01.0', name: 'Demam tifoid' }]])
  const records = [parseEpisode(episode, overrides)]
  const groups = aggregateEpisodesToIcd10(records, 'all', 'all')
  assert.equal(groups.length, 2)
  const kmk = groups.find(group => group.code === 'P05.9')
  assert.equal(kmk.count, 1)
  assert.equal(kmk.avgLos, 3)
  assert.equal(kmk.percent, 50)
  assert.deepEqual(kmk.variants.map(variant => variant.raw), ['KMK', 'IUGR'])
  assert.equal(aggregateEpisodesToIcd10(records, 'primary', 'all')[0].code, 'P05.9')
  assert.equal(aggregateEpisodesToIcd10(records, 'all', 'override')[0].code, 'A01.0')
})

test('maps free-text beside a short acronym chain and retains specified diabetes type', () => {
  assert.deepEqual(parse('CHF pneumonia CKD; DM tipe 2 CHF').map(({ code }) => code),
    ['I50.9', 'J18.9', 'N18.9', 'E11.9'])
  assert.equal(parse('tidak ada pneumonia CHF')[0].status, 'unmapped')
})

test('keeps slash-separated differential diagnoses and documented fuzzy primary distinct', () => {
  assert.deepEqual(parse('DD/DBD/DF; Diagnosis utama: pneumoniaa').map(({ code, status, role }) => [code, status, role]), [
    ['A91', 'suggested', 'suggested'], ['A90', 'suggested', 'suggested'], ['J18.9', 'suggested', 'primary'],
  ])
})
