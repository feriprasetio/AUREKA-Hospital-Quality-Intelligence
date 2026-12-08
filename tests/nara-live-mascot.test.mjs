import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MASCOT_STATES, activeMascotState, responseMascotState } from '../components/nara/nara-mascot-state.ts'

test('NARA busy state always takes priority over response expressions', () => {
  for(const state of MASCOT_STATES) {
    assert.equal(activeMascotState(true,state),'thinking')
    assert.equal(activeMascotState(false,state),state)
  }
})
test('NARA response cues distinguish available response from failure, not clinical severity', () => {
  assert.equal(responseMascotState(false,'available'),'talking')
  assert.equal(responseMascotState(false,'not_required'),'talking')
  assert.equal(responseMascotState(false,undefined),'talking')
  assert.equal(responseMascotState(false,'unavailable'),'alert')
  assert.equal(responseMascotState(true,'available'),'alert')
  assert.equal(responseMascotState(false,'available',true),'celebrate')
  assert.equal(responseMascotState(false,'unavailable',true),'alert')
})
