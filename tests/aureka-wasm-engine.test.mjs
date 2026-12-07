import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { previewLogbookEvidence, parseBulkValidationPreview } from '../lib/aureka/bulk-validation.ts'
import { calculateIndicatorResultsForProfiles } from '../lib/aureka/quality-results-engine.ts'
import { analyzeRealcostEpisodes, REALCOST_COST_COMPONENTS, reconcileRealcostEpisodes } from '../lib/aureka/realcost-engine.ts'
import { prepareRealcostImport } from '../lib/aureka/realcost-xlsx-import.ts'

const assets = new URL('../public/realcost-worker/aureka-engine/', import.meta.url)
const wasm = new URL('aureka_engine_bg.wasm', assets)
const glue = new URL('aureka_engine.js', assets)
const hasWasm = existsSync(wasm) && existsSync(glue)
const wasmOptions = { skip: hasWasm ? false : 'WASM opsional; jalankan npm run prebuild dengan toolchain Rust.' }
const unavailable = () => { throw new Error('WASM unavailable') }
const engine = hasWasm ? await import(glue.href) : null
if (engine) await engine.default({ module_or_path: readFileSync(wasm) })

const profile = {
  id: 'p1', room_id: 1, code: '1.1', title: 'Kecepatan Respon', measurement_grain: 'daily_metric',
  numerator_definition: 'Respon tepat waktu', denominator_definition: 'Seluruh komplain',
  target_text: '≥ 80%', target_operator: '>=', target_value: 80,
}
const duration = {
  id: 'p2', room_id: 1, code: '1.2', title: 'Waktu tunggu', unit_of_measure: 'menit',
  target_text: '≤ 10 menit', target_operator: '<=', target_value: 10,
  schema_json: { measurement_type: 'minutes' },
}
const attainment = {
  ...duration, id: 'p4', target_text: '≥ 75%', target_operator: '>=', target_value: 75,
  schema_json: { measurement_type: 'minutes', observation_target_operator: '<=', observation_target_value: 10 },
}
const profiles = [profile, { ...profile, id: 'p3', room_id: 2 }, duration, attainment]
const observations = [
  [1, '2026-02-01', 'validated', 1, 3, 10],
  [1, '2026-01-01', 'ready', 8, 8, 10.001],
  [2, '2026-02-01', 'validated', 4, 5, 5],
  [1, '2026-02-05', 'validated', 0, 10, 10.004],
  [1, '2026-03-01', 'draft', 5, 5, 9],
  [1, '2025-02-01', 'validated', 1, 1, 15],
].map(([room_id, record_date, status, numerator, denominator, value]) => ({
  room_id, record_date, status, updated_at: record_date + 'T08:00:00Z',
  core_data: { indicator_values: { '1.1': { numerator, denominator }, '1.2': { minutes: value } } },
}))

const ready = {
  status: 'ready', archived: false, review_required: false, has_record_date: true,
  active_room: true, response_pending: false, profile_mismatch: false, source_warning: false,
  has_response_evidence: true, verified_provider_day: false,
}
const evidence = {
  year: 2026, room_id: null,
  records: [
    ready, { ...ready, status: 'archived' }, { ...ready, archived: true }, { ...ready, status: 'validated' },
    { ...ready, status: 'draft' }, { ...ready, review_required: null, has_record_date: false },
    { ...ready, has_record_date: false }, { ...ready, active_room: false },
    { ...ready, response_pending: true, profile_mismatch: true }, { ...ready, profile_mismatch: true },
    { ...ready, source_warning: true }, { ...ready, has_response_evidence: false },
    { ...ready, has_response_evidence: false, verified_provider_day: true },
  ],
}

const componentValues = Object.fromEntries(REALCOST_COST_COMPONENTS.map(({ key }) => [key, 10]))
const billing = Object.fromEntries(REALCOST_COST_COMPONENTS.map(({ billingKey }) => [billingKey, 10]))
const episode = {
  tariff_inacbg: 150, tarif_rs: 180, total_tarif: 161, tarif_poli_eks: 10, los: 1,
  cost_components: componentValues, billing_group: billing, billing_group_total_tarif_rs: 180,
  discharge_date: '2026-01-02', diagnosis_codes: [], procedure_codes: [],
}
const episodes = [
  episode,
  { ...episode, tarif_rs: 181, billing_group_total_tarif_rs: 181 },
  { ...episode, tarif_rs: 182, total_tarif: 162, billing_group: {}, billing_group_total_tarif_rs: null },
  { ...episode, tarif_rs: 177, billing_group: { ...billing, procedure_amt: 15 }, billing_group_total_tarif_rs: 180 },
  { ...episode, billing_group: { other: 10 } },
]

test('JS fallback preserves target decisions, logbook readiness precedence and tariff tolerance', () => {
  const expected = calculateIndicatorResultsForProfiles(profiles, observations, 2026, true)
  assert.equal(expected[1].targetMet, true)
  assert.equal(expected[2].annualMean, 10)
  assert.equal(expected[2].targetMet, false)
  assert.deepEqual(calculateIndicatorResultsForProfiles(profiles, observations, 2026, true, unavailable), expected)

  const preview = previewLogbookEvidence(evidence, unavailable)
  assert.equal(preview.total, 11)
  assert.equal(preview.eligible, 2)
  assert.equal(preview.validated, 1)
  assert.equal(preview.states.length, 10)
  assert.deepEqual(parseBulkValidationPreview(preview, 2026, null), preview)

  const result = reconcileRealcostEpisodes(episodes, unavailable)
  assert.deepEqual(result, analyzeRealcostEpisodes(episodes).reconciliation)
  assert.deepEqual(result, {
    component_total_mismatch_count: 2, component_total_mismatch_amount: 1,
    c2_billing_group_mismatch_count: 2, c2_total_tarif_mismatch_count: 2,
    total_tarif_vs_package_mismatch_count: 1,
  })
})

test('WASM matches all indicator output fields for ratio, continuous, room scoping and empty data', wasmOptions, () => {
  for (const includeReady of [false, true]) {
    for (const rows of [[], observations]) {
      let calls = 0
      let calculations = 0
      const actual = calculateIndicatorResultsForProfiles(profiles, rows, 2026, includeReady, (...args) => {
        calls++
        const summary = engine.summarize_indicator(...args)
        calculations++
        return summary
      })
      assert.equal(calls, profiles.length)
      assert.equal(calculations, calls)
      assert.deepEqual(actual, calculateIndicatorResultsForProfiles(profiles, rows, 2026, includeReady))
    }
  }
})

test('WASM logbook preview matches all server-shaped readiness buckets and explicit null scope', wasmOptions, () => {
  for (const input of [evidence, { ...evidence, records: [], room_id: 5_000_000_000 }]) {
    assert.deepEqual(engine.preview_logbook(input), previewLogbookEvidence(input))
  }
})

test('WASM Realcost reconciliation preserves worker import findings and episode batch shape', wasmOptions, async () => {
  let calculations = 0
  const reconcile = rows => {
    const result = engine.reconcile_realcost(rows)
    calculations++
    return result
  }
  assert.deepEqual(reconcileRealcostEpisodes(episodes, reconcile), reconcileRealcostEpisodes(episodes))
  assert.deepEqual(reconcileRealcostEpisodes([], reconcile), reconcileRealcostEpisodes([]))
  const headers = [
    'ADMISSION_DATE', 'DISCHARGE_DATE', 'INACBG', 'TARIF_INACBG', 'TARIF_RS', 'TOTAL_TARIF',
    'LOS', 'C2', ...REALCOST_COST_COMPONENTS.map(({ key }) => key),
  ]
  const grid = [headers, ['2026-01-01', '2026-01-02', 'A', 10, 180, 12, 1,
    JSON.stringify({ billing_group: billing, total_tarif_rs: 181 }), ...Array(18).fill(10)]]
  const expected = await prepareRealcostImport(grid, 'Data')
  const actual = await prepareRealcostImport(grid, 'Data', undefined, reconcile)
  assert.equal(calculations, 3)
  assert.deepEqual(actual.findings, expected.findings)
  const { id, episode_key_hash, ...row } = actual.episodes[0]
  const { id: expectedId, episode_key_hash: expectedHash, ...expectedRow } = expected.episodes[0]
  assert.equal(actual.identities[0].episode_id, id)
  assert.equal(expected.identities[0].episode_id, expectedId)
  assert.equal(episode_key_hash.length, expectedHash.length)
  assert.deepEqual(row, expectedRow)
})
