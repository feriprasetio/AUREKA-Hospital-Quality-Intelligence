import assert from 'node:assert/strict'
import test from 'node:test'
import { loadEdgeObservationSum, loadEdgeSpmRollup } from '../supabase/functions/_shared/quality-wasm.ts'
import { calculateIndicatorResultsForProfiles } from '../supabase/functions/aureka-inm-calculate/quality-results-engine.ts'

test('packaged Edge WASM preserves ordered floating point and continuous indicator results', async () => {
  const sum = await loadEdgeObservationSum()
  assert.equal(typeof sum, 'function')
  const values = Array.from({ length: 3000 }, (_, i) => [1e16, 1, -1e16, .125][i % 4])
  assert.equal(sum(values), values.reduce((total, value) => total + value, 0))
  const profile = { id:'synthetic', room_id:5, code:'TEST', title:'Waktu sintetis', schema_json:{ measurement_type:'minutes' }, target_value:10, target_operator:'<=' }
  const rows = Array.from({length:3000}, (_, i) => ({
    room_id:5, status:'validated', record_date:'2026-01-07',
    core_data:{indicator_values:{TEST:{minutes:i%19+0.005}}},
  }))
  let largeSum = false
  const rust = calculateIndicatorResultsForProfiles([profile], rows, 2026, false, values => {
    largeSum ||= values.length >= 2048
    return sum(values)
  })
  assert.equal(largeSum, true)
  assert.deepEqual(rust, calculateIndicatorResultsForProfiles([profile], rows, 2026, false))
})

test('Rust SPM rollup retains field order and rejects incomplete batches', async () => {
  const rollup = await loadEdgeSpmRollup()
  assert.equal(typeof rollup, 'function')
  const values = Float64Array.from({length:144}, (_, index) => index)
  assert.deepEqual(rollup(values), Float64Array.from({length:72}, (_, index) => 72 + index*2))
  assert.equal(rollup(new Float64Array(73)), null)
})
