import type { NATIONAL_INDICATORS } from './national-indicators.ts'

/** Editorial groups partition the canonical catalog; no change to source codes. */
export const NATIONAL_INDICATOR_CLUSTERS = [
  { label: 'Pencegahan Infeksi', codes: ['KKT', 'KPAPD'] },
  { label: 'Ketepatan Waktu', codes: ['WTSC', 'WTRJ', 'POE', 'KWVD', 'PHKL'] },
  { label: 'Kepatuhan Klinis', codes: ['KF', 'KCP'] },
  { label: 'Keselamatan dan Kepuasan', codes: ['KIP', 'KPRPJ', 'KWTK', 'IKP'] },
] as const satisfies readonly {label: string; codes: readonly (typeof NATIONAL_INDICATORS[number][0])[]}[]
