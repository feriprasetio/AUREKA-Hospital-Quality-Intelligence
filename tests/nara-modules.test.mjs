import assert from 'node:assert/strict'
import test from 'node:test'
import { NARA_MODULES, orderNaraProviders } from '../supabase/functions/aureka-tanya/modules.ts'
import { planNaraSkills } from '../supabase/functions/aureka-tanya/skills.ts'

test('six modules declare their response budgets and two starter prompts each', () => {
  assert.deepEqual(NARA_MODULES.map(module => [module.slug, module.maxOutputTokens]), [
    ['mutu_indikator', 850], ['ikp_keselamatan', 1100], ['icd10_coding', 900],
    ['clinical_pathway', 1000], ['riset_statistik', 1200], ['eksekutif_pdsa', 1100],
  ])
  for (const module of NARA_MODULES) assert.equal(module.starterPrompts.length, 2)
})

test('tier only reorders configured providers, and an explicit available choice comes first', () => {
  const configured = ['groq', 'gemini', 'deepseek', 'llm7']
  assert.deepEqual(orderNaraProviders(configured, ''), configured)
  assert.deepEqual(orderNaraProviders(configured, 'nvidia', 'fast'), ['gemini', 'llm7', 'groq', 'deepseek'])
  assert.deepEqual(orderNaraProviders(configured, 'llm7', 'reasoning'), ['llm7', 'groq', 'deepseek', 'gemini'])
})

test('selected clinical skill anchors short prompts and keeps other detected domains', () => {
  const plan = planNaraSkills('Tinjau capaian indikator mutu', 'clinical')
  assert.equal(plan.primary, 'clinical')
  assert.ok(plan.domains.includes('clinical'))
  assert.ok(plan.domains.includes('quality'))
})
