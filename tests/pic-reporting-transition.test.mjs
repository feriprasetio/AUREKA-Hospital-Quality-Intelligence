import test from 'node:test'
import assert from 'node:assert/strict'
import {picReportingActive,localDay} from '../lib/aureka/actionable-dashboard.ts'
test('PIC compliance begins January 2027 hospital time, not centrally managed 2026',()=>{
 assert.equal(picReportingActive('2026-12-01'),false)
 assert.equal(picReportingActive('2027-01-01'),true)
 assert.equal(picReportingActive('2027-01'),true)
 assert.equal(picReportingActive('2027-13'),false)
 assert.equal(picReportingActive(''),false)
 assert.equal(picReportingActive(localDay('2026-12-31T16:59:59Z').slice(0,7)),false)
 assert.equal(picReportingActive(localDay('2026-12-31T17:00:00Z').slice(0,7)),true)
})
