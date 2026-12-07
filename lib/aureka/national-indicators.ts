/** Canonical public catalog, 13 Indonesian hospital national quality indicators. */
export const NATIONAL_INDICATORS = [
  ['KKT','Kepatuhan Kebersihan Tangan'],
  ['KPAPD','Kepatuhan Penggunaan Alat Pelindung Diri'],
  ['KIP','Kepatuhan Identifikasi Pasien'],
  ['WTSC','Waktu Tanggap Seksio Sesarea Emergensi'],
  ['WTRJ','Waktu Tunggu Rawat Jalan'],
  ['POE','Penundaan Operasi Elektif'],
  ['KWVD','Kepatuhan Waktu Visite Dokter'],
  ['PHKL','Pelaporan Hasil Kritis Laboratorium'],
  ['KF','Kepatuhan Penggunaan Formularium Nasional'],
  ['KCP','Kepatuhan terhadap Clinical Pathway'],
  ['KPRPJ','Kepatuhan Upaya Pencegahan Risiko Pasien Jatuh'],
  ['KWTK','Kecepatan Waktu Tanggap terhadap Komplain'],
  ['IKP','Kepuasan Pasien'],
] as const

/** Editorial groups partition the canonical catalog; no change to source codes. */
export const NATIONAL_INDICATOR_CLUSTERS = [
  { label: 'Pencegahan Infeksi', codes: ['KKT', 'KPAPD'] },
  { label: 'Ketepatan Waktu', codes: ['WTSC', 'WTRJ', 'POE', 'KWVD', 'PHKL'] },
  { label: 'Kepatuhan Klinis', codes: ['KF', 'KCP'] },
  { label: 'Keselamatan dan Kepuasan', codes: ['KIP', 'KPRPJ', 'KWTK', 'IKP'] },
] as const satisfies readonly {label: string; codes: readonly (typeof NATIONAL_INDICATORS[number][0])[]}[]
