import type { ReactNode } from 'react'

const glyphs = [
  <path key="audit" d="M5 19v-7m5 7V7m5 12v-9m5 9V5"/>,
  <path key="safety" d="m12 3 7 3v5c0 4-3 8-7 10-4-2-7-6-7-10V6zm-3 9 2 2 4-4"/>,
  <path key="coding" d="M9 4h9v16H6V4h3m0 5h6m-6 4h6m-6 4h3"/>,
  <path key="research" d="M9 4h6m-5 0v6l-5 8v2h14v-2l-5-8V4M8 15h8"/>,
  <path key="brief" d="M4 6h16v12H4zm5 0V4h6v2M4 11h16m-10 0v2h4v-2"/>,
  <path key="pdsa" d="M20 7v4h-4M4 17v-4h4m12-2a8 8 0 0 0-13-5m-3 7a8 8 0 0 0 13 5"/>,
]

export const specialists = [
  { command: 'audit', label: 'Audit Mutu & Logbook', detail: 'Tinjau capaian, tren, dan kelengkapan pelaporan.', prompt: 'Audit indikator mutu dan entri logbook pada periode terbaru yang tersedia. Sajikan tabel indikator, target, capaian, dan tindak lanjut. Pisahkan data yang belum dilaporkan dari capaian nol.' },
  { command: 'ikp', label: 'Keselamatan Pasien & IKP', detail: 'Identifikasi pola insiden dan prioritas pencegahan.', prompt: 'Analisis keselamatan pasien dan IKP dari data agregat yang tersedia. Buat tabel pola insiden, risiko prioritas, dan rekomendasi pencegahan. Cantumkan periode dan keterbatasan data.' },
  { command: 'icd10', label: 'Validasi ICD-10 & Koding', detail: 'Susun usulan koding untuk tinjauan PMIK/DPJP.', prompt: 'Usulkan pemetaan ICD-10 WHO 2019 untuk istilah diagnosis yang memenuhi ambang privasi. Sajikan istilah, kode usulan, alasan, dan status verifikasi. Pisahkan variasi ejaan dari kondisi klinis yang berbeda.' },
  { command: 'riset', label: 'Riset & Biostatistik', detail: 'Rancang metode dan interpretasi statistik.', prompt: 'Bantu rancang studi peningkatan mutu. Susun pertanyaan penelitian, definisi variabel, metode analisis, asumsi, dan keterbatasan. Minta informasi yang diperlukan sebelum menghitung statistik.' },
  { command: 'ringkasan', label: 'Ringkasan Eksekutif', detail: 'Rangkum temuan dan keputusan untuk manajemen.', prompt: 'Susun ringkasan eksekutif mutu, keselamatan pasien, dan manajemen risiko. Buat tabel temuan, bukti, prioritas, dan keputusan yang diperlukan. Cantumkan periode dan sumber.' },
  { command: 'pdsa', label: 'Rencana Aksi PDSA', detail: 'Ubah temuan mutu menjadi siklus perbaikan terukur.', prompt: 'Rumuskan rencana Plan-Do-Study-Act untuk satu prioritas peningkatan mutu. Buat tabel tahap, aksi, penanggung jawab, ukuran hasil, dan jadwal evaluasi. Tandai usulan dan data yang perlu dikonfirmasi.' },
].map((item, index) => ({ ...item, icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{glyphs[index]}</svg> }))

export default function NaraAgentStage({ children }: { children: ReactNode }) {
  return <section className="naraAgentStage" aria-label="Percakapan dengan NARA">{children}</section>
}
