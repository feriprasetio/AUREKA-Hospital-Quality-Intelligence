import test from 'node:test'
import assert from 'node:assert/strict'
import {wasCancelledInterception} from '../scripts/cdp-interception-cancellation.mjs'
const invalid = new Error('{"code":-32602,"message":"Invalid InterceptionId."}')
test('CDP cancellation correlation tolerates event reordering without hiding unmatched failures', async () => {
  const cancelled = new Set(['already-cancelled'])
  const noWait = async () => {}
  assert.equal(await wasCancelledInterception(invalid,'already-cancelled',cancelled,noWait),true)
  assert.equal(await wasCancelledInterception(invalid,'delayed',cancelled,async()=>{cancelled.add('delayed')}),true)
  assert.equal(await wasCancelledInterception(invalid,'genuine-failure',cancelled,noWait),false)
  assert.equal(await wasCancelledInterception(invalid,undefined,cancelled,noWait),false)
  assert.equal(await wasCancelledInterception(new Error('Other protocol failure'),'already-cancelled',cancelled,noWait),false)
})
