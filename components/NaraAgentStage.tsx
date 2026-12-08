import type { ReactNode } from 'react'
import { NARA_MODULES, type NaraModuleSlug } from '@/supabase/functions/aureka-tanya/modules'

const glyphs = [
  <path key="audit" d="M5 19v-7m5 7V7m5 12v-9m5 9V5"/>,
  <path key="safety" d="m12 3 7 3v5c0 4-3 8-7 10-4-2-7-6-7-10V6zm-3 9 2 2 4-4"/>,
  <path key="coding" d="M9 4h9v16H6V4h3m0 5h6m-6 4h6m-6 4h3"/>,
  <path key="research" d="M9 4h6m-5 0v6l-5 8v2h14v-2l-5-8V4M8 15h8"/>,
  <path key="brief" d="M4 6h16v12H4zm5 0V4h6v2M4 11h16m-10 0v2h4v-2"/>,
  <path key="pdsa" d="M20 7v4h-4M4 17v-4h4m12-2a8 8 0 0 0-13-5m-3 7a8 8 0 0 0 13 5"/>,
]

const commands: Record<NaraModuleSlug, { command: string; icon: ReactNode }> = {
  mutu_indikator: { command: 'audit', icon: glyphs[0] },
  ikp_keselamatan: { command: 'ikp', icon: glyphs[1] },
  icd10_coding: { command: 'icd10', icon: glyphs[2] },
  clinical_pathway: { command: 'clinical', icon: glyphs[3] },
  riset_statistik: { command: 'riset', icon: glyphs[4] },
  eksekutif_pdsa: { command: 'ringkasan', icon: glyphs[5] },
}

export const specialists = NARA_MODULES.map(({ slug, label, shortTag, description, starterPrompts }) => ({
  slug, label, shortTag, description, starterPrompts,
  command: commands[slug].command,
  icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{commands[slug].icon}</svg>,
}))

export default function NaraAgentStage({ children }: { children: ReactNode }) {
  return <section className="naraAgentStage" aria-label="Percakapan dengan NARA">{children}</section>
}
