'use client'
import SourceLinkedActionsPanel from '@/components/governance/SourceLinkedActionsPanel'
import IncidentImprovementTrace from '@/components/patient-safety/IncidentImprovementTrace'
import { aggregateSafetyCultureResponses } from '@/lib/patient-safety/survey-aggregation'
import WorkspaceTableViewport from '@/components/workspace/WorkspaceTableViewport'

import WorkspaceModuleHeader from '@/components/workspace/WorkspaceModuleHeader'

import { useCallback, useEffect, useMemo, useState, useRef } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type React from 'react'
import { createPortal } from 'react-dom'
import { localDay } from '@/lib/aureka/actionable-dashboard'
import { IKP_DRAFT_TTL, IKP_LOCAL_DRAFT_EVENT, IKP_REGISTER_EVENT } from '@/lib/ui/mobile-material'
import type { SafetyFocus } from '@/lib/aureka/focus'
import { gradeIncident, IMPACT_OPTIONS } from '@/lib/patient-safety/grading'
import IncidentExcelImport from '@/components/patient-safety/IncidentExcelImport'
import { originalSourceEntries } from '@/lib/patient-safety/incident-excel-import'
import QrReportsPanel, { type QrReport } from '@/components/patient-safety/QrReportsPanel'
import { LiquidGlass } from '@/components/LiquidGlass'
import SurveyWizard from '@/components/patient-safety/SurveyWizard'
import { useAccessibleDialog } from '@/components/layout/useAccessibleDialog'
import { toUserFacingError } from '@/lib/ui/error-feedback'
import { readAllPages } from '@/lib/aureka/pagination'
import { INCIDENT_GRID_COLUMNS, INCIDENT_COLUMN_ORDER, INCIDENT_SORT_LIMIT, incidentGridColumns, sortIncidentGrid, incidentGridPage, normalizeIncidentSort, normalizeIncidentView, toggleIncidentSort, moveIncidentColumn, EMPTY_INCIDENT_ADVANCED, matchesIncidentAdvanced, incidentAdvancedError, type IncidentGridColumn, type IncidentGridSort, type IncidentGridView, type IncidentAdvancedFilter } from '@/lib/aureka/incident-grid-view'
import { logSensitiveView } from '@/lib/aureka/sensitive-access'
import { aurekaSupabase } from '@/lib/aureka/supabase'

type Room = { id: number; name: string }
type StaffOption = {
  id: string
  employee_code: string
  display_name: string
  profession_group: string
  position_title: string
  room_id: number
  room_name: string
}
type StaffEntityAttribution = {
  entity_type: 'patient_safety_incident' | 'patient_safety_investigation'
  entity_id: string
  staff_id: string
  field_key: string
  attribution_type: string
}
type IncidentStatus = 'draft' | 'submitted' | 'under_review' | 'investigation' | 'closed'
type IncidentRow = {
  id: string; incident_code: string; incident_date: string | null; incident_time: string | null
  unit_name: string; incident_type: string; summary: string; status: string
  form_data: Record<string, string>; created_at: string; submitted_at: string | null
}
type InvestigationRow = {
  id: string; investigation_code: string; incident_id: string; status: string
  form_data: Record<string, string>; created_at: string; updated_at: string
}
type CultureResponse = {
  response_id: string; response_code: string; survey_period: string; unit_name: string
  profession_group: string; hospital_tenure: string; unit_tenure: string; shift_pattern: string
  primary_role: string; direct_patient_contact: string; answers: Record<string, string>
  answered_item_count: number; submitted_at: string
  respondent_person_id: string | null; respondent_room_id: number | null
  submitted_by_user_id: string | null; identity_mode: 'legacy_anonymous' | 'anonymous' | 'named'
  respondent_identity_confirmed: boolean; respondent_identity_confirmed_at: string | null
}
type IncidentField = { code: string; label: string; type: 'text' | 'date' | 'time' | 'textarea' | 'select' | 'radio'; hint?: string; options?: string[] }

const INCIDENT_SECTIONS: { letter: string; title: string; fields: IncidentField[] }[] = [
  { letter: 'A', title: 'Rincian Insiden', fields: [
    { code: 'A1', label: 'Insiden yang Terjadi', type: 'textarea', hint: 'Uraikan singkat insiden yang terjadi.' },
    { code: 'A2', label: 'Tanggal Insiden', type: 'date' },
    { code: 'A3', label: 'Jam Insiden', type: 'time', hint: 'Perkiraan waktu kejadian' },
    { code: 'A4', label: 'Lokasi Insiden', type: 'text', hint: 'Tempat spesifik insiden terjadi' },
    { code: 'A5', label: 'Ruang Perawatan Pasien', type: 'text', hint: 'Saat pasien mengalami insiden' },
    { code: 'A6', label: 'Diagnosa Pasien', type: 'text', hint: 'Isi angka 0 jika tidak ada diagnosa sementara/tegak' },
    { code: 'A7', label: 'Jenis Insiden', type: 'radio', options: ['Kejadian Sentinel', 'Kejadian Tidak Diharapkan (KTD)', 'Kejadian Nyaris Cedera (KNC)', 'Kejadian Tidak Cedera (KTC)', 'Kejadian Potensial Cedera Signifikan (KPCs)'] },
    { code: 'A8', label: 'Akibat dari Insiden', type: 'textarea', hint: 'Jelaskan secara rinci akibat yang terjadi pada pasien setelah mengalami insiden.' },
  ]},
  { letter: 'B', title: 'Kronologi Kejadian', fields: [
    { code: 'B1', label: 'Kronologi Kejadian', type: 'textarea', hint: 'Jelaskan detail mulai dari sebelum terjadi insiden, saat terjadi insiden, serta setelah terjadi insiden.' },
  ]},
  { letter: 'C', title: 'Identitas Korban', fields: [
    { code: 'C1', label: 'Nama Pasien (Korban)', type: 'text' },
    { code: 'C2', label: 'No. Rekam Medis', type: 'text' },
    { code: 'C3', label: 'Usia', type: 'text', hint: 'Hari atau bulan untuk neonatus; tahun untuk anak atau dewasa.' },
    { code: 'C4', label: 'Jenis Kelamin', type: 'radio', options: ['Laki-Laki', 'Perempuan'] },
    { code: 'C5', label: 'Penanggung Biaya', type: 'radio', options: ['Umum (Pribadi)', 'BPJS Kesehatan (JKN)', 'Jasa Raharja (Laka Lantas)', 'Pemerintah/Bansos', 'Asuransi (Swasta/Tanggungan Perusahaan)', 'Yang lain:'] },
    { code: 'C6', label: 'Tanggal Masuk Rumah Sakit', type: 'date', hint: 'Tanggal awal masuk rumah sakit untuk mendapat pelayanan/perawatan.' },
    { code: 'C7', label: 'Jam Masuk Rumah Sakit', type: 'time' },
  ]},
  { letter: 'D', title: 'Tindak Lanjut', fields: [
    { code: 'D1', label: 'Orang Pertama yang Melaporkan Insiden', type: 'radio', options: ['Tidak ada', 'Petugas Rumah Sakit di Tempat Kejadian', 'Petugas Rumah Sakit dari Luar Tempat Kejadian', 'Kepala Ruangan', 'Pasien', 'Keluarga / Pendamping Pasien', 'Pengunjung', 'Yang lain:'] },
    { code: 'D2', label: 'Petugas yang Pertama Kali Segera Melakukan Tindakan Penyelamatan', type: 'radio', options: ['Tidak ada', 'Medis (Dokter)', 'Paramedis (Perawat)', 'Penunjang Medis (Tenaga Kesehatan Lainnya)'] },
    { code: 'D3', label: 'Tindakan yang Segera Dilakukan', type: 'textarea', hint: 'Oleh petugas yang pertama kali melakukan tindakan penyelamatan saat/setelah insiden terjadi.' },
    { code: 'D4', label: 'Kejadian yang Sama Pernah Terjadi di Ruangan Ini (Likelihood)', type: 'radio', options: ['Sangat Jarang (lebih dari 5 tahun baru 1 kejadian)', 'Jarang (1 kejadian dalam 2 sampai 5 tahun terakhir)', 'Mungkin (1 kejadian dalam 1 sampai 2 tahun terakhir)', 'Sering (beberapa kejadian dalam setahun)', 'Sangat Sering (hampir setiap bulan ada kejadian)'] },
    { code: 'D5', label: 'Kejadian yang Sama Pernah Terjadi di Ruangan Lain', type: 'radio', options: ['Ya', 'Tidak', 'Kurang Tahu'] },
    { code: 'D6', label: 'Langkah Pencegahan', type: 'textarea', hint: 'Yang bisa dilakukan sementara pada tingkat petugas pelayanan.' },
    { code: 'D7', label: 'Dampak pada Pasien (Tingkat Cedera)', type: 'radio', hint: 'Bersama pertanyaan D4, dipakai untuk menghitung grading risiko (Biru/Hijau/Kuning/Merah).', options: [...IMPACT_OPTIONS] },
  ]},
  { letter: 'E', title: 'Pembuat Laporan', fields: [
    { code: 'E1', label: 'Nama Pembuat Laporan', type: 'text' },
    { code: 'E2', label: 'Unit Kerja', type: 'select' },
    { code: 'E3', label: 'Finalisasi Laporan', type: 'radio', options: [
      'Laporan sudah cukup valid menurut sudut pandang saya',
      'Memerlukan tambahan/pencocokan informasi terhadap rekan satu ruangan',
      'Memerlukan tambahan/pencocokan informasi terhadap rekan unit lain',
      'Memerlukan investigasi tingkat lanjut agar informasi insiden lebih relevan',
      'Saya memerlukan pertemuan khusus dengan tim Investigasi untuk menyampaikan informasi khusus',
      'Saya merasa ditekan oleh keluarga pasien dalam pemberian informasi',
      'Saya merasa ditekan oleh rekan kerja dalam pemberian informasi',
      'Saya merasa ditekan oleh atasan atau pejabat dalam pemberian informasi',
    ]},
  ]},
]
const INCIDENT_FIELDS = INCIDENT_SECTIONS.flatMap(s => s.fields)
const DRAFT_SKIP = new Set(['C1', 'C2', 'C3'])
const DRAFT_TTL = IKP_DRAFT_TTL
// Isian administratif (penjamin, tanggal/jam masuk, kejadian di ruangan lain) tidak menghalangi pengiriman.
const INCIDENT_OPTIONAL = new Set(['C5', 'C6', 'C7', 'D5', 'D7'])
// Untuk KNC/KPC tidak ada pasien yang terpapar/cedera, jadi identitas korban tidak wajib.
const PATIENT_FIELDS = new Set(['C1', 'C2', 'C3', 'C4'])
const noPatientRequired = (type: string) => /\(KNC\)|\(KPCs?\)/.test(type)
const incidentRequired = (data: Record<string, string>) => INCIDENT_FIELDS.map(f => f.code).filter(code =>
  !INCIDENT_OPTIONAL.has(code) && !(PATIENT_FIELDS.has(code) && noPatientRequired(String(data.A7 || ''))))

const INVESTIGATION_FIELDS: IncidentField[] = [
  { code: '1', label: 'Tipe Insiden dan Subtipe Insiden', type: 'text' },
  { code: '2', label: 'Tipe Harm', type: 'text' },
  { code: '3A', label: 'Masalah, Asuhan Pelayanan / Care Management Problem (CMP)', type: 'textarea' },
  { code: '3B', label: 'Masalah, Masalah Pelayanan / Service Delivery Problem (SDP)', type: 'textarea' },
  { code: '4A', label: 'Penyebab Langsung', type: 'textarea' },
  { code: '4B', label: 'Akar Masalah', type: 'textarea' },
  { code: '4C', label: 'Grading Risk', type: 'select', options: ['Rendah', 'Sedang', 'Tinggi', 'Ekstrem'] },
  { code: '5', label: 'Orang yang Terlibat sebagai Penyebab Langsung Insiden', type: 'textarea' },
  { code: '6', label: 'Proses / Fase Pelayanan Saat Terjadi Insiden', type: 'textarea' },
  { code: '7', label: 'Faktor-Faktor Kontributor', type: 'textarea' },
  { code: '8A', label: 'Faktor Mitigasi, Untuk Pasien', type: 'textarea' },
  { code: '8B', label: 'Faktor Mitigasi, Untuk Fasyankes', type: 'textarea' },
  { code: '8C', label: 'Faktor Mitigasi, Untuk Faktor Penyebab Terkait', type: 'textarea' },
  { code: '9', label: 'Cara Mendeteksi Insiden', type: 'textarea' },
  { code: '10', label: 'Dampak pada Fasyankes', type: 'textarea' },
  { code: '11', label: 'Rekomendasi', type: 'textarea' },
  { code: '12', label: 'Tindakan yang Akan Dilakukan', type: 'textarea' },
  { code: '13A', label: 'Tindakan Perbaikan, Kepada Pasien', type: 'textarea' },
  { code: '13B', label: 'Tindakan Perbaikan, Kepada Fasyankes', type: 'textarea' },
  { code: '14A', label: 'Tindakan untuk Mengurangi Risiko, Untuk Pasien', type: 'textarea' },
  { code: '14B', label: 'Tindakan untuk Mengurangi Risiko, Untuk Petugas', type: 'textarea' },
  { code: '14C', label: 'Tindakan untuk Mengurangi Risiko, Untuk Fasyankes', type: 'textarea' },
  { code: '14D', label: 'Tindakan untuk Mengurangi Risiko, Untuk Faktor Penyebab Terkait', type: 'textarea' },
  { code: '15', label: 'Hierarki kekuatan tindakan', type: 'select', options: ['Kuat', 'Sedang', 'Lemah'], hint: 'Pilih tingkat kekuatan tindakan berdasarkan perubahan desain sistem dan ketergantungan pada perilaku manusia.' },
  { code: '20', label: 'Alasan pemilihan hierarki kekuatan tindakan', type: 'textarea', hint: 'Jelaskan alasan klasifikasi dan mengapa tindakan tersebut diperkirakan efektif.' },
  { code: '16', label: 'Penanggung jawab tindakan (owner)', type: 'text' },
  { code: '17', label: 'Tenggat waktu tindakan (YYYY-MM-DD)', type: 'text' },
  { code: '18', label: 'Metode dan bukti verifikasi efektivitas', type: 'textarea', hint: 'Tetapkan ukuran keberhasilan, sumber bukti, dan siapa yang memverifikasi.' },
  { code: '19', label: 'Tanggal verifikasi efektivitas (YYYY-MM-DD)', type: 'text' },
]
const INVESTIGATION_SECTIONS = [
  { title: 'Klasifikasi & Masalah', codes: ['1', '2', '3A', '3B'] },
  { title: 'Analisis Penyebab', codes: ['4A', '4B', '4C', '5', '6', '7'] },
  { title: 'Faktor Mitigasi & Deteksi', codes: ['8A', '8B', '8C', '9', '10'] },
  { title: 'Rekomendasi, Tindakan & Verifikasi Efektivitas', codes: ['11', '12', '13A', '13B', '14A', '14B', '14C', '14D', '15', '16', '17', '18', '19', '20'] },
]

const SURVEY_DIMENSIONS: { title: string; code: string; items: { code: string; text: string }[] }[] = [
  { code: 'I', title: 'Kepemimpinan & Dukungan Manajemen', items: [
    { code: 'B1', text: 'Pimpinan rumah sakit menunjukkan melalui tindakan nyata, bukan hanya pernyataan, bahwa keselamatan pasien adalah prioritas utama, bukan hanya menjelang akreditasi.' },
    { code: 'B2', text: 'Atasan/kepala unit saya memberikan apresiasi yang nyata ketika staf menemukan dan melaporkan potensi bahaya sebelum berdampak ke pasien.' },
    { code: 'B3', text: 'Atasan/kepala unit saya mempertimbangkan dengan sungguh-sungguh saran staf untuk memperbaiki keselamatan pasien di unit.' },
    { code: 'B4', text: 'Manajemen rumah sakit menyediakan sumber daya (waktu, anggaran, tenaga) yang memadai untuk program keselamatan pasien.' },
  ]},
  { code: 'II', title: 'Beban Kerja, Kendali, & Fasilitas', items: [
    { code: 'B5', text: 'Jumlah staf di unit kami saat ini cukup untuk menangani beban kerja klinis tanpa harus tergesa-gesa yang membahayakan pasien.' },
    { code: 'B6', text: 'Saya memiliki kendali yang wajar atas seberapa banyak dan seberapa cepat pekerjaan saya harus diselesaikan.' },
    { code: 'B7', text: 'Suasana kerja di unit ini pada umumnya tenang dan teratur, bukan kacau/tergesa-gesa.' },
    { code: 'B8', text: 'Peralatan medis, perlengkapan, dan fasilitas fisik yang tersedia memadai untuk memberikan perawatan yang aman.' },
  ]},
  { code: 'III', title: 'Kerja Sama Tim & Keamanan Psikologis', items: [
    { code: 'B9', text: 'Staf di unit ini saling membantu meskipun area tanggung jawab masing-masing sedang tidak sibuk.' },
    { code: 'B10', text: 'Saya merasa aman untuk mengakui kesalahan atau ketidaktahuan saya di depan rekan kerja di unit ini, tanpa takut dianggap tidak kompeten.' },
    { code: 'B11', text: 'Anggota tim di unit ini dapat mengangkat masalah dan isu sulit secara terbuka tanpa rasa takut.' },
    { code: 'B12', text: 'Keterampilan dan kontribusi unik saya dihargai oleh tim di unit kerja saya.' },
  ]},
  { code: 'IV', title: 'Keterbukaan Komunikasi & Pelaporan Insiden', items: [
    { code: 'B13', text: 'Staf di sini merasa bebas mempertanyakan keputusan/tindakan tenaga kesehatan lain yang memiliki jabatan atau kewenangan lebih tinggi.' },
    { code: 'B14', text: 'Staf di unit ini merasa nyaman melaporkan kesalahan yang mereka lakukan sendiri, sekecil apa pun itu.' },
    { code: 'B15', text: 'Kami menerima umpan balik yang jelas tentang tindak lanjut dari laporan insiden keselamatan pasien yang kami sampaikan.' },
  ]},
  { code: 'V', title: 'Serah Terima & Transisi Perawatan', items: [
    { code: 'B16', text: 'Informasi klinis penting tersampaikan dengan lengkap dan akurat saat pergantian shift.' },
    { code: 'B17', text: 'Informasi penting sering “terlewat begitu saja” saat pasien dipindahkan atau dirujuk antar unit di rumah sakit ini. (R)' },
  ]},
  { code: 'VI', title: 'Respons Adil & Pembelajaran Organisasi (Just Culture)', items: [
    { code: 'B18', text: 'Ketika suatu insiden dilaporkan, fokus unit ini adalah memperbaiki sistem/proses, bukan mencari siapa yang harus disalahkan.' },
    { code: 'B19', text: 'Rumah sakit secara aktif melakukan perubahan nyata pada prosedur kerja setelah terjadinya insiden keselamatan pasien.' },
    { code: 'B20', text: 'Kami mengevaluasi kembali apakah perubahan yang dilakukan setelah suatu insiden benar-benar efektif mencegah pengulangan.' },
  ]},
  { code: 'VII', title: 'Keterlibatan Pasien & Keluarga', items: [
    { code: 'B21', text: 'Staf di unit ini secara aktif melibatkan pasien/keluarga dalam pengambilan keputusan tentang rencana perawatan mereka.' },
    { code: 'B22', text: 'Pasien/keluarga diberi kesempatan yang jelas untuk menyampaikan kekhawatiran terkait keselamatan perawatan mereka.' },
    { code: 'B23', text: 'Staf menjelaskan risiko dan tindakan keselamatan kepada pasien/keluarga dengan bahasa yang mudah dipahami.' },
  ]},
  { code: 'VIII', title: 'Keamanan Lingkungan Kerja', items: [
    { code: 'B24', text: 'Rumah sakit memiliki prosedur yang jelas dan tegas untuk melindungi staf dari ancaman/kekerasan verbal maupun fisik dari pasien atau pengunjung.' },
    { code: 'B25', text: 'Saya yakin dapat melaporkan insiden kekerasan di tempat kerja tanpa menghadapi konsekuensi negatif.' },
  ]},
  { code: 'IX', title: 'Penggerak Burnout Tervalidasi', items: [
    { code: 'C1', text: 'Nilai-nilai pribadi saya sejalan dengan nilai-nilai kepemimpinan di unit/rumah sakit saya.' },
    { code: 'C2', text: 'Waktu yang saya habiskan untuk dokumentasi/administrasi SIMRS terasa wajar dan tidak mengorbankan waktu perawatan langsung ke pasien.' },
  ]},
  { code: 'X', title: 'Beban Psikologis, Cedera Moral, & Kelelahan Welas Asih', items: [
    { code: 'C3', text: '(Pengakuan Dampak Stres) Saya sadar bahwa saat beban kerja sangat tinggi dan saya kelelahan, risiko saya melakukan kesalahan klinis meningkat.' },
    { code: 'C4', text: '(Cedera Moral) Saya sering merasa tertekan karena keterbatasan sistem, sarana, atau aturan kerja memaksa saya memberikan perawatan yang menurut saya kurang optimal.' },
    { code: 'C5', text: '(Kelelahan Welas Asih) Saya merasa empati saya terhadap penderitaan pasien menurun dibandingkan saat pertama kali berkarier.' },
    { code: 'C6', text: '(Beban Kognitif) Saya sering merasa pikiran terlalu penuh/lelah secara mental sehingga sulit fokus penuh saat memberikan asuhan klinis.' },
  ]},
  { code: 'XI', title: 'Kepuasan Kerja, Keseimbangan, & Retensi', items: [
    { code: 'C7', text: 'Secara umum, saya menyukai pekerjaan saya dan merasa bangga menjadi bagian dari unit/rumah sakit ini.' },
    { code: 'C8', text: 'Jadwal dan tuntutan kerja saya memungkinkan saya memiliki waktu dan energi yang cukup untuk kehidupan pribadi/keluarga.' },
    { code: 'C9', text: 'Saya berniat untuk tetap bekerja di rumah sakit ini dalam 1–2 tahun ke depan.' },
  ]},
]
const WHO_ITEMS = [
  { code: 'C10', text: '...saya merasa ceria dan bersemangat' },
  { code: 'C11', text: '...saya merasa tenang dan santai' },
  { code: 'C12', text: '...saya merasa aktif dan penuh energi/tenaga' },
  { code: 'C13', text: '...saya bangun tidur dalam keadaan segar dan cukup istirahat' },
  { code: 'C14', text: '...kehidupan sehari-hari saya dipenuhi hal-hal yang menarik minat saya' },
]
const SURVEY_REQUIRED = [
  ...Array.from({ length: 25 }, (_, i) => 'B' + (i + 1)), 'B26',
  ...Array.from({ length: 9 }, (_, i) => 'C' + (i + 1)),
  ...WHO_ITEMS.map(x => x.code), 'D1', 'E1', 'E2',
]

const CSS = `
.ps{display:grid;gap:14px;min-width:0}.ps .glass{position:relative;overflow:hidden;background:linear-gradient(135deg,rgba(255,255,255,.54),rgba(255,255,255,.22));border:1px solid rgba(255,255,255,.72);border-radius:26px;box-shadow:var(--shadow),inset 0 1px 0 rgba(255,255,255,.78);backdrop-filter:blur(24px) saturate(165%);-webkit-backdrop-filter:blur(24px) saturate(165%)}.psHead{padding:20px 22px;display:flex;justify-content:space-between;gap:18px;align-items:flex-start}.psHead h3{font-size:28px;letter-spacing:-.055em;margin:5px 0}.psHead p{margin:0;color:var(--muted);font-size:12px;line-height:1.55;max-width:760px}.psEyebrow{font-size:12px;letter-spacing:.15em;color:#708078;font-weight:900;text-transform:uppercase}.psActions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.psBtn{min-height:41px;padding:10px 13px;border:1px solid rgba(255,255,255,.78);border-radius:13px;background:rgba(255,255,255,.44);color:#264237;font-size:12px;font-weight:900}.psBtn.primary{background:linear-gradient(135deg,var(--accent),var(--accent2));color:#fff;border-color:transparent}.psBtn:disabled{opacity:.55;cursor:not-allowed}.psTabs{padding:6px;display:flex;gap:7px;flex-wrap:wrap}.psTab{border:1px solid rgba(255,255,255,.68);background:rgba(255,255,255,.28);color:#52625b;padding:10px 14px;border-radius:14px;font-size:12px;font-weight:850;min-height:40px}.psTab.active{background:linear-gradient(135deg,rgba(255,255,255,.76),rgba(var(--accent-rgb),.13));color:var(--accent2)}.psKpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.psKpi{padding:15px 17px}.psKpi span{display:block;font-size:12px;color:#6f7d75;text-transform:uppercase;font-weight:900;letter-spacing:.06em}.psKpi strong{font-size:25px;display:block;margin-top:6px;letter-spacing:-.05em}.psKpi small{display:block;color:var(--muted);font-size:12px;margin-top:4px}.psPanel{padding:19px 20px}.psSectionHead{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;padding-bottom:13px;margin-bottom:12px;border-bottom:1px solid rgba(106,124,114,.14)}.psSectionHead h4{font-size:17px;margin:0;letter-spacing:-.035em}.psSectionHead p{margin:4px 0 0;color:var(--muted);font-size:12px;line-height:1.45}.psPill{display:inline-flex;align-items:center;padding:5px 8px;border-radius:999px;background:#edf1ef;color:#54635c;font-size:12px;font-weight:900}.psPill.green{background:#e1f3eb;color:#0e6748}.psPill.amber{background:#fff0d7;color:#8b651d}.psPill.blue{background:#e7eef9;color:#3d5e8b}.psPill.red{background:#fde8e9;color:#9b2632}.psAlert{padding:12px 14px;border-radius:14px;border:1px solid rgba(var(--accent-rgb),.15);background:rgba(var(--accent-rgb),.06);color:#456057;font-size:12px;line-height:1.5}.psAlert.error{border-color:#f5cbce;background:#fff1f1;color:#8e2632}.psAlert.warn{background:#fff8e7;border-color:#f4e1ae;color:#78591d}.psTableWrap{overflow:auto;max-height:calc(100vh - 390px);border-radius:17px;border:1px solid rgba(106,124,114,.14)}.psTable{width:100%;min-width:850px;border-collapse:separate;border-spacing:0}.psTable th,.psTable td{padding:11px 12px;border-bottom:1px solid rgba(106,124,114,.12);font-size:12px;text-align:left;vertical-align:middle}.psTable th{position:sticky;top:0;background:rgba(248,251,249,.96);z-index:2;color:#738079;text-transform:uppercase;letter-spacing:.06em;font-size:12px}.psTable tr:last-child td{border-bottom:0}.psCode{font-weight:900;color:var(--accent2)}.psMuted{color:var(--muted)}.psEmpty{padding:36px 18px;text-align:center;color:var(--muted);font-size:12px}.psFormSection{padding:18px 0;border-bottom:1px solid rgba(106,124,114,.13)}.psFormSection:first-child{padding-top:0}.psFormSection:last-child{border-bottom:0}.psFormHeading{display:flex;align-items:center;gap:11px;margin-bottom:13px}.psFormLetter{width:34px;height:34px;border-radius:11px;display:grid;place-items:center;background:linear-gradient(135deg,var(--accent),var(--accent2));color:white;font-size:12px;font-weight:950}.psFormHeading h4{margin:0;font-size:15px}.psFormHeading p{margin:3px 0 0;font-size:12px;color:var(--muted)}.psFormGrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 14px}.psField.full{grid-column:1/-1}.psLabel{display:block;font-size:12px;color:#6f7d75;font-weight:900;text-transform:uppercase;letter-spacing:.055em;margin:0 0 6px 2px;line-height:1.45}.psRequired{color:#c32b3c}.psHint{font-size:12px;line-height:1.45;font-style:italic;color:var(--muted);margin:-1px 2px 7px}.psField input,.psField select,.psField textarea,.psFilter input,.psFilter select{width:100%;min-height:44px;border:1px solid rgba(35,63,50,.12);border-radius:13px;background:rgba(255,255,255,.58);padding:10px 12px;color:var(--ink);font-size:12px;outline:none}.psField textarea{min-height:96px;resize:vertical;line-height:1.5}.psField input:focus,.psField select:focus,.psField textarea:focus,.psFilter input:focus,.psFilter select:focus{border-color:rgba(var(--accent-rgb),.38);box-shadow:0 0 0 4px rgba(var(--accent-rgb),.07)}.psField input:disabled,.psField select:disabled,.psField textarea:disabled{opacity:.75;background:rgba(235,239,237,.62)}.psRadioGrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.psRadio{display:flex;gap:8px;align-items:flex-start;padding:10px 11px;border:1px solid rgba(35,63,50,.10);border-radius:12px;background:rgba(255,255,255,.56);font-size:12px;line-height:1.4}.psRadio input{width:auto;min-height:0;margin-top:2px;accent-color:var(--accent);flex:0 0 auto}.psFormFooter{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:13px 0 0;margin-top:16px;border-top:1px solid rgba(106,124,114,.14)}.psMetaGrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px;margin-bottom:14px}.psMeta{padding:11px 12px;border:1px solid rgba(106,124,114,.13);background:rgba(255,255,255,.45);border-radius:14px}.psMeta span{display:block;color:var(--muted);font-size:12px;text-transform:uppercase;font-weight:900}.psMeta strong{display:block;margin-top:5px;font-size:12px}.psFilterBar{padding:15px 17px}.psFilterGrid{display:grid;grid-template-columns:1.2fr .8fr 1fr auto;align-items:end;gap:9px}.psFilter label{display:block;font-size:12px;color:#718078;text-transform:uppercase;letter-spacing:.06em;font-weight:900;margin:0 0 6px 2px}.psRcaMap{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;margin-bottom:16px}.psRcaNode{padding:11px;border:1px solid rgba(106,124,114,.14);border-radius:13px;background:rgba(255,255,255,.42)}.psRcaNode b{font-size:12px;color:var(--accent)}.psRcaNode span{display:block;font-size:12px;line-height:1.45;color:var(--muted);margin-top:4px}.psSurveyIntro{padding:18px}.psSurveyIntro h3{font-size:22px;letter-spacing:-.045em;margin:4px 0 7px}.psSurveyIntro p{font-size:12px;color:var(--muted);line-height:1.5;margin:0}.psPrivacy{padding:11px 13px;margin-top:12px;border-radius:13px;border:1px solid #dcefe7;background:#eef8f4;color:#486056;font-size:12px;line-height:1.55}.psSurveyMeta{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px;margin-top:14px}.psSurveyMeta label{display:block;font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#738079;font-weight:900;margin:0 0 6px}.psSurveyMeta select{width:100%;min-height:40px;border:1px solid rgba(35,63,50,.12);border-radius:11px;background:#fff;padding:8px;font-size:12px}.psDim{padding:18px}.psDimHead{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding-bottom:11px;margin-bottom:4px;border-bottom:1px solid rgba(106,124,114,.12)}.psDimHead span{font-size:12px;letter-spacing:.1em;font-weight:950;color:var(--accent)}.psDimHead h4{font-size:15px;margin:3px 0 0}.psDimHead small{font-size:12px;color:var(--muted)}.psQuestion{padding:12px 0;border-bottom:1px solid rgba(106,124,114,.10)}.psQuestion:last-child{border-bottom:0}.psQuestionText{display:flex;gap:10px;font-size:12px;line-height:1.55}.psQCode{min-width:34px;height:23px;border-radius:8px;background:rgba(var(--accent-rgb),.08);color:var(--accent2);display:grid;place-items:center;font-size:12px;font-weight:950}.psScale{display:flex;gap:6px;flex-wrap:wrap;margin:9px 0 0 44px}.psScale button{min-width:39px;min-height:34px;border:1px solid rgba(35,63,50,.12);background:rgba(255,255,255,.72);border-radius:10px;padding:6px 9px;font-size:12px;font-weight:900;color:#52635b}.psScale button span{display:block;font-size:12px;font-weight:650;color:#85928c;margin-top:1px}.psScale button.selected,.psChoiceGrid button.selected,.psBurnout button.selected{background:linear-gradient(135deg,var(--accent),var(--accent2));color:white;border-color:transparent}.psScale button.selected span{color:rgba(255,255,255,.8)}.psChoiceGrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px;margin:9px 0 0 44px}.psChoiceGrid button{border:1px solid rgba(35,63,50,.12);background:rgba(255,255,255,.72);border-radius:11px;padding:9px 10px;font-size:12px;text-align:left;line-height:1.35}.psChoiceGrid.five{grid-template-columns:repeat(5,minmax(0,1fr))}.psBurnout{display:grid;gap:7px}.psBurnout button{display:grid;grid-template-columns:64px 1fr;gap:10px;text-align:left;border:1px solid rgba(35,63,50,.12);background:rgba(255,255,255,.68);border-radius:12px;padding:10px 12px;font-size:12px;line-height:1.45}.psBurnout button b{color:var(--accent)}.psWhoGrid{display:grid;grid-template-columns:1fr 1fr;gap:9px}.psWho{padding:12px;border-radius:14px;background:rgba(255,255,255,.35);border:1px solid rgba(106,124,114,.12)}.psWho b{font-size:12px;color:var(--accent)}.psWho span{display:block;font-size:12px;line-height:1.45;margin-top:3px}.psResults{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}.psResult{padding:12px;border-radius:14px;border:1px solid rgba(106,124,114,.13);background:rgba(255,255,255,.5)}.psResult span{font-size:12px;color:var(--muted);display:block}.psResult strong{font-size:18px;display:block;margin-top:5px}.psBars{display:grid;gap:8px}.psBarRow{display:grid;grid-template-columns:145px 1fr 36px;gap:8px;align-items:center}.psBarRow span,.psBarRow b{font-size:12px}.psBar{height:8px;border-radius:99px;background:#e8eeeb;overflow:hidden}.psBar i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--accent),#71baa0)}.psToast{position:fixed;right:18px;bottom:18px;z-index:120;padding:12px 14px;border-radius:14px;background:rgba(14,39,29,.93);color:#fff;font-size:12px;box-shadow:0 18px 48px rgba(0,0,0,.22)}@media(max-width:1100px){.psKpis{grid-template-columns:repeat(2,minmax(0,1fr))}.psFilterGrid{grid-template-columns:1fr 1fr}.psSurveyMeta{grid-template-columns:1fr 1fr}.psRcaMap{grid-template-columns:repeat(3,1fr)}.psMetaGrid{grid-template-columns:1fr 1fr}.psChoiceGrid.five{grid-template-columns:repeat(3,1fr)}}@media(max-width:760px){.psHead{display:block}.psHead h3{font-size:24px}.psHead p{max-width:none}.psActions{margin-top:12px}.psKpis{grid-template-columns:1fr 1fr}.psFormGrid{grid-template-columns:1fr}.psField.full{grid-column:auto}.psRadioGrid{grid-template-columns:1fr}.psFormFooter{display:block}.psFormFooter .psActions{margin-top:9px;justify-content:flex-start}.psRcaMap{grid-template-columns:1fr 1fr}.psSurveyMeta{grid-template-columns:1fr 1fr}.psWhoGrid{grid-template-columns:1fr}.psResults{grid-template-columns:1fr 1fr}.psChoiceGrid,.psChoiceGrid.five{grid-template-columns:1fr 1fr}.psScale{margin-left:0}.psChoiceGrid{margin-left:0}.psTableWrap{max-height:none}.psBarRow{grid-template-columns:115px 1fr 34px}}@media(max-width:480px){.psKpis{grid-template-columns:1fr}.psSurveyMeta,.psMetaGrid{grid-template-columns:1fr}.psChoiceGrid,.psChoiceGrid.five{grid-template-columns:1fr}.psResults{grid-template-columns:1fr 1fr}.psHead{padding:17px}.psPanel,.psDim{padding:15px}.psFormFooter .psActions{display:grid;grid-template-columns:1fr 1fr}.psBurnout button{grid-template-columns:1fr}}
`

function emptyRecord() { return {} as Record<string, string> }
function safeString(value: unknown) { return value == null ? '' : String(value) }
function xmlEscape(value: unknown) {
  return safeString(value).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
}
function spreadsheetCell(value: unknown) {
  const isNumber = typeof value === 'number' && Number.isFinite(value)
  return '<Cell><Data ss:Type="' + (isNumber ? 'Number' : 'String') + '">' + xmlEscape(value) + '</Data></Cell>'
}
function spreadsheetSheet(name: string, rows: unknown[][]) {
  return '<Worksheet ss:Name="' + xmlEscape(name) + '"><Table>' +
    rows.map(row => '<Row>' + row.map(spreadsheetCell).join('') + '</Row>').join('') +
    '</Table></Worksheet>'
}
function makeWorkbook(summaries: unknown[][], details: unknown[][]) {
  return '<?xml version="1.0" encoding="UTF-8"?>' +
    '<?mso-application progid="Excel.Sheet"?>' +
    '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet" xmlns:html="http://www.w3.org/TR/REC-html40">' +
    spreadsheetSheet('Rekap Respons', summaries) + spreadsheetSheet('Jawaban Item', details) + '</Workbook>'
}
function makeResponseIdentity() {
  const raw = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID().replace(/-/g, '')
    : Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('')
  const d = new Date()
  const date = String(d.getFullYear()) + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0')
  return { id: raw.slice(0, 8) + '-' + raw.slice(8, 12) + '-4' + raw.slice(13, 16) + '-a' + raw.slice(17, 20) + '-' + raw.slice(20, 32), code: 'SC-' + date + '-' + raw.slice(0, 12).toUpperCase() }
}

// Formulir laporan tampil sebagai jendela di atas daftar agar tidak perlu scroll ke bawah,
// dengan tombol kembali yang selalu terlihat di bagian atas.
function GradeBox({ data }: { data: Record<string, string> }) {
  const g = gradeIncident(data)
  if (!g) return <div className="psGrade empty" role="status"><strong>Grading risiko</strong><span>Isi D4 (seberapa sering) dan D7 (dampak) untuk melihat grading otomatis.</span></div>
  return <div className={'psGrade ' + g.color} role="status">
    <span className="psGradeChip">{g.label}</span>
    <div><strong>Grading {g.label} · risiko {g.level.toLowerCase()}</strong>
      <span>{g.sentinel ? 'Kejadian sentinel selalu dinilai Merah. ' : ''}Tindak lanjut: {g.action}, {g.deadline}.</span>
      <small>Saran dari matriks dampak × probabilitas; penetapan akhir oleh Tim KP saat investigasi.</small></div>
  </div>
}

function PsFormModal({ label, children, onClose }: { label: string; children: React.ReactNode; onClose: () => void }) {
  const dialogRef = useAccessibleDialog<HTMLElement>({ open: true, onClose })
  // Dirender ke <body> agar latar menutup seluruh layar termasuk sidebar.
  return createPortal(
    <div className="psModalBackdrop" role="presentation">
      <section ref={dialogRef} className="psModalSheet" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
        {children}
      </section>
    </div>,
    document.body,
  )
}

type SafetyTab = 'overview' | 'incidents' | 'investigation' | 'survey' | 'responses'

export default function PatientSafetyWorkspace({
  supabase,
  rooms,
  initialRoomId,
  isSuperAdmin,
  canManageWorkflow,
  focus,
  initialTab = 'overview',
  activeTab,
  showTabs = true,
  onTabChange,
  scopeRoomId = null,
  arcticGrid = false,
  onAskNara,

}: {
  supabase: SupabaseClient
  rooms: Room[]
  initialRoomId: number | null
  scopeRoomId?: number | null
  arcticGrid?: boolean
  isSuperAdmin: boolean
  canManageWorkflow: boolean
  focus?: SafetyFocus | null
  initialTab?: SafetyTab
  activeTab?: SafetyTab
  showTabs?: boolean
  onTabChange?: (tab: SafetyTab) => void
  onAskNara?: (prompt: string, pageContext: string) => void
}) {
  const db = useMemo(() => (supabase as any).schema('aureka_patient_safety'), [supabase])
  const qualityDb = useMemo(() => (supabase as any).schema('aureka_quality'), [supabase])
  const scopeUnitName = scopeRoomId == null ? '' : (rooms.find((room) => Number(room.id) === Number(scopeRoomId))?.name ?? '')
  const normalizeUnitName = (value: unknown) => String(value ?? '').trim().toLocaleLowerCase('id-ID')
  const [localTab, setLocalTab] = useState<SafetyTab>(initialTab)
  const tab = activeTab ?? localTab
  const setTab = (next: SafetyTab) => {
    if (activeTab === undefined) setLocalTab(next)
    onTabChange?.(next)
  }
  // Akses investigasi dan agregat survei tetap dicatat sebagai aktivitas sensitif.
  useEffect(() => { if (tab === 'investigation') logSensitiveView('incident_investigation', 'workspace-investigasi'); else if (tab === 'responses') logSensitiveView('survey_named_response', 'rekapan-survei-agregat') }, [tab])
  useEffect(() => { setLocalTab(initialTab) }, [initialTab])
  const [incidents, setIncidents] = useState<IncidentRow[]>([])
  const [excelImportOpen, setExcelImportOpen] = useState(false)
  const [excelImportBusy, setExcelImportBusy] = useState(false)
  const allowExcelImport = isSuperAdmin && canManageWorkflow && scopeRoomId == null
  const [investigations, setInvestigations] = useState<InvestigationRow[]>([])
  const [responses, setResponses] = useState<CultureResponse[]>([])
  // Data sumber survei hanya dapat dibaca ADMIN; tampilan dan ekspor tetap agregat dengan suppression.
  const canReadResponses = isSuperAdmin
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const saveInFlight = useRef(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    const text = error || message
    if (!text || typeof window === 'undefined') return
    const type = error || /gagal|belum|tidak dapat|periksa|wajib|kesalahan/i.test(text) ? 'error' : /berhasil|tersimpan|dikirim|dihapus/i.test(text) ? 'success' : 'info'
    window.dispatchEvent(new CustomEvent('aureka:notification', { detail: { message: text, type, module: 'Keselamatan Pasien' } }))
  }, [message, error])
  const [search, setSearch] = useState('')
  useEffect(() => { const receive = (event: Event) => { const detail = (event as CustomEvent<{ query?: string }>).detail; const query = String(detail?.query ?? ''); setSearch(query) }; window.addEventListener('aureka:workspace-search', receive); return () => window.removeEventListener('aureka:workspace-search', receive) }, [])
  const [statusFilter, setStatusFilter] = useState('all')
  const [registerYear,setRegisterYear]=useState<number|null>(null)
  const [registerPage,setRegisterPage]=useState(1)
  const [registerPageSize,setRegisterPageSize]=useState(25)
  const [registerSort,setRegisterSort]=useState<IncidentGridSort[]>([])
  const [registerOrder,setRegisterOrder]=useState<IncidentGridColumn[]>(INCIDENT_COLUMN_ORDER)
  const [savedRegisterView,setSavedRegisterView]=useState<IncidentGridView|null>(null)
  const [advancedFilter,setAdvancedFilter]=useState<IncidentAdvancedFilter>(EMPTY_INCIDENT_ADVANCED)
  const [advancedFilterOpen,setAdvancedFilterOpen]=useState(false)
  const advancedError=arcticGrid?incidentAdvancedError(advancedFilter):null
  const [hiddenRegisterColumns,setHiddenRegisterColumns]=useState<IncidentGridColumn[]>([])
  const [columnSettingsOpen,setColumnSettingsOpen]=useState(false)
  useEffect(()=>{setHiddenRegisterColumns([]);setColumnSettingsOpen(false);setRegisterOrder(INCIDENT_COLUMN_ORDER);setRegisterSort([]);setSavedRegisterView(null);setAdvancedFilter(EMPTY_INCIDENT_ADVANCED);setAdvancedFilterOpen(false)},[scopeRoomId,initialRoomId,isSuperAdmin,canManageWorkflow,arcticGrid])
  const [unitFilter, setUnitFilter] = useState(scopeUnitName || 'all')

  const [incidentId, setIncidentId] = useState('')
  const [incidentCode, setIncidentCode] = useState('')
  const [incidentStatus, setIncidentStatus] = useState<IncidentStatus>('draft')
  const [incidentData, setIncidentData] = useState<Record<string, string>>(emptyRecord())
  const incidentLocked = incidentStatus !== 'draft' && !canManageWorkflow
  // Laporan QR yang sedang diproses menjadi laporan IKP resmi.
  const qrProcessing = useRef<string | null>(null)
  const [qrRefresh, setQrRefresh] = useState(0)

  const [investigationId, setInvestigationId] = useState('')
  const [investigationCode, setInvestigationCode] = useState('')
  const [investigationIncidentId, setInvestigationIncidentId] = useState('')
  const [investigationStatus, setInvestigationStatus] = useState('draft')
  const [investigationData, setInvestigationData] = useState<Record<string, string>>(emptyRecord())
  const [staffOptions, setStaffOptions] = useState<StaffOption[]>([])
  const [staffEntityLinks, setStaffEntityLinks] = useState<StaffEntityAttribution[]>([])
  const [incidentStaffId, setIncidentStaffId] = useState('')
  const [incidentReporterExternal, setIncidentReporterExternal] = useState(false)
  const [investigationStaffIds, setInvestigationStaffIds] = useState<string[]>([])
  const [investigationStaffToAdd, setInvestigationStaffToAdd] = useState('')

  const [surveyPeriod, setSurveyPeriod] = useState('2026-Q4')
  const [surveyUnit, setSurveyUnit] = useState('')
  const [surveyProfession, setSurveyProfession] = useState('')
  const [surveyHospitalTenure, setSurveyHospitalTenure] = useState('')
  const [surveyUnitTenure, setSurveyUnitTenure] = useState('')
  const [surveyShift, setSurveyShift] = useState('')
  const [surveyRole, setSurveyRole] = useState('')
  const [surveyPatientContact, setSurveyPatientContact] = useState('')
  const [surveyAnswers, setSurveyAnswers] = useState<Record<string, string>>(emptyRecord())
  const [lastResponseCode, setLastResponseCode] = useState('')
  const [responsePeriodFilter, setResponsePeriodFilter] = useState('')
  const [responseUnitFilter, setResponseUnitFilter] = useState(scopeUnitName || '')
  const surveyUnitOptions = useMemo(() => {
    if (scopeUnitName) return [scopeUnitName]
    if (isSuperAdmin) return rooms.map(room => room.name)
    return Array.from(new Set(staffOptions.map(person => person.room_name))).sort((a,b) => a.localeCompare(b, 'id-ID'))
  }, [scopeUnitName, isSuperAdmin, rooms, staffOptions])

  const loadData = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [nextIncidents, investigationResult] = await Promise.all([
        readAllPages<IncidentRow>((from, to) => db.from('incidents')
          .select('id,incident_code,incident_date,incident_time,unit_name,incident_type,summary,status,form_data,created_at,submitted_at')
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to)),
        readAllPages<InvestigationRow>((from, to) => db.from('investigations')
          .select('id,investigation_code,incident_id,status,form_data,created_at,updated_at')
          .order('updated_at', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to))
          .then((data) => ({ data, error: null as unknown }))
          .catch((error: unknown) => ({ data: null, error })),
      ])
      const scopedIncidents = scopeUnitName
        ? nextIncidents.filter((row) => normalizeUnitName(row.unit_name) === normalizeUnitName(scopeUnitName))
        : nextIncidents
      const scopedIncidentIds = new Set(scopedIncidents.map((row) => String(row.id)))
      setIncidents(scopedIncidents)
      if (investigationResult.error) {
        if (canManageWorkflow) setError('Daftar investigasi belum dapat dimuat: ' + toUserFacingError(investigationResult.error, { fallback: 'Daftar investigasi belum dapat dimuat. Coba muat ulang.' }))
      } else {
        const allInvestigations = investigationResult.data || []
        setInvestigations(scopeUnitName ? allInvestigations.filter((row) => scopedIncidentIds.has(String(row.incident_id))) : allInvestigations)
      }

      // Keep all active, locked staff-to-room assignments; a person may serve in multiple units.
      try {
        const assignments = await readAllPages<{ staff_id: string; room_id: number }>((from, to) => {
          let query = qualityDb.from('staff_team_assignments')
            .select('staff_id,room_id')
            .eq('assignment_status', 'active')
            .eq('is_locked', true)
          if (scopeRoomId != null) query = query.eq('room_id', scopeRoomId)
          return query.order('staff_id', { ascending: true })
            .order('room_id', { ascending: true })
            .range(from, to)
        })
        const roomById = new Map(rooms.map((room) => [Number(room.id), room.name]))
        const roomIdsByStaff = new Map<string, Set<number>>()
        for (const assignment of assignments) {
          const staffId = String(assignment.staff_id)
          if (!roomIdsByStaff.has(staffId)) roomIdsByStaff.set(staffId, new Set<number>())
          roomIdsByStaff.get(staffId)!.add(Number(assignment.room_id))
        }
        const staffIds = Array.from(roomIdsByStaff.keys())
        const staffById = new Map<string, any>()
        for (let offset = 0; offset < staffIds.length; offset += 100) {
          const batch = staffIds.slice(offset, offset + 100)
          const { data: directoryRows, error: directoryError } = await qualityDb
            .from('staff_directory')
            .select('id,employee_code,display_name,profession_group,position_title,directory_status')
            .eq('directory_status', 'available')
            .in('id', batch)
            .order('display_name')
          if (directoryError) throw directoryError
          for (const row of directoryRows || []) staffById.set(String(row.id), row)
        }
        const nextStaff: StaffOption[] = []
        for (const [staffId, assignedRoomIds] of roomIdsByStaff) {
          const row = staffById.get(staffId)
          if (!row) continue
          for (const roomId of assignedRoomIds) {
            const roomName = roomById.get(roomId)
            if (!roomName) continue
            nextStaff.push({
              id: staffId,
              employee_code: String(row.employee_code || ''),
              display_name: String(row.display_name || ''),
              profession_group: String(row.profession_group || ''),
              position_title: String(row.position_title || ''),
              room_id: roomId,
              room_name: roomName,
            })
          }
        }
        setStaffOptions(nextStaff)
      } catch {
        setStaffOptions([])
        setMessage('Direktori tenaga belum dapat dimuat; penautan identitas staf dinonaktifkan sementara. Periksa akses Metadata / Tim Tenaga Kerja.')
      }

      try {
        const entityIds = [
          ...nextIncidents.map((row) => String(row.id)),
          ...((investigationResult.data || []).map((row) => String(row.id))),
        ]
        const links: StaffEntityAttribution[] = []
        for (let offset = 0; offset < entityIds.length; offset += 100) {
          const batch = entityIds.slice(offset, offset + 100)
          const linkRows = await readAllPages<StaffEntityAttribution>((from, to) => qualityDb
            .from('staff_entity_attributions')
            .select('entity_type,entity_id,staff_id,field_key,attribution_type')
            .in('entity_id', batch)
            .order('entity_id', { ascending: true })
            .order('field_key', { ascending: true })
            .order('staff_id', { ascending: true })
            .range(from, to))
          links.push(...linkRows)
        }
        setStaffEntityLinks(links)
      } catch {
        setStaffEntityLinks([])
      }

      if (canReadResponses) {
        const allResponses = await readAllPages<CultureResponse>((from, to) => db.from('culture_responses')
          .select('*')
          .order('submitted_at', { ascending: false })
          .order('response_id', { ascending: true })
          .range(from, to))
        setResponses(scopeUnitName ? allResponses.filter((row) => normalizeUnitName(row.unit_name) === normalizeUnitName(scopeUnitName)) : allResponses)
      } else {
        setResponses([])
      }
    } catch (e) {
      setError('Data Keselamatan Pasien belum dapat dimuat. ' + toUserFacingError(e, { fallback: 'Periksa koneksi dan hak akses, lalu coba kembali.' }))
    } finally {
      setLoading(false)
    }
  }, [db, qualityDb, rooms, canManageWorkflow, isSuperAdmin, canReadResponses, scopeRoomId, scopeUnitName])

  useEffect(() => { void loadData() }, [loadData])
  useEffect(() => {
    const defaultRoom = scopeUnitName || rooms.find(room => room.id === initialRoomId)?.name || ''
    if (defaultRoom) {
      if (!incidentId) setIncidentData(current => ({ ...current, E2: scopeUnitName || current.E2 || defaultRoom }))
      setSurveyUnit(current => scopeUnitName || current || defaultRoom)
    }
  }, [rooms, initialRoomId, scopeUnitName, incidentId])

  const filteredIncidents = useMemo(() => incidents.filter(row => {
    const matchesStatus = statusFilter === 'all' || row.status === statusFilter
    const date=row.incident_date||localDay(row.created_at)
    const matchesYear=registerYear===null||date?.slice(0,4)===String(registerYear)
    const matchesUnit = unitFilter === 'all' || row.unit_name === unitFilter
    const needle = search.toLowerCase().trim()
    const matchesSearch = !needle || [row.incident_code, row.unit_name, row.incident_type, row.summary].join(' ').toLowerCase().includes(needle)
    return matchesYear && matchesStatus && matchesUnit && matchesSearch && (!arcticGrid||matchesIncidentAdvanced(row,advancedFilter))
  }), [incidents, statusFilter, registerYear, unitFilter, search, arcticGrid, advancedFilter])
  useEffect(()=>{setRegisterPage(1)},[statusFilter,registerYear,unitFilter,search,registerPageSize,scopeRoomId,registerSort,arcticGrid,advancedFilter])
  const sortedRegister=useMemo(()=>arcticGrid?sortIncidentGrid(filteredIncidents,registerSort):filteredIncidents,[filteredIncidents,arcticGrid,registerSort])
  const page=incidentGridPage(sortedRegister,registerPage,registerPageSize)
  const registerPages=page.pages
  const currentRegisterPage=page.current
  const registerRows=arcticGrid?page.rows:sortedRegister
  const registerColumns=incidentGridColumns(arcticGrid?hiddenRegisterColumns:[],arcticGrid?registerOrder:[])
  const visibleRegisterKeys=registerColumns.map(([key])=>key)
  const restoreRegisterView=()=>{if(!savedRegisterView)return;const next=normalizeIncidentView(savedRegisterView);setHiddenRegisterColumns(next.hidden);setRegisterOrder(next.order);setRegisterSort(next.sort);setRegisterPageSize(next.pageSize);setRegisterPage(1)}
  const toggleRegisterColumn=(key:IncidentGridColumn)=>{
    if(INCIDENT_GRID_COLUMNS.some(column=>column[0]===key&&column[2]))return
    setHiddenRegisterColumns(current=>current.includes(key)?current.filter(value=>value!==key):[...current,key])
    setRegisterSort(current=>current.filter(sort=>sort.key!==key))
  }
  const renderRegisterCell=(row:IncidentRow,key:IncidentGridColumn)=>{
    switch(key){
      case 'incident_code': return <span className="psCode">{row.incident_code}</span>
      case 'incident_type': {const g=gradeIncident(row.form_data||{});return <>{g&&<span className={'psGradeDot '+g.color} title={'Grading '+g.label} aria-label={'Grading '+g.label}/>}{row.incident_type||'-'}</>}
      case 'status':return <span className={'psPill '+statusClass(row.status)}>{statusLabel(row.status)}</span>
      default:return row[key]||'-'
    }
  }

  const openInvestigations = useMemo(() => investigations.filter(row => row.status !== 'closed'), [investigations])
  const responseGroups = useMemo(() => aggregateSafetyCultureResponses(responses), [responses])
  const filteredResponseGroups = useMemo(() => responseGroups.filter(row =>
    (!responsePeriodFilter || row.period === responsePeriodFilter) &&
    (!responseUnitFilter || row.unit === responseUnitFilter)
  ), [responseGroups, responsePeriodFilter, responseUnitFilter])
  const responseRows = useMemo(() => filteredResponseGroups.filter(row => !row.suppressed), [filteredResponseGroups])
  const hasSuppressedResponseGroups = filteredResponseGroups.some(row => row.suppressed)
  const missingIncident = useMemo(() => incidentRequired(incidentData).filter(code => !String(incidentData[code] || '').trim()), [incidentData])
  // Tanda "wajib diisi" baru muncul setelah pengguna mencoba mengirim.
  const [showMissing, setShowMissing] = useState(false)
  const missingSurvey = useMemo(() => SURVEY_REQUIRED.filter(code => !Object.prototype.hasOwnProperty.call(surveyAnswers, code) || surveyAnswers[code] === ''), [surveyAnswers])
  const roomOptions = surveyUnitOptions.length ? surveyUnitOptions : (scopeUnitName ? [scopeUnitName] : rooms.map(room => room.name))

  const [formOpen, setFormOpen] = useState(false)
  const [confirmClose, setConfirmClose] = useState(false)
  const formSnapshot = useRef('')
  const formDirty = formOpen && JSON.stringify({ data: incidentData, staffId: incidentStaffId, externalReporter: incidentReporterExternal }) !== formSnapshot.current
  // Draf lokal otomatis: isian tidak hilang bila HP/tab tertutup sebelum disimpan.
  // Nama pasien, No. RM, dan usia tidak ikut disimpan di perangkat.
  const [draftUid, setDraftUid] = useState('')
  useEffect(() => { void supabase.auth.getSession().then(({ data }) => setDraftUid(data.session?.user?.id || '')) }, [supabase])
  const draftKey = draftUid ? `aureka-ikp-draft:${draftUid}:${incidentId || 'new'}` : ''
  const [draftOffer, setDraftOffer] = useState<{ data: Record<string, string>; savedAt: number } | null>(null)
  const dropDraft = (key = draftKey) => { try { if (key) { localStorage.removeItem(key); window.dispatchEvent(new Event(IKP_LOCAL_DRAFT_EVENT)) } } catch { /* abaikan */ } }
  useEffect(() => {
    setDraftOffer(null)
    if (!formOpen || !draftKey) return
    try {
      const raw = localStorage.getItem(draftKey)
      if (!raw) return
      const saved = JSON.parse(raw) as { data?: Record<string, string>; savedAt?: number }
      if (!saved?.data || !saved.savedAt || Date.now() - saved.savedAt > DRAFT_TTL) { localStorage.removeItem(draftKey); return }
      if (incidentData._import_source) { localStorage.removeItem(draftKey); return }
      const safeData = Object.fromEntries(Object.entries(saved.data).filter(([k]) => !k.startsWith('_import_') && !DRAFT_SKIP.has(k)))
      if (Object.keys(safeData).length !== Object.keys(saved.data).length) localStorage.setItem(draftKey, JSON.stringify({ savedAt: saved.savedAt, data: safeData }))
      const differs = Object.entries(safeData).some(([k, v]) => String(v || '') !== String(incidentData[k] || ''))
      if (differs) setDraftOffer({ data: safeData, savedAt: saved.savedAt })
    } catch { /* abaikan */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formOpen, draftKey])
  useEffect(() => {
    if (!formOpen || !draftKey || incidentLocked || !formDirty || incidentData._import_source) return
    const t = window.setTimeout(() => {
      try {
        const data = Object.fromEntries(Object.entries(incidentData).filter(([k, v]) => !DRAFT_SKIP.has(k) && !k.startsWith('_import_') && String(v || '').trim()))
        localStorage.setItem(draftKey, JSON.stringify({ savedAt: Date.now(), data }))
         window.dispatchEvent(new Event(IKP_LOCAL_DRAFT_EVENT))
      } catch { /* penyimpanan perangkat penuh/diblokir: abaikan */ }
    }, 800)
    return () => window.clearTimeout(t)
  }, [incidentData, formOpen, draftKey, incidentLocked, formDirty])
  const closeForm = (force = false) => {
    if (saving || saveInFlight.current) return
    if (!force && formDirty) { setConfirmClose(true); return }
    if (force) dropDraft()
    qrProcessing.current = null
    setConfirmClose(false); setFormOpen(false); setError('')
  }
  const notify = (text: string) => {
    setMessage(text)
    window.setTimeout(() => setMessage(current => current === text ? '' : current), 4500)
  }
  const setIncidentValue = (code: string, value: string) => setIncidentData(current => ({ ...current, [code]: value }))
  const setInvestigationValue = (code: string, value: string) => setInvestigationData(current => ({ ...current, [code]: value }))
  const syncStaffEntityAttributions = async (
    entityType: StaffEntityAttribution['entity_type'], entityId: string, fieldKey: string, selectedIds: string[],
    attributionType: StaffEntityAttribution['attribution_type'], unitName: string,
  ): Promise<string> => {
    const uniqueIds = Array.from(new Set(selectedIds.filter(Boolean))).sort()
    const oldIds = staffEntityLinks.filter(link => link.entity_type === entityType && link.entity_id === entityId && link.field_key === fieldKey).map(link => link.staff_id).sort()
    if (oldIds.length === uniqueIds.length && oldIds.every((id, index) => id === uniqueIds[index])) return ''
    const allowedIds = new Set(staffOptions.filter(staff => staff.room_name === unitName).map(staff => staff.id))
    if (uniqueIds.some(id => !allowedIds.has(id))) return 'Data tersimpan, tetapi tautan identitas tidak diubah karena tenaga tidak lagi berada pada roster terkunci unit. Minta Admin/PMKP meninjau pemetaan tim.'
    const { error: deleteError } = await qualityDb.from('staff_entity_attributions').delete().eq('entity_type', entityType).eq('entity_id', entityId).eq('field_key', fieldKey)
    if (deleteError) return 'Data form tersimpan, tetapi tautan identitas lama tidak dapat diperbarui: ' + toUserFacingError(deleteError, { fallback: 'Periksa koneksi lalu coba lagi. Jika berulang, hubungi admin AUREKA.' })
    if (!uniqueIds.length) return ''
    const { data: authData, error: authError } = await supabase.auth.getUser()
    if (authError || !authData.user) return 'Data form tersimpan, tetapi sesi login tidak tersedia untuk mencatat atribusi identitas.'
    const payload = uniqueIds.map(staffId => ({ entity_type: entityType, entity_id: entityId, staff_id: staffId, field_key: fieldKey, attribution_type: attributionType, created_by: authData.user.id, updated_by: authData.user.id }))
    const { error: insertError } = await qualityDb.from('staff_entity_attributions').insert(payload)
    return insertError ? 'Data form tersimpan, tetapi atribusi identitas gagal disimpan: ' + toUserFacingError(insertError, { fallback: 'Periksa koneksi lalu coba lagi. Jika berulang, hubungi admin AUREKA.' }) : ''
  }
  const openIncident = (row: IncidentRow) => {
    setIncidentId(row.id)
    setIncidentCode(row.incident_code)
    setIncidentStatus(row.status as IncidentStatus)
    setIncidentData({ ...(row.form_data || {}) })
    const reporterLink = staffEntityLinks.find((link) => link.entity_type === 'patient_safety_incident' && link.entity_id === row.id && link.field_key === 'E1')
    setIncidentStaffId(reporterLink?.staff_id || '')
    setIncidentReporterExternal(false)
    formSnapshot.current = JSON.stringify({ data: { ...(row.form_data || {}) }, staffId: reporterLink?.staff_id || '', externalReporter: false })
    setTab('incidents')
    setError('')
    setMessage('')
    setConfirmClose(false)
    setFormOpen(true)
  }
  const appliedFocus = useRef(0)
  useEffect(() => {
    if (!focus || appliedFocus.current === focus.nonce) return
    if (focus.incidentId) {
      const row = incidents.find(r => r.id === focus.incidentId)
      if (!row) return // tunggu data insiden termuat
      appliedFocus.current = focus.nonce
      openIncident(row)
      return
    }
    appliedFocus.current = focus.nonce
    if (focus.tab) setTab(focus.tab)
    if(focus.incidentFilter){setStatusFilter(focus.incidentFilter.status);setRegisterYear(focus.incidentFilter.year);setSearch('');setAdvancedFilter(EMPTY_INCIDENT_ADVANCED)}
    if (focus.newReport) newIncident()
  }, [focus, incidents])
  const newIncident = () => {
    qrProcessing.current = null
    setIncidentId('')
    setIncidentCode('')
    setIncidentStatus('draft')
    const initial = { E2: rooms.find(room => room.id === initialRoomId)?.name || '' }
    setIncidentData(initial)
    setIncidentStaffId('')
    setIncidentReporterExternal(false)
    formSnapshot.current = JSON.stringify({ data: initial, staffId: '', externalReporter: false })
    setTab('incidents')
    setError('')
    setMessage('')
    setConfirmClose(false)
    setShowMissing(false)
    setFormOpen(true)
  }
  // Tombol "Buat Laporan IKP" di Ringkasan berpindah tab; bila halaman tab dimuat ulang, buka form-nya di sini.
  useEffect(() => {
    if (tab !== 'incidents') return
    try { if (sessionStorage.getItem('aureka-ikp-new') === '1') { sessionStorage.removeItem('aureka-ikp-new'); if (!formOpen) newIncident() } } catch { /* abaikan */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab])
  const saveIncident = async (nextStatus: IncidentStatus) => {
    if (saving || saveInFlight.current) return
    if (nextStatus !== 'draft' && missingIncident.length) {
      setShowMissing(true)
      setError('Laporan belum lengkap. Lengkapi ' + missingIncident.length + ' field wajib sebelum mengirim.')
      return
    }
    saveInFlight.current = true; setSaving(true); setError(''); setMessage('')
    const data = {
      incident_date: incidentData.A2 || null,
      incident_time: incidentData.A3 || null,
      unit_name: incidentData.E2 || '',
      incident_type: incidentData.A7 || '',
      summary: incidentData.A1 || '',
      status: nextStatus,
      form_data: incidentData,
      submitted_at: nextStatus === 'draft' ? null : (incidents.find(row => row.id === incidentId)?.submitted_at || new Date().toISOString()),
    }
    try {
      let result: any
      if (incidentId) {
        result = await db.from('incidents').update(data).eq('id', incidentId).select('id,incident_code,status').single()
      } else {
        result = await db.from('incidents').insert(data).select('id,incident_code,status').single()
      }
      if (result.error) throw result.error
      if (qrProcessing.current) {
        const qrId = qrProcessing.current
        qrProcessing.current = null
        const { data: me } = await supabase.auth.getUser()
        await (supabase as any).schema('aureka_patient_safety').from('public_incident_reports').update({ status: 'diproses', incident_id: String(result.data.id), processed_by: me.user?.id, processed_at: new Date().toISOString() }).eq('id', qrId)
        setQrRefresh((v) => v + 1)
      }
      dropDraft(draftUid ? `aureka-ikp-draft:${draftUid}:new` : '')
      dropDraft(draftUid ? `aureka-ikp-draft:${draftUid}:${result.data.id}` : '')
      window.dispatchEvent(new Event(IKP_REGISTER_EVENT))
      setIncidentId(result.data.id)
      setIncidentCode(result.data.incident_code)
      setIncidentStatus(result.data.status as IncidentStatus)
      formSnapshot.current = JSON.stringify({ data: incidentData, staffId: incidentStaffId, externalReporter: incidentReporterExternal })
      let attributionWarning = ''
      try {
        attributionWarning = await syncStaffEntityAttributions('patient_safety_incident', String(result.data.id), 'E1', incidentStaffId ? [incidentStaffId] : [], 'reporter', incidentData.E2 || '')
      } catch (attributionError) {
        attributionWarning = 'Laporan tersimpan, tetapi atribusi tenaga belum berhasil diperbarui: ' + toUserFacingError(attributionError, { fallback: 'Tautan identitas belum berhasil diperbarui.' })
      }
      await loadData()
      if (nextStatus === 'submitted' && !canManageWorkflow) setFormOpen(false)
      const successMessage = nextStatus === 'submitted' ? 'Laporan berhasil dikirim untuk review. Kode: ' + result.data.incident_code : 'Draft laporan disimpan. Kode: ' + result.data.incident_code
      notify(attributionWarning || successMessage)
    } catch (e) {
      setError('Gagal menyimpan laporan IKP: ' + toUserFacingError(e, { fallback: 'Periksa koneksi dan izin akses. Formulir tetap terbuka.' }))
    } finally { saveInFlight.current = false; setSaving(false) }
  }

  useEffect(() => {
    const existing = investigations.find(row => row.incident_id === investigationIncidentId)
    if (existing) {
      setInvestigationId(existing.id)
      setInvestigationCode(existing.investigation_code)
      setInvestigationStatus(existing.status)
      setInvestigationData({ ...(existing.form_data || {}) })
      setInvestigationStaffIds(staffEntityLinks
        .filter(link => link.entity_type === 'patient_safety_investigation' && link.entity_id === existing.id && link.field_key === '5')
        .map(link => link.staff_id))
    } else {
      setInvestigationId('')
      setInvestigationCode('')
      setInvestigationStatus('draft')
      setInvestigationData(emptyRecord())
      setInvestigationStaffIds([])
      setInvestigationStaffToAdd('')
    }
  }, [investigationIncidentId, investigations, staffEntityLinks])

  const saveInvestigation = async () => {
    if (!canManageWorkflow) { setError('Akses investigasi hanya untuk Admin, Komite PMKP, atau Manajemen yang berwenang.'); return }
    if (!investigationIncidentId) { setError('Pilih laporan IKP yang akan diinvestigasi.'); return }
    if (saving || saveInFlight.current) return
    const targetIncident = incidents.find(row => row.id === investigationIncidentId)
    const targetUnitName = targetIncident?.unit_name || ''
    const savedInvestigation = investigations.find(row => row.id === investigationId)
    const isNewClosure = investigationStatus === 'closed' && savedInvestigation?.status !== 'closed'
    if (isNewClosure) {
      const requiredForClosure = ['12', '15', '16', '17', '18', '19', '20']
      const missingClosureFields = requiredForClosure.filter(code => !String(investigationData[code] || '').trim())
      if (missingClosureFields.length) {
        setError('RCA2 belum dapat ditutup. Lengkapi tindakan, hierarki tindakan, penanggung jawab, tenggat, metode/bukti verifikasi, dan tanggal verifikasi efektivitas.')
        return
      }
      const validIsoDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value + 'T00:00:00Z')) && new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value
      if (!validIsoDate(String(investigationData['17'])) || !validIsoDate(String(investigationData['19']))) {
        setError('Format tenggat dan tanggal verifikasi harus YYYY-MM-DD.')
        return
      }
    }
    const oldLinkedIds = staffEntityLinks
      .filter(link => link.entity_type === 'patient_safety_investigation' && link.entity_id === investigationId && link.field_key === '5')
      .map(link => link.staff_id).sort()
    const selectedLinkedIds = Array.from(new Set(investigationStaffIds)).sort()
    const sameAsSavedLinks = oldLinkedIds.length === selectedLinkedIds.length && oldLinkedIds.every((id, index) => id === selectedLinkedIds[index])
    const allowedInvestigationStaff = new Set(staffOptions.filter(staff => staff.room_name === targetUnitName).map(staff => staff.id))
    if (!sameAsSavedLinks && selectedLinkedIds.some(staffId => !allowedInvestigationStaff.has(staffId))) {
      setError('Ada identitas tenaga baru yang tidak berada pada roster terkunci unit. Identitas historis tetap dapat dipertahankan, tetapi perubahan baru harus menggunakan roster unit yang sah.')
      return
    }
    saveInFlight.current = true; setSaving(true); setError(''); setMessage('')
    const formData = investigationData
    const payload = {
      incident_id: investigationIncidentId,
      status: investigationStatus,
      form_data: formData,
      completed_at: investigationStatus === 'closed' ? new Date().toISOString() : null,
    }
    try {
      let result: any
      if (investigationId) {
        result = await db.from('investigations').update(payload).eq('id', investigationId).select('id,investigation_code,status').single()
      } else {
        result = await db.from('investigations').insert(payload).select('id,investigation_code,status').single()
      }
      if (result.error) throw result.error
      setInvestigationId(result.data.id)
      setInvestigationCode(result.data.investigation_code)
      let attributionWarning = ''
      try {
        attributionWarning = await syncStaffEntityAttributions('patient_safety_investigation', String(result.data.id), '5', investigationStaffIds, 'involved_person', targetUnitName)
      } catch (attributionError) {
        attributionWarning = 'Investigasi tersimpan, tetapi atribusi tenaga belum berhasil diperbarui: ' + toUserFacingError(attributionError, { fallback: 'Tautan identitas belum berhasil diperbarui.' })
      }
      await loadData()
      notify(attributionWarning || 'Hasil investigasi disimpan. Kode: ' + result.data.investigation_code)
    } catch (e) {
      setError('Gagal menyimpan investigasi: ' + toUserFacingError(e, { fallback: 'Periksa koneksi dan izin akses, lalu coba kembali.' }))
    } finally { saveInFlight.current = false; setSaving(false) }
  }

  const setSurveyAnswer = (code: string, value: string) => setSurveyAnswers(current => ({ ...current, [code]: value }))
  const resetSurvey = () => {
    setSurveyAnswers(emptyRecord())
    setSurveyProfession('')
    setSurveyHospitalTenure('')
    setSurveyUnitTenure('')
    setSurveyShift('')
    setSurveyRole('')
    setSurveyPatientContact('')
    setSurveyUnit(scopeUnitName || '')
    setLastResponseCode('')
    setError('')
    setMessage('')
  }
  const submitSurvey = async () => {
    if (saving || saveInFlight.current) return
    if (!surveyUnit) { setError('Pilih unit kerja untuk metadata survei.'); return }
    if (!surveyProfession) { setError('Pilih profesi / kelompok jabatan.'); return }
    if (!surveyUnitOptions.includes(surveyUnit)) { setError('Unit kerja yang dipilih berada di luar ruang lingkup akses akun ini.'); return }
    if (missingSurvey.length) { setError('Survei belum lengkap: masih ada ' + missingSurvey.length + ' item yang belum dijawab. Gunakan TB untuk item yang tidak relevan.'); return }
    saveInFlight.current = true; setSaving(true); setError(''); setMessage('')
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser()
      if (authError || !authData.user?.id) throw new Error('Sesi login tidak dapat diverifikasi. Silakan masuk kembali.')
      const identity = makeResponseIdentity()
      const payload = {
        response_id: identity.id,
        response_code: identity.code,
        survey_period: surveyPeriod,
        unit_name: surveyUnit,
        identity_mode: 'anonymous' as const,
        profession_group: surveyProfession,
        hospital_tenure: surveyHospitalTenure,
        unit_tenure: surveyUnitTenure,
        shift_pattern: surveyShift,
        primary_role: surveyRole,
        direct_patient_contact: surveyPatientContact,
        answers: surveyAnswers,
        answered_item_count: Object.keys(surveyAnswers).length,
      }
      const result = await db.from('culture_responses').insert(payload)
      if (result.error) throw result.error
      setLastResponseCode(identity.code)
      setSurveyAnswers(emptyRecord())
      setSurveyProfession(''); setSurveyHospitalTenure(''); setSurveyUnitTenure('')
      setSurveyShift(''); setSurveyRole(''); setSurveyPatientContact(''); setSurveyUnit(scopeUnitName || '')
      if (isSuperAdmin) await loadData()
      notify('Respons anonim tersimpan. Identitas responden dan akun pengirim tidak disimpan pada record survei.')
    } catch (e) {
      setError('Respons tidak tersimpan. Tidak ada data lama yang ditimpa. ' + toUserFacingError(e, { fallback: 'Periksa koneksi dan coba kembali.' }))
    } finally { saveInFlight.current = false; setSaving(false) }
  }

  const exportResponses = () => {
    if (!isSuperAdmin) { setError('Ekspor rekapan hanya tersedia untuk Superadmin.'); return }
    const summary: unknown[][] = [
      ['Periode', 'Unit', 'Jumlah responden (n)', 'Rerata penilaian umum E1'],
      ...responseRows.map(row => [row.period, row.unit, row.respondentCount ?? '', row.meanSafetyRating ?? '']),
    ]
    const details: unknown[][] = [
      ['Keterangan perlindungan data'],
      ['Hanya agregat kelompok dengan n minimal 5 yang diekspor.'],
      ['Respons individual, response ID, timestamp, identitas responden, akun pengirim, dan jawaban per individu tidak diekspor.'],
      ['Response rate memerlukan denominator populasi eligible yang disahkan. Composite/positive response memerlukan adaptasi dan kunci skoring instrumen yang tervalidasi.'],
    ]
    const workbook = makeWorkbook(summary, details)
    const blob = new Blob(['\ufeff', workbook], { type: 'application/vnd.ms-excel;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'AUREKA_Rekap_Budaya_Keselamatan_' + new Date().toISOString().slice(0, 10) + '.xls'
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    URL.revokeObjectURL(url)
  }

  const renderIncidentField = (field: IncidentField) => {
    const value = incidentData[field.code] || ''
    const disabled = incidentLocked || saving
    const wide = field.type === 'textarea' || field.type === 'radio'
    const fieldInvalid = showMissing && missingIncident.includes(field.code)
    const fieldErrorId = `incident-field-${field.code}-error`
    const fieldDescribedBy = [field.hint ? `incident-field-${field.code}-hint` : '', fieldInvalid ? fieldErrorId : ''].filter(Boolean).join(' ') || undefined
    const reporterOptions = staffOptions.filter(staff => staff.room_name === (incidentData.E2 || ''))
    const reporterSelectValue = incidentStaffId || (value ? '__unmapped__' : '')
    return <div className={'psField' + (wide ? ' full' : '')} key={field.code}>
      <label className="psLabel" id={`incident-field-${field.code}-label`} htmlFor={`incident-field-${field.code}`}>{field.code} · {field.label} {incidentRequired(incidentData).includes(field.code) ? <span className="psRequired">*</span> : <small style={{ fontWeight: 500, opacity: .7 }}>(opsional)</small>}</label>
      {field.hint ? <div className="psHint" id={`incident-field-${field.code}-hint`}>{field.hint}</div> : null}
      {field.code === 'E1' ? <><select id={`incident-field-${field.code}`} aria-labelledby={`incident-field-${field.code}-label`} aria-invalid={fieldInvalid || undefined} aria-describedby={fieldDescribedBy} value={incidentReporterExternal ? '__external__' : reporterSelectValue} disabled={disabled} onChange={event => {
        const value = event.target.value
        if (value === '__external__') {
          const currentStaff = reporterOptions.find(item => item.id === incidentStaffId)
          if (currentStaff && incidentData.E1 === currentStaff.display_name) setIncidentValue('E1', '')
          setIncidentStaffId('')
          setIncidentReporterExternal(true)
          return
        }
        const staff = reporterOptions.find(item => item.id === value)
        setIncidentStaffId(staff?.id || '')
        setIncidentReporterExternal(false)
        setIncidentValue('E1', staff?.display_name || '')
      }}>
        <option value="">Pilih pelapor dari roster terkunci unit…</option>
        {value && !incidentStaffId ? <option value="__unmapped__" disabled>{value} · Belum terhubung ke direktori AUREKA</option> : null}
        {reporterOptions.map(staff => <option key={staff.id} value={staff.id}>{staff.display_name}, {staff.employee_code} · {staff.profession_group}</option>)}
        <option value="__external__">Pelapor bukan tenaga AUREKA / identitas belum dapat dipetakan</option>
      </select>{incidentReporterExternal ? <input aria-label="Nama pelapor dari luar direktori AUREKA" aria-invalid={fieldInvalid || undefined} aria-describedby={fieldDescribedBy} value={value} disabled={disabled} onChange={event => setIncidentValue('E1', event.target.value)} placeholder="Nama pelapor dari luar direktori AUREKA" /> : null}<div className="psHint">{incidentStaffId ? 'Identitas pelapor tertaut ke staff_id AUREKA dan terkunci pada unit laporan.' : incidentReporterExternal ? 'Pelapor non-tenaga AUREKA: nama disimpan sebagai teks dan tidak ditautkan sebagai pegawai internal.' : value ? 'Nama yang tersimpan belum terhubung ke ID kanonik. Pilih tenaga yang benar jika pelapor merupakan staf rumah sakit.' : 'Untuk pelapor internal, pilih tenaga yang sudah terkunci pada roster unit. Pelapor dari luar direktori dapat dipilih pada opsi terakhir.'}</div></>
      : field.type === 'radio' ? <div className="psRadioGrid" role="group" aria-labelledby={`incident-field-${field.code}-label`} aria-invalid={fieldInvalid || undefined} aria-describedby={fieldDescribedBy}>
        {(field.options || []).map(option => <label className="psRadio" key={option}>
          <input type="radio" name={'incident-' + field.code} value={option} checked={value === option} disabled={disabled}
            onChange={() => setIncidentValue(field.code, option)} />
          <span>{option}</span>
        </label>)}
      </div> : field.type === 'textarea' ?
        <textarea id={`incident-field-${field.code}`} aria-labelledby={`incident-field-${field.code}-label`} aria-invalid={fieldInvalid || undefined} aria-describedby={fieldDescribedBy} value={value} rows={field.code === 'B1' || field.code === 'A8' ? 5 : 3} disabled={disabled}
          onChange={event => setIncidentValue(field.code, event.target.value)} placeholder="Masukkan informasi..." /> :
        field.type === 'select' ?
          <select id={`incident-field-${field.code}`} aria-labelledby={`incident-field-${field.code}-label`} aria-invalid={fieldInvalid || undefined} aria-describedby={fieldDescribedBy} value={value} disabled={disabled} onChange={event => setIncidentValue(field.code, event.target.value)}>
            <option value="">Pilih unit kerja</option>{value && !roomOptions.includes(value) ? <option value={value}>{value} · Nama historis / belum dipetakan</option> : null}{roomOptions.map(name => <option key={name} value={name}>{name}</option>)}
          </select> :
          <input id={`incident-field-${field.code}`} aria-labelledby={`incident-field-${field.code}-label`} aria-invalid={fieldInvalid || undefined} aria-describedby={fieldDescribedBy} type={field.type} value={value} disabled={disabled} onChange={event => setIncidentValue(field.code, event.target.value)} />
      }
      {fieldInvalid ? <small id={fieldErrorId} className="psHint" style={{ color: '#b42318', fontWeight: 700 }}>Isian ini wajib diisi.</small> : null}
    </div>
  }
  const renderInvestigationField = (field: IncidentField) => {
    const value = investigationData[field.code] || ''
    const wide = field.type === 'textarea'
    const linkedIncident = incidents.find(row => row.id === investigationIncidentId)
    const unitStaff = staffOptions.filter(staff => staff.room_name === (linkedIncident?.unit_name || ''))
    if (field.code === '5') return <div className="psField full" key={field.code}>
      <label className="psLabel" id={`investigation-field-${field.code}-label`} htmlFor={`investigation-field-${field.code}`}>{field.code} · {field.label}</label>
      <textarea id={`investigation-field-${field.code}`} aria-labelledby={`investigation-field-${field.code}-label`} value={value} rows={3} disabled={!canManageWorkflow || saving} onChange={event => setInvestigationValue(field.code, event.target.value)} placeholder="Uraikan pihak yang terlibat; nama yang dipilih di bawah akan ditautkan ke ID AUREKA." />
      <div style={{display:'grid',gridTemplateColumns:'minmax(0,1fr) auto',gap:8,marginTop:9,alignItems:'end'}}>
        <label className="psField"><span className="psLabel">Tautkan tenaga yang terlibat</span>
          <select value={investigationStaffToAdd} disabled={!canManageWorkflow || saving || !unitStaff.length} onChange={event => setInvestigationStaffToAdd(event.target.value)}>
            <option value="">Pilih tenaga dari roster unit insiden…</option>
            {unitStaff.map(staff => <option key={staff.id} value={staff.id}>{staff.display_name}, {staff.employee_code} · {staff.profession_group}</option>)}
          </select>
        </label>
        <button type="button" className="psBtn" disabled={!canManageWorkflow || saving || !investigationStaffToAdd} onClick={() => {
          const staff = unitStaff.find(item => item.id === investigationStaffToAdd)
          if (!staff) return
          setInvestigationStaffIds(current => current.includes(staff.id) ? current : [...current, staff.id])
          setInvestigationData(current => {
            const oldText = String(current['5'] || '')
            const hasName = oldText.split(/[\n;,]/).some(item => item.trim().toLocaleLowerCase('id') === staff.display_name.toLocaleLowerCase('id'))
            return hasName ? current : { ...current, '5': oldText ? oldText + '\n' + staff.display_name : staff.display_name }
          })
          setInvestigationStaffToAdd('')
        }}>Tambah tenaga</button>
      </div>
      <div style={{display:'flex',flexWrap:'wrap',gap:6,marginTop:7}}>
        {investigationStaffIds.map(staffId => {
          const staff = staffOptions.find(item => item.id === staffId)
          return <span key={staffId} className="psPill blue" style={{display:'inline-flex',gap:7,alignItems:'center'}}>
            {staff?.display_name || ('ID tenaga ' + staffId.slice(0,8))}
            <button type="button" disabled={!canManageWorkflow || saving} aria-label="Lepaskan tautan identitas" onClick={() => setInvestigationStaffIds(current => current.filter(id => id !== staffId))} style={{border:0,background:'transparent',cursor:'pointer',fontWeight:900}}>×</button>
          </span>
        })}
      </div>
    </div>
    return <div className={'psField' + (wide ? ' full' : '')} key={field.code}>
      <label className="psLabel" id={`investigation-field-${field.code}-label`} htmlFor={`investigation-field-${field.code}`}>{field.code} · {field.label}</label>
      {field.type === 'textarea' ?
        <textarea id={`investigation-field-${field.code}`} aria-labelledby={`investigation-field-${field.code}-label`} value={value} rows={3} disabled={!canManageWorkflow || saving} onChange={event => setInvestigationValue(field.code, event.target.value)} placeholder="Masukkan hasil investigasi..." /> :
        field.type === 'select' ?
          <select id={`investigation-field-${field.code}`} aria-labelledby={`investigation-field-${field.code}-label`} value={value} disabled={!canManageWorkflow || saving} onChange={event => setInvestigationValue(field.code, event.target.value)}>
            <option value="">Pilih grading</option>{(field.options || []).map(option => <option key={option}>{option}</option>)}
          </select> :
          <input id={`investigation-field-${field.code}`} aria-labelledby={`investigation-field-${field.code}-label`} value={value} disabled={!canManageWorkflow || saving} onChange={event => setInvestigationValue(field.code, event.target.value)} />
      }
      {field.code === '4C' ? (() => { const g = gradeIncident(linkedIncident?.form_data || {}); return g ? <div className="psHint">Saran dari laporan: <b>{g.level}</b> ({g.label}){value && value !== g.level ? ', berbeda dari pilihan saat ini' : ''}. {!value && canManageWorkflow ? <button type="button" className="psLinkBtn" onClick={() => setInvestigationValue('4C', g.level)}>Pakai saran ini</button> : null}</div> : null })() : null}
    </div>
  }
  const incidentRequiredCount = incidentRequired(incidentData).length
  const incidentCompletion = Math.round(((incidentRequiredCount - missingIncident.length) / Math.max(1, incidentRequiredCount)) * 100)
  const statusLabel = (status: string) => ({
    draft: 'Draf', submitted: 'Dikirim', under_review: 'Ditinjau', investigation: 'Investigasi', active: 'Berjalan',
    action_planned: 'Rencana Tindakan', closed: 'Selesai',
  } as Record<string, string>)[status] || status
  const statusClass = (status: string) => status === 'closed' ? 'green' : status === 'submitted' ? 'blue' : status === 'under_review' || status === 'investigation' || status === 'active' || status === 'action_planned' ? 'amber' : ''

  const safetySummary = <details className="workspaceSummary" open={tab === 'overview' ? true : undefined} data-arctic-support="summary">
      <summary><b>Ringkasan keselamatan</b><span>{incidents.length} laporan · {openInvestigations.length} investigasi aktif</span></summary>
    <div className="psKpis">
      <LiquidGlass className="psKpi"><span>Laporan IKP</span><strong>{incidents.length}</strong></LiquidGlass>
      <LiquidGlass className="psKpi"><span>Belum Closed</span><strong>{incidents.filter(row => row.status !== 'closed').length}</strong><small>Perlu pemantauan</small></LiquidGlass>
      <LiquidGlass className="psKpi"><span>Investigasi Aktif</span><strong>{openInvestigations.length}</strong><small>RCA belum closed</small></LiquidGlass>
      <LiquidGlass className="psKpi"><span>Respons Survey</span><strong>{canReadResponses ? responses.length : '-'}</strong></LiquidGlass>
    </div>
    </details>

  return <div className="ps">
    <style dangerouslySetInnerHTML={{ __html: CSS }} />
    <WorkspaceModuleHeader
      className="psHead"
      title={{
        overview: 'Keselamatan Pasien', incidents: 'Register Insiden',
        investigation: 'Investigasi dan RCA', survey: 'Survei Budaya Keselamatan',
        responses: 'Rekap Survei Budaya Keselamatan',
      }[tab]}
      metrics={tab === 'survey'
        ? [{ label: 'Periode survei', value: surveyPeriod || null }]
        : tab === 'responses' && canReadResponses
          ? [{ label: 'Kelompok dalam rekap yang diizinkan', value: responseRows.length }]
          : tab === 'investigation'
            ? [{ label: 'Investigasi aktif', value: openInvestigations.length }]
            : undefined}
      loading={tab !== 'survey' && loading}
      unavailable={tab !== 'survey' && !!error}
      actions={tab !== 'survey' && <div className="psActions">
        
        <button type="button" className="psBtn" disabled={loading} onClick={() => void loadData()}>{loading ? 'Memuat…' : '↻ Refresh'}</button>
      </div>}
    />

    {tab === 'overview' && safetySummary}

    {showTabs && <div className="psTabs glass">
          {([
            { value: 'overview' as const, label: 'Overview' },
            { value: 'incidents' as const, label: 'Laporan IKP' },
            { value: 'investigation' as const, label: 'Investigasi / RCA' },
            { value: 'survey' as const, label: 'Survey Budaya' },
            ...(canReadResponses ? [{ value: 'responses' as const, label: 'Rekapan Survey' }] : []),
          ]).map(item =>
            <button type="button" key={item.value} className={'psTab' + (tab === item.value ? ' active' : '')} onClick={() => { setTab(item.value); setError(''); setMessage('') }}>{item.label}</button>
          )}
        </div>}

    {error ? <div className="psAlert error">{error}</div> : null}
    {message ? <div className="psAlert">{message}</div> : null}
    {loading ? <div className="psAlert">Memuat data…</div> : null}

    {tab === 'overview' ? <>
      <div className="psOverviewActions" style={{display:'flex',gap:8,flexWrap:'wrap'}}>
        <button type="button" className="psBtn primary" onClick={() => { setError(''); setMessage(''); setTab('incidents') }}>Lihat Register Insiden</button>
        {canManageWorkflow && <button type="button" className="psBtn" onClick={() => { setError(''); setMessage(''); setTab('investigation') }}>Lihat Investigasi</button>}
        <button type="button" className="psBtn" onClick={() => { setError(''); setMessage(''); setTab('survey') }}>Form Survei Tahunan</button>
        {onAskNara && <button type="button" className="psBtn" onClick={() => onAskNara('Analisis agregat keselamatan pasien pada cakupan dan periode data yang sedang diizinkan. Ringkas volume laporan IKP, status proses, investigasi aktif, kelengkapan, dan prioritas pembelajaran. Jangan menampilkan nama pasien, nomor rekam medis, atau identitas pelapor; jangan mengubah data.', 'Keselamatan Pasien · Ringkasan')}>Analisis dengan NARA AI</button>}
      </div>
      <LiquidGlass className="psPanel">
        <div className="psSectionHead"><div><h4>Distribusi status pelaporan insiden</h4><p>Jumlah laporan pada setiap tahap alur; volume laporan bukan angka insidensi.</p></div><span className="psPill">{incidents.length} laporan</span></div>
        <div className="psBars">{[
          ['Draf','draft'],['Dikirim','submitted'],['Ditinjau','under_review'],['Investigasi','investigation'],['Selesai','closed']
        ].map(([label,status])=>{const n=incidents.filter(row=>row.status===status).length;const pct=incidents.length?n/incidents.length*100:0;return <div className="psBarRow" key={status}><span>{label}</span><div className="psBar"><i style={{width:pct+'%'}}/></div><b>{n}</b></div>})}</div>
        <p className="psMuted" style={{fontSize:12,margin:'10px 0 0'}}>Dihitung dari {incidents.length} laporan yang dapat diakses pada ruang lingkup akun. Status dihitung dari data register, bukan interpretasi tingkat keparahan.</p>
      </LiquidGlass>
      <LiquidGlass className="psPanel">
        <div className="psSectionHead"><div><h4>Alur Kerja Keselamatan Pasien</h4></div></div>
        <div className="psRcaMap">
          <div className="psRcaNode"><b>01 · Pelaporan</b><span>IKP dibuat dan dikirim oleh pelapor.</span></div>
          <div className="psRcaNode"><b>02 · Review</b><span>Validasi oleh pengelola keselamatan pasien.</span></div>
          <div className="psRcaNode"><b>03 · Investigasi</b><span>CMP / SDP, penyebab, akar masalah.</span></div>
          <div className="psRcaNode"><b>04 · Tindakan</b><span>Rekomendasi dan pengurangan risiko.</span></div>
          <div className="psRcaNode"><b>05 · Pembelajaran</b><span>Efektivitas perbaikan dan penyelesaian.</span></div>
        </div>
        <div className="psActions"><button type="button" className="psBtn primary" onClick={() => { try { sessionStorage.setItem('aureka-ikp-new', '1') } catch { /* abaikan */ } newIncident(); setTab('incidents') }}>＋ Buat Laporan IKP</button>
          {canManageWorkflow ? <button type="button" className="psBtn" onClick={() => setTab('investigation')}>Buka Investigasi</button> : null}</div>
      </LiquidGlass>
      <LiquidGlass className="psPanel">
        <div className="psSectionHead"><div><h4>Insiden Terbaru</h4></div><button type="button" className="psBtn" onClick={() => setTab('incidents')}>Lihat Semua</button></div>
        {incidents.length ? <WorkspaceTableViewport label="Daftar keselamatan pasien" className="psTableWrap"><table className="psTable"><thead><tr><th>Kode IKP</th><th>Tanggal</th><th>Unit</th><th>Jenis</th><th>Ringkasan</th><th>Status</th><th></th></tr></thead><tbody>
          {incidents.slice(0, 12).map(row => <tr key={row.id}>
            <td><span className="psCode">{row.incident_code}</span></td><td>{row.incident_date || '-'}</td><td>{row.unit_name || '-'}</td>
            <td>{(() => { const g = gradeIncident(row.form_data || {}); return g ? <span className={'psGradeDot ' + g.color} title={'Grading ' + g.label} aria-label={'Grading ' + g.label} /> : null })()}{row.incident_type || '-'}</td><td>{row.summary || '-'}</td><td><span className={'psPill ' + statusClass(row.status)}>{statusLabel(row.status)}</span></td>
            <td><button type="button" className="psBtn" onClick={() => openIncident(row)}>Buka</button></td>
          </tr>)}
        </tbody></table></WorkspaceTableViewport> : <div className="psEmpty">{error ? 'Data belum dapat dimuat. Silakan muat ulang atau hubungi administrator.' : 'Belum ada laporan IKP. Tekan "＋ Laporan Baru" untuk melaporkan insiden pertama.'}</div>}
      </LiquidGlass>
    </> : null}

    {tab === 'incidents' ? <>

      <LiquidGlass className="psPanel">
        <div className="psSectionHead"><div><h4>Register Laporan IKP</h4><p>Cari laporan atau lanjutkan draf.</p></div><div className="psActions"><span className="psPill" role="status">{loading ? "Memuat…" : error ? "Periksa status data" : `${filteredIncidents.length} laporan`}</span>{canManageWorkflow && <button type="button" className="psBtn" aria-controls="ps-register-qr" onClick={() => { const panel = document.getElementById("ps-register-qr"); panel?.focus({ preventScroll: true }); panel?.scrollIntoView({ block: "start" }) }}>Laporan via QR</button>}{allowExcelImport ? <button type="button" className="psBtn" onClick={() => setExcelImportOpen(true)}>Impor Excel / Template</button> : null}<button type="button" className="psBtn primary" onClick={newIncident}>＋ Laporan Baru</button></div></div>
        <div className="psFilterGrid">
          <div className="psFilter psLocalSearch"><label htmlFor="ps-register-search">Cari laporan</label><input id="ps-register-search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Kode, unit, jenis, ringkasan…" /></div>
          <div className="psFilter"><label htmlFor="ps-register-year">Tahun kejadian</label><select id="ps-register-year" value={registerYear??'all'} onChange={event=>setRegisterYear(event.target.value==='all'?null:Number(event.target.value))}><option value="all">Semua tahun</option>{Array.from(new Set([...incidents.map(row=>Number((row.incident_date||localDay(row.created_at)).slice(0,4))),...(registerYear===null?[]:[registerYear])])).filter(Number.isInteger).sort((a,b)=>b-a).map(y=><option key={y} value={y}>{y}</option>)}</select></div>
          <div className="psFilter"><label htmlFor="ps-register-status">Status</label><select id="ps-register-status" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="all">Semua status</option><option value="draft">Draf</option><option value="submitted">Dikirim</option><option value="under_review">Review</option><option value="investigation">Investigasi</option><option value="closed">Selesai</option></select></div>
          <div className="psFilter">{scopeUnitName ? <span>Unit</span> : <label htmlFor="ps-register-unit">Unit</label>}{scopeUnitName ? <div className="psPill green">{scopeUnitName}</div> : <select id="ps-register-unit" value={unitFilter} onChange={event => setUnitFilter(event.target.value)}><option value="all">Semua unit</option>{Array.from(new Set(incidents.map(row => row.unit_name).filter(Boolean))).sort().map(unit => <option key={unit}>{unit}</option>)}</select>}</div>
          
        </div>

        {arcticGrid&&<div className="arcticGridColumnControls">
          <button type="button" className="psBtn" aria-expanded={columnSettingsOpen} aria-controls={columnSettingsOpen?'ps-grid-columns':undefined} onClick={()=>setColumnSettingsOpen(value=>!value)}>Kolom · {registerColumns.length}/{INCIDENT_GRID_COLUMNS.length}</button>
          <button type="button" className="psBtn" data-incident-advanced aria-expanded={advancedFilterOpen} aria-controls={advancedFilterOpen?'ps-grid-advanced':undefined} onClick={()=>setAdvancedFilterOpen(v=>!v)}>Filter lanjutan{Object.values(advancedFilter).some(Boolean)?' · Aktif':''}</button>
          {columnSettingsOpen&&<fieldset id="ps-grid-columns" className="arcticGridColumns"><legend>Kolom register yang ditampilkan</legend>{INCIDENT_GRID_COLUMNS.map(([key,label,required])=><label key={key}><input type="checkbox" checked={!hiddenRegisterColumns.includes(key)} disabled={required} onChange={()=>toggleRegisterColumn(key)}/>{label}{required?' (wajib)':''}</label>)}<button type="button" className="psBtn" onClick={()=>{setHiddenRegisterColumns([]);setRegisterOrder(INCIDENT_COLUMN_ORDER)}}>Reset kolom</button>
          <div className="arcticGridViewSection"><strong>Urutan kolom</strong><p>Kode tetap berada di posisi pertama.</p><ol>{registerOrder.map((key,index)=><li key={key}><span>{INCIDENT_GRID_COLUMNS.find(column=>column[0]===key)?.[1]}</span><button type="button" className="psBtn" data-incident-column-left={key} aria-label={'Geser '+key+' ke kiri'} disabled={index<=1} onClick={()=>setRegisterOrder(order=>moveIncidentColumn(order,key,-1))}>←</button><button type="button" className="psBtn" data-incident-column-right={key} aria-label={'Geser '+key+' ke kanan'} disabled={index===0||index===registerOrder.length-1} onClick={()=>setRegisterOrder(order=>moveIncidentColumn(order,key,1))}>→</button></li>)}</ol></div>
          <div className="arcticGridViewSection"><strong>Urutkan hingga tiga kolom</strong><p>Prioritas diurutkan dari atas ke bawah. Nilai kosong selalu terakhir.</p><ol>{registerSort.map((sort,index)=><li key={sort.key}><span>{index+1}. {INCIDENT_GRID_COLUMNS.find(column=>column[0]===sort.key)?.[1]}</span><button type="button" className="psBtn" aria-label={'Balik urutan '+sort.key} onClick={()=>setRegisterSort(current=>current.map(item=>item.key===sort.key?{...item,direction:item.direction===1?-1:1}:item))}>{sort.direction===1?'Naik':'Turun'}</button><button type="button" className="psBtn" aria-label={'Hapus urutan '+sort.key} onClick={()=>setRegisterSort(current=>current.filter(item=>item.key!==sort.key))}>Hapus</button></li>)}</ol>
          <label>Tambah kriteria urut<select data-incident-add-sort aria-label="Tambah kriteria urut" value="" disabled={registerSort.length>=INCIDENT_SORT_LIMIT} onChange={e=>setRegisterSort(current=>normalizeIncidentSort([...current,{key:e.target.value,direction:1}],visibleRegisterKeys))}><option value="">Pilih kolom</option>{registerColumns.filter(([key])=>!registerSort.some(sort=>sort.key===key)).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><button type="button" className="psBtn" onClick={()=>setRegisterSort([])}>Reset urutan</button></div>
          <div className="arcticGridViewSection"><strong>Tampilan sesi</strong><p>Simpan hanya kolom, urutan, dan jumlah baris; tidak termasuk data, filter, atau pencarian.</p><button type="button" className="psBtn" data-incident-save-view onClick={()=>setSavedRegisterView(normalizeIncidentView({hidden:hiddenRegisterColumns,order:registerOrder,sort:registerSort,pageSize:registerPageSize}))}>Simpan tampilan sesi</button><button type="button" className="psBtn" data-incident-restore-view disabled={!savedRegisterView} onClick={restoreRegisterView}>Pulihkan tampilan</button>{savedRegisterView&&<span role="status">Tampilan tersimpan untuk sesi halaman ini.</span>}</div><small>Hanya mengatur tampilan; tidak mengubah data, pencarian, atau ekspor.</small></fieldset>}
          {advancedFilterOpen&&<fieldset id="ps-grid-advanced" className="arcticGridColumns"><legend>Filter lanjutan register</legend><label>Tanggal awal<input type="date" aria-label="Tanggal awal insiden" value={advancedFilter.from} onChange={e=>setAdvancedFilter(current=>({...current,from:e.target.value}))}/></label><label>Tanggal akhir<input type="date" aria-label="Tanggal akhir insiden" value={advancedFilter.to} onChange={e=>setAdvancedFilter(current=>({...current,to:e.target.value}))}/></label><label>Jenis insiden<select aria-label="Filter jenis insiden" value={advancedFilter.type} onChange={e=>setAdvancedFilter(current=>({...current,type:e.target.value}))}><option value="">Semua jenis</option>{Array.from(new Set(incidents.map(row=>row.incident_type).filter(Boolean))).sort().map(type=><option key={type}>{type}</option>)}</select></label><button type="button" className="psBtn" onClick={()=>setAdvancedFilter(EMPTY_INCIDENT_ADVANCED)}>Reset filter lanjutan</button></fieldset>}
          {advancedError&&<p role="alert">{advancedError}</p>}
        </div>}
        {filteredIncidents.length ? <WorkspaceTableViewport label="Daftar keselamatan pasien · 2" className="psTableWrap" dataFirst={arcticGrid}><table key={arcticGrid?'arctic-register':'legacy-register'} className="psTable" data-arctic-grid={arcticGrid?'incident':undefined} data-ak-sort={arcticGrid?'off':undefined}><thead><tr>{registerColumns.map(([key,label])=><th scope="col" data-column={key} key={key} aria-sort={arcticGrid&&registerSort[0]?.key===key?(registerSort[0].direction===1?'ascending':'descending'):undefined}>{arcticGrid?<button type="button" className="arcticGridSort" onClick={event=>setRegisterSort(current=>toggleIncidentSort(current,key,event.shiftKey))}>{label}<span aria-hidden="true">{registerSort.some(sort=>sort.key===key)?(registerSort.find(sort=>sort.key===key)?.direction===1?'▲':'▼')+(registerSort.length>1?String(registerSort.findIndex(sort=>sort.key===key)+1):''):'↕'}</span></button>:label}</th>)}<th></th></tr></thead><tbody>
          {registerRows.map(row => <tr key={row.id}>{registerColumns.map(([key])=><td key={key} data-column={key}>{renderRegisterCell(row,key)}</td>)}<td><button type="button" className="psBtn" onClick={() => openIncident(row)}>Buka</button></td></tr>)}
        </tbody></table></WorkspaceTableViewport> : <div className="psEmpty">{loading ? 'Memuat register insiden…' : error ? 'Register belum dapat dipastikan lengkap. Muat ulang data.' : incidents.length ? 'Tidak ada laporan sesuai filter.' : 'Belum ada laporan IKP. Tekan "＋ Laporan Baru" untuk melaporkan insiden pertama.'}</div>}
        {arcticGrid&&sortedRegister.length>0&&<div className="arcticGridFooter" aria-label="Paginasi register insiden"><output>{page.start}–{page.end} dari {sortedRegister.length} laporan</output><label>Baris per halaman<select aria-label="Baris per halaman register" value={registerPageSize} onChange={e=>setRegisterPageSize(Number(e.target.value))}>{[25,50,100].map(size=><option key={size} value={size}>{size}</option>)}</select></label><button type="button" disabled={currentRegisterPage===1} onClick={()=>setRegisterPage(currentRegisterPage-1)}>Sebelumnya</button><span>Halaman {currentRegisterPage} / {registerPages}</span><button type="button" disabled={currentRegisterPage===registerPages} onClick={()=>setRegisterPage(currentRegisterPage+1)}>Berikutnya</button></div>}
      </LiquidGlass>
      {canManageWorkflow && <div id="ps-register-qr" tabIndex={-1} role="region" aria-label="Laporan dan pengelolaan QR" style={{scrollMarginTop:"calc(var(--aur-header-h, 64px) + 16px)"}}><QrReportsPanel supabase={supabase} rooms={rooms} refreshKey={qrRefresh} onProcess={(r: QrReport, roomName: string) => {
        newIncident()
        const p = r.payload || {}
        const prefill: Record<string, string> = { E2: roomName }
        for (const k of ['A1', 'A2', 'A3', 'A4', 'A7', 'A8', 'B1', 'D3', 'D6']) if (p[k]) prefill[k] = p[k]
        if (p.reporter_name) prefill.E1 = p.reporter_name
        setIncidentData(prefill)
        setIncidentReporterExternal(!!p.reporter_name)
        qrProcessing.current = r.id
      }} /></div>}
      {!loading && !error && safetySummary}
      {!loading && !error && <details className="workspaceSummary" data-arctic-support="distribution">
        <summary><b>Distribusi status hasil filter</b></summary>
          <div className="psSectionHead"><div><h4>Distribusi status pada hasil filter</h4><p>Distribusi status laporan sesuai filter yang dipilih.</p></div><span className="psPill">{filteredIncidents.length} laporan</span></div>
          {(['draft','submitted','under_review','investigation','closed'] as const).map(status=>{const count=filteredIncidents.filter(row=>row.status===status).length;const share=filteredIncidents.length?count/filteredIncidents.length*100:0;return <div className="psBarRow" key={status}><span>{statusLabel(status)}</span><div className="psBar"><i style={{width:share+'%'}}/></div><b>{count}</b></div>})}
          <p className="psMuted" style={{fontSize:12,margin:'8px 0 0'}}>Dihitung dari {filteredIncidents.length} laporan hasil filter. Ini merupakan distribusi status laporan, bukan rate insiden.</p>
      </details>}
      {excelImportOpen && allowExcelImport ? <PsFormModal label="Impor Excel Register Insiden" onClose={() => { if (!excelImportBusy) setExcelImportOpen(false) }}>
        <IncidentExcelImport supabase={supabase} rooms={rooms} fields={INCIDENT_FIELDS} existing={incidents} onDone={loadData} onBusyChange={setExcelImportBusy} onClose={() => setExcelImportOpen(false)} />
      </PsFormModal> : null}
      {formOpen ? <PsFormModal label={incidentId ? 'Laporan ' + incidentCode : 'Laporan IKP baru'} onClose={() => closeForm()}>
      <div className="psModalTop">
      <div className="psModalBar">
        <button type="button" className="psBackBtn" data-dialog-autofocus disabled={saving} onClick={() => closeForm()}><span aria-hidden="true">←</span> Kembali ke daftar laporan</button>
        <span className="psModalTitle">{incidentId ? incidentCode : 'Laporan IKP baru'}</span>
        <button type="button" className="psCloseBtn" aria-label="Tutup formulir" disabled={saving} onClick={() => closeForm()}>✕</button>
      </div>
      {confirmClose ? <div className="psConfirm" role="alert"><span>Ada isian yang belum disimpan. Tutup formulir tanpa menyimpan?</span><div className="psActions"><button type="button" className="psBtn" onClick={() => setConfirmClose(false)}>Lanjut mengisi</button>{!incidentLocked ? <button type="button" className="psBtn primary" disabled={saving} onClick={() => { setConfirmClose(false); void saveIncident('draft') }}>Simpan Draft</button> : null}<button type="button" className="psBtn danger" disabled={saving} onClick={() => closeForm(true)}>Tutup tanpa simpan</button></div></div> : null}
      </div>
      {saving && <p className="psAlert" role="status">Penyimpanan sedang berlangsung. Formulir tidak dapat ditutup sampai proses selesai.</p>}
      {error ? <div className="psAlert error" role="alert">{error}</div> : null}
      {message ? <div className="psAlert" role="status">{message}</div> : null}
      <LiquidGlass className="psPanel">
        <div className="psSectionHead"><div><div className="psEyebrow">Formulir laporan · Insiden keselamatan pasien</div><h4>{incidentId ? 'Laporan ' + incidentCode : 'Laporan Insiden Keselamatan Pasien'}</h4><p>RAHASIA, UNTUK KEPENTINGAN INTERNAL. Pelaporan untuk pembelajaran dan perbaikan sistem, bukan untuk mencari kesalahan atau menghukum individu (non-punitive). Mohon laporkan maksimal 2×24 jam setelah kejadian.</p></div>
          <div className="psActions"><span className="psPill green">{incidentStatus === 'draft' ? 'Draft' : statusLabel(incidentStatus)}</span></div>
        </div>
        <div className="psMetaGrid">
          <div className="psMeta"><span>Kode Laporan</span><strong>{incidentCode || 'Dibuat saat disimpan'}</strong></div>
          <div className="psMeta"><span>Status Laporan</span><strong>{statusLabel(incidentStatus)}</strong></div>
          <div className="psMeta"><span>Kelengkapan formulir saat ini</span><strong>{incidentCompletion}%</strong></div>
          <div className="psMeta"><span>Isian wajib belum lengkap</span><strong>{missingIncident.length}</strong></div>
        </div>
        {draftOffer ? <div className="psDraftOffer" role="status"><span>Ada isian yang belum tersimpan dari {new Date(draftOffer.savedAt).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}. Nama pasien, No. RM, dan usia perlu diisi ulang.</span><div className="psActions"><button type="button" className="psBtn" onClick={() => { dropDraft(); setDraftOffer(null) }}>Buang</button><button type="button" className="psBtn primary" onClick={() => { setIncidentData(current => ({ ...current, ...draftOffer.data })); setDraftOffer(null) }}>Pulihkan isian</button></div></div> : null}
        {incidentData._import_source ? <div className="psAlert" role="note" style={{ marginBottom: 10, overflowWrap: 'anywhere' }}>
          <strong>Arsip laporan historis · belum divalidasi</strong>
          <p style={{ margin: '5px 0' }}>Laporan berasal dari Excel lama. Periksa informasi sebelum mengirim atau mengubah status. Isian kosong tidak mencerminkan kualitas investigasi.</p>
          <details><summary style={{ cursor: 'pointer' }}>Jejak sumber dan informasi historis</summary>
            <dl style={{ margin: '8px 0', display: 'grid', gap: 6 }}>
              {[
                ['Sumber', incidentData._import_source],
                ['Baris Excel', incidentData._import_row],
                ['Waktu pencatatan sumber', incidentData._import_source_date_time],
                ['Ruangan / lokasi asli', incidentData._import_original_room],
                ['Lokasi spesifik asli', incidentData._import_original_specific_location],
                ['Unit pelapor asli', incidentData._import_original_reporter_unit],
                ['Dampak pada sumber', incidentData._import_source_impact_label],
                ['Probabilitas pada sumber', incidentData._import_source_likelihood_original],
                ['Pernah terjadi di RS (sumber)', incidentData._import_source_recurrence],
                ['Catatan pencegahan / kondisi pada sumber', incidentData._import_source_prevention_original],
                ['Pelaksana pertolongan pada sumber', incidentData._import_source_first_response],
                ['Finalisasi pada sumber', incidentData._import_source_finalization],
                ['Catatan validasi impor', incidentData._import_warnings],
              ].filter(([, value]) => Boolean(value)).map(([label, value]) => <div key={label}><dt style={{ fontWeight: 600 }}>{label}</dt><dd style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{value}</dd></div>)}
            </dl>
            {incidentData._import_raw_json ? <details><summary style={{ cursor: 'pointer', fontWeight: 600 }}>Data Excel asli · {originalSourceEntries(incidentData._import_raw_json).length} nilai sel (rahasia)</summary>
              <div style={{ overflowX: 'auto', marginTop: 8 }}>
                <table className="psTable" style={{ width: '100%' }}><thead><tr><th>Kolom sumber</th><th>Nilai asli</th></tr></thead><tbody>
                  {originalSourceEntries(incidentData._import_raw_json).map(entry => <tr key={entry.column}><td style={{ verticalAlign: 'top', whiteSpace: 'normal', minWidth: 140 }}><b>{entry.label}</b><div className="psMuted">{entry.column}</div></td><td style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', verticalAlign: 'top', minWidth: 180 }}>{entry.value}</td></tr>)}
                </tbody></table>
              </div>
              <details><summary style={{ cursor: 'pointer' }}>Lihat representasi data teknis</summary><pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: 320, overflow: 'auto' }}>{incidentData._import_raw_json}</pre></details>
            </details> : null}
          </details>
        </div> : null}
        <div className="psAlert warn" style={{ marginBottom: 10 }}>Tanda <b>*</b> menunjukkan pertanyaan wajib diisi. Nama pelapor tidak ditampilkan dalam ringkasan daftar insiden; laporan hanya bisa dibuka oleh petugas yang berwenang.</div>
        <nav className="psSectionJump" aria-label="Loncat ke bagian formulir">{INCIDENT_SECTIONS.map(section => <button type="button" key={section.letter} onClick={() => document.getElementById('ikp-sec-' + section.letter)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}><b>{section.letter}</b>{section.title}</button>)}</nav>
        {INCIDENT_SECTIONS.map(section => <section className="psFormSection" id={'ikp-sec-' + section.letter} key={section.letter}>
          <div className="psFormHeading"><span className="psFormLetter">{section.letter}</span><div><h4>{section.title}</h4></div></div>
          <div className="psFormGrid">{section.fields.map(renderIncidentField)}</div>
          {section.letter === 'D' ? <GradeBox data={incidentData} /> : null}
        </section>)}
        {isSuperAdmin&&incidentId&&<SourceLinkedActionsPanel key={incidentId} sourceKind="incident" sourceId={incidentId}/>}
        {canManageWorkflow&&incidentId&&<IncidentImprovementTrace key={incidentId} incidentId={incidentId}/>}
        <div className="psFormFooter"><div className="psMuted" style={{ fontSize: 12 }}>{incidentCode ? 'Kode: ' + incidentCode : 'Laporan baru, kode dibuat otomatis saat disimpan.'}</div>
          <div className="psActions">
            {canManageWorkflow && incidentId ? <>
              <select aria-label="Status laporan insiden" value={incidentStatus} disabled={saving} onChange={event => setIncidentStatus(event.target.value as IncidentStatus)} style={{ minHeight: 41, border: '1px solid rgba(35,63,50,.12)', borderRadius: 12, background: 'rgba(255,255,255,.72)', padding: '8px 10px', fontSize: 12 }}>
                <option value="draft">Draf</option><option value="submitted">Dikirim</option><option value="under_review">Review</option><option value="investigation">Investigasi</option><option value="closed">Selesai</option>
              </select>
              <button type="button" className="psBtn primary" disabled={saving} onClick={() => void saveIncident(incidentStatus)}>{saving ? 'Menyimpan…' : 'Simpan Perubahan'}</button>
            </> : <>
              <button type="button" className="psBtn" disabled={saving || incidentLocked} onClick={() => void saveIncident('draft')}>Simpan Draft</button>
              <button type="button" className="psBtn primary" disabled={saving || incidentLocked} onClick={() => void saveIncident('submitted')}>{saving ? 'Menyimpan…' : 'Simpan & Kirim Review'}</button>
            </>}
          </div>
        </div>
      </LiquidGlass>
      </PsFormModal> : null}
    </> : null}

    {tab === 'investigation' ? <>
      <LiquidGlass className="psPanel">
        <div className="psSectionHead"><div><h4>Investigasi Pascainsiden / RCA2</h4></div>
          
        </div>
        <div className="psPanel" style={{padding:14,marginBottom:12}}>
          <div className="psSectionHead"><div><h4>Status investigasi pascainsiden / RCA2</h4><p>Jumlah investigasi menurut status proses, bukan penilaian individu atau tingkat keparahan.</p></div><span className="psPill">{investigations.length} investigasi</span></div>
          {(['draft','active','action_planned','closed'] as const).map(status=>{const count=investigations.filter(row=>row.status===status).length;const share=investigations.length?count/investigations.length*100:0;const label=status==='draft'?'Draft':status==='active'?'Investigasi berjalan':status==='action_planned'?'Rencana tindakan':'Closed';return <div className="psBarRow" key={status}><span>{label}</span><div className="psBar"><i style={{width:share+'%'}}/></div><b>{count}</b></div>})}
          <p className="psMuted" style={{fontSize:12,margin:'8px 0 0'}}>RCA2 berfokus pada kelemahan sistem dan pembelajaran. Investigasi hanya dapat diselesaikan setelah tindakan, hierarki kekuatan tindakan, penanggung jawab, tenggat, metode/bukti, dan tanggal verifikasi efektivitas dicatat.</p>
        </div>
        {!canManageWorkflow ? <div className="psAlert warn">Akses penyuntingan investigasi dibatasi untuk Admin, Komite PMKP, dan Manajemen. Pelapor tetap dapat melihat investigasi yang terkait dengan laporan miliknya.</div> : null}
        <div className="psFormGrid" style={{ marginBottom: 14 }}>
          <div className="psField full"><label className="psLabel">Pilih Laporan IKP</label>
            <select value={investigationIncidentId} disabled={!canManageWorkflow || saving} onChange={event => setInvestigationIncidentId(event.target.value)}>
              <option value="">Pilih insiden yang akan diinvestigasi</option>
              {incidents.map(row => <option key={row.id} value={row.id}>{row.incident_code} · {row.unit_name} · {row.summary || row.incident_type || 'Tanpa ringkasan'}</option>)}
            </select>
          </div>
          <div className="psField"><label className="psLabel">Kode Investigasi</label><input value={investigationCode || 'Dibuat saat disimpan'} readOnly /></div>
          <div className="psField"><label className="psLabel">Status Investigasi</label><select value={investigationStatus} disabled={!canManageWorkflow || saving} onChange={event => setInvestigationStatus(event.target.value)}><option value="draft">Draf</option><option value="active">Investigasi berjalan</option><option value="action_planned">Rencana tindakan</option><option value="closed">Selesai</option></select></div>
        </div>
        {investigationIncidentId ? <div className="psRcaMap"><div className="psRcaNode"><b>01 · Problem</b><span>CMP / SDP</span></div><div className="psRcaNode"><b>02 · Cause</b><span>Penyebab langsung & faktor kontributor</span></div><div className="psRcaNode"><b>03 · Root</b><span>Akar masalah</span></div><div className="psRcaNode"><b>04 · Response</b><span>Rekomendasi dan tindakan</span></div><div className="psRcaNode"><b>05 · Risk Reduction</b><span>Pasien, petugas, fasyankes</span></div></div> : null}
        {investigationIncidentId ? INVESTIGATION_SECTIONS.map(section => <section className="psFormSection" key={section.title}>
          <div className="psFormHeading"><span className="psFormLetter">{section.title === 'Klasifikasi & Masalah' ? '1' : section.title === 'Analisis Penyebab' ? '2' : section.title === 'Faktor Mitigasi & Deteksi' ? '3' : '4'}</span><div><h4>{section.title}</h4></div></div>
          <div className="psFormGrid">{section.codes.map(code => INVESTIGATION_FIELDS.find(field => field.code === code)).filter((field): field is IncidentField => Boolean(field)).map(renderInvestigationField)}</div>
        </section>) : <div className="psEmpty">Pilih laporan terlebih dahulu untuk membuka formulir investigasi.</div>}
        {isSuperAdmin&&investigationId&&<SourceLinkedActionsPanel key={investigationId} sourceKind="investigation" sourceId={investigationId}/>}
        {investigationIncidentId && canManageWorkflow ? <div className="psFormFooter"><div className="psMuted" style={{ fontSize: 12 }}>Status: {statusLabel(investigationStatus)}</div><div className="psActions"><button type="button" className="psBtn" onClick={() => { setInvestigationData(emptyRecord()); setInvestigationStatus('draft'); setInvestigationId(''); setInvestigationCode('') }}>Kosongkan Form</button><button type="button" className="psBtn primary" disabled={saving} onClick={() => void saveInvestigation()}>{saving ? 'Menyimpan…' : 'Simpan Investigasi'}</button></div></div> : null}
      </LiquidGlass>
      <LiquidGlass className="psPanel">
        <div className="psSectionHead"><div><h4>Register Investigasi</h4></div><span className="psPill">{investigations.length} investigasi</span></div>
        {investigations.length ? <WorkspaceTableViewport label="Daftar keselamatan pasien · 3" className="psTableWrap"><table className="psTable"><thead><tr><th>Kode RCA2</th><th>Insiden</th><th>Status</th><th>Diubah</th><th></th></tr></thead><tbody>
          {investigations.map(row => <tr key={row.id}><td><span className="psCode">{row.investigation_code}</span></td><td>{incidents.find(item => item.id === row.incident_id)?.incident_code || 'Insiden terkait'}</td><td><span className={'psPill ' + statusClass(row.status)}>{statusLabel(row.status)}</span></td><td>{new Date(row.updated_at).toLocaleDateString('id-ID')}</td><td><button type="button" className="psBtn" onClick={() => { setInvestigationIncidentId(row.incident_id); setTab('investigation') }}>Buka</button></td></tr>)}
        </tbody></table></WorkspaceTableViewport> : <div className="psEmpty">Belum ada investigasi yang dapat ditampilkan.</div>}
      </LiquidGlass>
    </> : null}

    {tab === 'survey' ? <SurveyWizard
      meta={{ period: surveyPeriod, setPeriod: setSurveyPeriod, unit: surveyUnit, setUnit: setSurveyUnit,
        profession: surveyProfession, setProfession: setSurveyProfession, hospitalTenure: surveyHospitalTenure, setHospitalTenure: setSurveyHospitalTenure,
        unitTenure: surveyUnitTenure, setUnitTenure: setSurveyUnitTenure, shift: surveyShift, setShift: setSurveyShift,
        role: surveyRole, setRole: setSurveyRole, patientContact: surveyPatientContact, setPatientContact: setSurveyPatientContact }}
      roomOptions={roomOptions}
      dimensions={SURVEY_DIMENSIONS}
      whoItems={WHO_ITEMS}
      required={SURVEY_REQUIRED}
      answers={surveyAnswers}
      setAnswer={setSurveyAnswer}
      saving={saving}
      error={error}
      lastResponseCode={lastResponseCode}
      onSubmit={submitSurvey}
      onReset={resetSurvey}
    /> : null}

    {tab === 'responses' && canReadResponses ? <>
      <LiquidGlass className="psPanel">
        <div className="psSectionHead"><div><h4>Rekapan Agregat Budaya Keselamatan</h4></div><div className="psActions"><button type="button" className="psBtn primary" onClick={exportResponses}>Unduh Agregat Excel (.xls)</button></div></div>
        <div className="psFilterGrid">
          <div className="psFilter"><label>Periode</label><select value={responsePeriodFilter} onChange={event => setResponsePeriodFilter(event.target.value)}><option value="">Semua periode</option>{Array.from(new Set(responses.map(row => row.survey_period))).sort().map(period => <option key={period}>{period}</option>)}</select></div>
          <div className="psFilter"><label>Unit</label>{scopeUnitName ? <div className="psPill green">{scopeUnitName}</div> : <select value={responseUnitFilter} onChange={event => setResponseUnitFilter(event.target.value)}><option value="">Semua unit</option>{Array.from(new Set(responses.map(row => row.unit_name))).sort().map(unit => <option key={unit}>{unit}</option>)}</select>}</div>
          <div className="psFilter"><label>Minimum cell size</label><div className="psPill green">n ≥ 5</div></div>
          <div className="psFilter"><label>Kelompok ditampilkan</label><div className="psPill green">{responseRows.length}</div></div>
        </div>
      </LiquidGlass>
      <LiquidGlass className="psPanel">
        {responseRows.length ? <WorkspaceTableViewport label="Agregat budaya keselamatan" className="psTableWrap"><table className="psTable"><thead><tr><th>Periode</th><th>Unit</th><th>Jumlah responden (n)</th><th>Rerata penilaian umum (E1)</th></tr></thead><tbody>
          {responseRows.map(row => <tr key={row.period + ':' + row.unit}><td>{row.period}</td><td>{row.unit}</td><td>{row.respondentCount}</td><td>{row.meanSafetyRating?.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) ?? '-'}</td></tr>)}
        </tbody></table></WorkspaceTableViewport> : <div className="psEmpty">{hasSuppressedResponseGroups ? 'Tidak ada kelompok yang dapat ditampilkan setelah suppression minimum n≥5.' : 'Belum ada kelompok dengan respons yang memenuhi filter.'}</div>}
        <div className="psAlert" style={{ marginTop: 12 }}>Kelompok dengan n di bawah 5 disembunyikan. Tidak ada response ID, nama, akun pengirim, timestamp, atau jawaban individu pada tabel/ekspor. Response rate belum dihitung karena denominator populasi eligible belum disahkan; composite/positive response juga belum dihitung sebelum adaptasi instrumen, validasi, dan kunci skoring tersedia. Respons historis bernama tetap tersimpan sebagai data lama yang dibatasi RLS, tetapi tidak ditampilkan per individu.</div>
      </LiquidGlass>
    </> : null}

    {tab === 'responses' && !canReadResponses ? <LiquidGlass className="psPanel"><div className="psEmpty">Rekapan agregat hanya tersedia untuk ADMIN. Respons individu tidak ditampilkan kepada Direktur, atasan, atau dashboard unit.</div></LiquidGlass> : null}
    
  </div>
}
