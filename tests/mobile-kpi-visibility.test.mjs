import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fullyVisibleKpiIndex } from '../components/workspace/mobile-kpi-visibility.ts'

test('KPI pagination does not mark a clipped upcoming card as current during smooth scrolling', () => {
  const strip = { left: 0, right: 350 }
  assert.equal(fullyVisibleKpiIndex(strip, [{left:0,right:294},{left:304,right:598}]),0)
  assert.equal(fullyVisibleKpiIndex(strip, [{left:-180,right:114},{left:124,right:418}]),null)
  assert.equal(fullyVisibleKpiIndex(strip, [{left:-260,right:34},{left:44,right:338}]),1)
  assert.equal(fullyVisibleKpiIndex(strip, [{left:-304,right:-10},{left:0,right:294}]),1)
})
test('KPI pagination tolerates subpixel rounding and ignores hidden/zero-width cards', () => {
  assert.equal(fullyVisibleKpiIndex({left:10,right:310}, [{left:9.5,right:310.5}]),0)
  assert.equal(fullyVisibleKpiIndex({left:0,right:0}, [{left:0,right:0}]),null)
  assert.equal(fullyVisibleKpiIndex({left:0,right:350}, [{left:0,right:0},{left:12,right:300}]),1)
})
