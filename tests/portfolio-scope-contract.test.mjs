import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { parseAurekaPortfolioSummary, readAurekaPortfolioSummary } from '../lib/aureka/metric-contracts.ts'

const fixture = () => ({
  year: 2026, room_id: 7, room_name: 'Synthetic unit',
  quality: { active_indicators: 1, records: 10, validated: 8, validation_rate: 80,
    monthly: [{ month: 1, total: 10, validated: 8 }], categories: [{ label: 'Synthetic', count: 1 }] },
  clinical: { episodes: 0, validated_episodes: 0, validation_rate: 0,
    monthly: [], categories: [], clinical_pathway_audits: 0, clinical_pathway_validated: 0,
    clinical_death_audits: 0, clinical_death_validated: 0 },
  incidents: { total: 2, open: 1, closed: 1, monthly: [{ month: 1, total: 2 }] },
  risk: { total: 4, very_high: 0, open: 2, relationships: 3, monthly: [], levels: [], categories: [] },
  program: { recommendations: 1, actions: 1, open_actions: 1, overdue_actions: 0, completed_actions: 1 },
})
test('accepts scoped aggregate, empty sections and server-resolved room', () => {
  const data = fixture()
  assert.deepEqual(parseAurekaPortfolioSummary(data, 2026, 7), data)
  assert.deepEqual(parseAurekaPortfolioSummary(data, 2026, null), data)
  assert.deepEqual(parseAurekaPortfolioSummary({...data, room_id:null, room_name:'All'}, 2026, null).room_id, null)
})
test('rejects year, explicit room, missing counters and malformed buckets', () => {
  const cases = [
    x => { x.year = 2025 },
    x => { x.room_id = 8 },
    x => { x.room_id = null },
    x => { delete x.quality.records },
    x => { x.quality.validated = 11 },
    x => { x.quality.validation_rate = NaN },
    x => { x.quality.monthly[0].validated = 11 },
    x => { x.quality.monthly.push(x.quality.monthly[0]) },
    x => { x.quality.categories.push(x.quality.categories[0]) },
    x => { x.clinical.episodes = -1 },
    x => { x.incidents.closed = 2 },
    x => { x.risk.very_high = 5 },
    x => { x.program.overdue_actions = 2 },
  ]
  for (const change of cases) {
    const data = fixture(); change(data)
    assert.throws(() => parseAurekaPortfolioSummary(data, 2026, 7), /cakupan/)
  }
})
test('read contract returns unavailable without exposing mismatched aggregate', async () => {
  const data = fixture()
  const calls = []
  const client = { rpc: async (name, args) => { calls.push({name,args}); return {data,error:null} } }
  const result = await readAurekaPortfolioSummary(client, 2026, 9)
  assert.equal(result.status, 'unavailable')
  assert.equal(result.data, null)
  assert.deepEqual(calls, [{name:'aureka_gov_infographics_summary_secure',args:{p_year:2026,p_room:9}}])
  assert.equal((await readAurekaPortfolioSummary(client, 2026, 7)).status, 'complete')
})

test('dashboard binds report, presentation and NARA handoff to accepted response scope', () => {
  const page = readFileSync(new URL('../components/governance/InfographicsDashboard.tsx', import.meta.url), 'utf8')
  assert.match(page, /loaded\?\.key === requestKey \? loaded : null/)
  assert.match(page, /if \(!summary \|\| loading \|\| reportBusy\) return/)
  assert.match(page, /year: summary\.year, period: parsedPeriod, scope: summary\.room_name/)
  assert.match(page, /scopeRooms = summary\.room_id == null \? rooms : rooms\.filter/)
  assert.match(page, /presentationKey === requestKey/)
  assert.match(page, /presentReported\?\.key === requestKey \? presentReported : null/)
  assert.match(page, /period: String\(summary\.year\), scope: summary\.room_name/)
})
