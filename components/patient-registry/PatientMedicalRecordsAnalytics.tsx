'use client'
import ClinicalJourneyPanel from '@/components/patient-registry/ClinicalJourneyPanel'

import { useEffect, useState } from 'react'
import { aurekaSupabase } from '@/lib/aureka/supabase'
import { parsePatientRecordAnalytics, patientRecordCoverage, type PatientRecordAnalytics } from '@/lib/aureka/patient-record-analytics'
import {readWithDeadline,ReadDeadlineError} from '@/lib/ui/read-deadline'
import { toUserFacingError } from '@/lib/ui/error-feedback'
import PatientReadmissionPanel from '@/components/patient-registry/PatientReadmissionPanel'
import PatientCarePatternPanel from '@/components/patient-registry/PatientCarePatternPanel'
import OperationalSignalsPanel from '@/components/governance/OperationalSignalsPanel'
import HistoricalClinicalIntelligence from '@/components/patient-registry/HistoricalClinicalIntelligence'

import DpjpIcd10Workspace from './DpjpIcd10Workspace'

type Room = { id: number; name: string }
type AnalyticsRead =
  | { request: string; data: PatientRecordAnalytics; error?: never }
  | { request: string; data?: never; error: string }

const fmt = (value: number, digits = 0) => value.toLocaleString('id-ID', { maximumFractionDigits: digits })
const fmtCoverage = (value: number | null) => value === null ? 'Belum dapat dihitung' : fmt(value, 1) + '%'

export default function PatientMedicalRecordsAnalytics({
  rooms, initialRoomId, canViewAllRooms, lockRoomScope = false, view, onOpenPatterns, onBack, onAskNara, searchQuery = '',
}: {
  rooms: Room[]; initialRoomId: number | null; canViewAllRooms: boolean; lockRoomScope?: boolean
  view: 'overview' | 'icd' | 'los' | 'readmisi' | 'visite' | 'pemulangan' | 'case-mix'
  onOpenPatterns: () => void
  searchQuery?: string
  onBack: () => void
  onAskNara?: (prompt:string,pageContext:string)=>void
}) {
  const fixedRoom = lockRoomScope || !canViewAllRooms
  const [selectedRoom, setRoom] = useState('')
  const room = fixedRoom ? String(initialRoomId ?? rooms[0]?.id ?? '') : selectedRoom
  const scopeAvailable = !fixedRoom || room !== ''
  const currentYear = new Date().getFullYear()
  const [selectedYear, setYear] = useState('')
  const defaultYear = view === 'icd' ? String(currentYear) : '2026'
  const year = view !== 'icd' && selectedYear === 'all' ? defaultYear : selectedYear || defaultYear
  const years = [...new Set([2025, 2026, 2027, 2028, 2029, currentYear - 1, currentYear])].sort((a, b) => b - a)
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState<AnalyticsRead | null>(null)
  const request = JSON.stringify([room, year, revision])
  const data = result?.request === request ? result.data : undefined
  const error = result?.request === request ? result.error : undefined
  const loading = scopeAvailable && result?.request !== request
  const showSummary = view !== 'readmisi' && view !== 'visite' && view !== 'pemulangan' && view !== 'case-mix' && view !== 'icd'

  useEffect(() => {
    if (!showSummary || !scopeAvailable) return
    const controller = new AbortController()
    const scope = { roomId: room ? Number(room) : null, year: Number(year) }
    void (async () => {
      try {
        const { data, error } = await readWithDeadline(signal=>aurekaSupabase.rpc('aureka_patient_record_analytics', {
          p_room: scope.roomId,
          p_year: scope.year,
        }).abortSignal(signal),controller.signal)
        if (error) throw error
        const analytics = parsePatientRecordAnalytics(data, scope)
        if (!controller.signal.aborted) setResult({ request, data: analytics })
      } catch (cause) {
        if (!controller.signal.aborted) {
          setResult({ request, error: cause instanceof ReadDeadlineError?cause.message:toUserFacingError(cause,{fallback:'Analisis rekam medis belum dapat dimuat. Periksa koneksi dan hak akses.'}) })
        }
      }
    })()
    return () => controller.abort()
  }, [showSummary, scopeAvailable, request, room, year])


  return (
    <section className="patientRecordAnalytics">
      <style>{`
        .patientRecordAnalytics{display:grid;gap:14px;min-width:0;color:var(--ink,#18372b)}
        .patientRecordAnalytics>header h2{margin:0;font-size:clamp(22px,3vw,29px);letter-spacing:-.04em}
        .patientRecordAnalytics>header p{max-width:780px;margin:6px 0 0;color:var(--muted,#718078);font-size:12px;line-height:1.6}
        .pmaKpis{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:9px}
        .pmaKpis article{min-width:0;padding:13px;border:1px solid var(--line,rgba(30,60,45,.14));border-radius:13px;background:#fff}
        .pmaKpis span,.pmaKpis small{display:block;color:var(--muted,#718078);font-size:10px;line-height:1.45}
        .pmaKpis strong{display:block;margin:6px 0;color:#17354c;font-size:clamp(18px,2vw,24px);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
        .pmaGrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
        .patientRecordAnalytics .pmaGrid>.prPanel{min-width:0;padding:15px}
        .patientRecordAnalytics .pmaGrid h3,.patientRecordAnalytics>section h3{margin:0;color:#1c3549;font-size:14px}
        .patientRecordAnalytics .pmaGrid p,.patientRecordAnalytics>section p{margin:5px 0 12px;color:var(--muted,#718078);font-size:11px;line-height:1.55}
        .pmaTrend{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:5px;align-items:end;min-height:150px}
        .pmaMonth{display:grid;grid-template-rows:110px auto auto;gap:4px;min-width:0;text-align:center}
        .pmaTrack{display:flex;align-items:flex-end;justify-content:center;height:110px;border-bottom:1px solid #e4ebe6}
        .pmaBar{width:70%;min-height:2px;border-radius:4px 4px 0 0;background:#347da9}
        .pmaMonth b,.pmaMonth small{font-size:9px;color:#607486}
        .pmaBand{display:grid;grid-template-columns:110px minmax(60px,1fr) 34px;gap:8px;align-items:center;margin:11px 0;font-size:11px}
        .pmaBand span{color:#516779}
        .pmaBand progress,.pmaQualityRow progress{width:100%;height:8px;overflow:hidden;border:0;border-radius:99px;background:#edf2f5}
        .pmaBand progress::-webkit-progress-bar,.pmaQualityRow progress::-webkit-progress-bar{background:#edf2f5;border-radius:99px}
        .pmaBand progress::-webkit-progress-value,.pmaQualityRow progress::-webkit-progress-value{background:#4b88b3;border-radius:99px}
        .pmaBand progress::-moz-progress-bar,.pmaQualityRow progress::-moz-progress-bar{background:#4b88b3;border-radius:99px}
        .pmaBand b{text-align:right;color:#314d62;font-size:11px}
        .pmaQualityRow{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 10px;align-items:center;margin:11px 0;font-size:11px}
        .pmaQualityRow span{color:#516779}.pmaQualityRow b{font-size:11px;color:#26465e;font-variant-numeric:tabular-nums}
        .pmaQualityRow progress{grid-column:1/-1}
        .pmaKpis3{grid-template-columns:repeat(3,minmax(0,1fr))}.pmaDef{font-size:18px!important}
        .pmaReadmit{display:grid;gap:10px}.pmaReadmitBadge{display:inline-block;padding:2px 8px;border-radius:99px;background:#fef3c7;color:#92400e;font-weight:700;font-size:11px}
        .pmaPager{display:flex;gap:10px;align-items:center;justify-content:flex-end;margin-top:10px;font-size:12px;color:#516779}
        html[data-mode="gelap"] .pmaReadmitBadge{background:rgba(245,158,11,.18);color:#fcd34d}
        @media(max-width:640px){.pmaKpis3{grid-template-columns:1fr}}
        .pmaNote{padding:12px 14px;border:1px solid #dbe7ef;border-radius:11px;background:#f6f9fb;color:#4d6477;font-size:11px;line-height:1.6}
        @media(max-width:1100px){.pmaKpis{grid-template-columns:repeat(3,minmax(0,1fr))}.pmaGrid{grid-template-columns:1fr}}
        @media(max-width:640px){.pmaKpis{grid-template-columns:repeat(2,minmax(0,1fr))}.pmaBand{grid-template-columns:95px minmax(45px,1fr) 30px}.pmaTrend{gap:2px}.pmaMonth b,.pmaMonth small{font-size:8px}}
        html[data-mode="gelap"] .patientRecordAnalytics .pmaKpis article{background:rgba(255,255,255,.04);border-color:rgba(255,255,255,.1)}
        html[data-mode="gelap"] .patientRecordAnalytics>header h2,html[data-mode="gelap"] .pmaKpis strong,html[data-mode="gelap"] .patientRecordAnalytics .pmaGrid h3{color:#e6edf5}
        html[data-mode="gelap"] .pmaKpis span,html[data-mode="gelap"] .pmaKpis small,html[data-mode="gelap"] .pmaMonth b,html[data-mode="gelap"] .pmaMonth small,html[data-mode="gelap"] .pmaBand span,html[data-mode="gelap"] .pmaQualityRow span{color:#bdc9d4}
        html[data-mode="gelap"] .pmaBand progress,html[data-mode="gelap"] .pmaQualityRow progress,html[data-mode="gelap"] .pmaBand progress::-webkit-progress-bar,html[data-mode="gelap"] .pmaQualityRow progress::-webkit-progress-bar{background:rgba(255,255,255,.1)}
        html[data-mode="gelap"] .pmaNote{background:rgba(255,255,255,.04);border-color:rgba(255,255,255,.1);color:#bdc9d4}
      `}</style>
      <header>

        <h2>{view === 'case-mix' ? 'Case Mix Klinis' : view === 'visite' ? 'Pola Visite Dokter' : view === 'pemulangan' ? 'Pola Pemulangan' : view === 'readmisi' ? 'Readmisi' : view === 'los' ? 'Lama Rawat (LOS)' : view === 'icd' ? 'Diagnosis ICD-10' : 'Pola Perawatan'}</h2>
        <p>{view === 'overview' ? 'Ringkasan diagnosis, lama rawat, kunjungan ulang, dan pelayanan pasien.' : view === 'icd' ? 'Pemetaan tulisan DPJP dan distribusi kode ICD-10.' : view === 'los' ? 'Lihat lama rawat pasien menurut unit pelayanan.' : view === 'readmisi' ? 'Lihat pasien yang kembali menjalani rawat inap dalam 30 hari.' : view === 'visite' ? 'Lihat pola waktu kunjungan dokter.' : view === 'pemulangan' ? 'Lihat pola hari dan jam pemulangan pasien.' : 'Lihat kelompok diagnosis dan lama rawat pasien.'}</p>
      </header>

      <div className={view === 'icd' ? 'prFilters dpjpIcdPageFilters' : 'prPanel prFilters'}>
        {canViewAllRooms && !lockRoomScope
          ? <label>Unit pelayanan
              <select value={room} onChange={e => setRoom(e.target.value)}>
                <option value="">Semua unit</option>
                {rooms.map(r => <option key={r.id} value={String(r.id)}>{r.name}</option>)}
              </select>
            </label>
          : <label>Unit pelayanan
              <select value={room} disabled>
                {rooms.filter(r => String(r.id) === room).map(r => <option key={r.id} value={String(r.id)}>{r.name}</option>)}
                {!rooms.some(r => String(r.id) === room) && <option value={room}>Unit penugasan</option>}
              </select>
            </label>}
        <label>Tahun
          <select value={year} onChange={e => setYear(e.target.value)}>
            {years.map(y => <option key={y} value={String(y)}>{y}</option>)}
            {view === 'icd' && <option value="all">Semua tahun</option>}
          </select>
        </label>
        <div className="prFilterActions">
          {showSummary && <button type="button" className="prButton" disabled={!scopeAvailable || loading} onClick={() => setRevision(value => value + 1)}>{loading ? 'Memuat…' : 'Muat ulang'}</button>}
          {view === 'overview'
            ? <button type="button" className="prButton primary" onClick={onOpenPatterns}>Lihat Pola Perawatan</button>
            : <button type="button" className="prButton" onClick={onBack}>Ringkasan</button>}
        </div>
      </div>

      {!scopeAvailable && <p className="prEmpty" role="status">Cakupan unit belum tersedia.</p>}
      {(view === 'visite' || view === 'pemulangan') && scopeAvailable && <PatientCarePatternPanel key={JSON.stringify([room,year,view])} room={room} year={year} mode={view}/>}
      {view === 'readmisi' && scopeAvailable && <PatientReadmissionPanel key={JSON.stringify([room, year])} room={room} year={year} />}
      {view === 'icd' && scopeAvailable && <DpjpIcd10Workspace key={JSON.stringify([room,year])} roomId={room?Number(room):null} year={year==='all'?null:Number(year)} searchQuery={searchQuery} />}
      {(view === 'case-mix' || view === 'overview') && scopeAvailable && <HistoricalClinicalIntelligence key={JSON.stringify([room,year,view])} roomId={room?Number(room):null} year={Number(year)} mode={view==='overview'?'reconciliation':'case-mix'}/>}
      {view === 'overview' && scopeAvailable && <ClinicalJourneyPanel key={JSON.stringify([room,year])} year={Number(year)} roomId={room?Number(room):null}/>}
      {view === 'overview' && scopeAvailable && <OperationalSignalsPanel key={JSON.stringify([room,year,revision])} client={aurekaSupabase} roomId={room?Number(room):null} year={Number(year)} mode="episode" onAskNara={onAskNara}/>}
      {showSummary && error && <div className="prAlert" role="alert">{error}</div>}
      {showSummary && loading && !data ? <div className="prPanel prEmpty">Memuat ringkasan rekam medis…</div> : null}
      {showSummary && data && <>
        <div className="pmaKpis">
          <article><span>Catatan perawatan</span><strong>{fmt(data.episodes)}</strong><small>Catatan perawatan dari logbook</small></article>
          <article><span>Jumlah pasien berbeda</span><strong>{fmt(data.unique_patients)}</strong><small>Berdasarkan No. RM valid</small></article>
          <article><span>Rata-rata lama rawat</span><strong>{data.average_los == null ? '—' : fmt(data.average_los, 2)}</strong><small>Hari · {fmt(data.los_count)}/{fmt(data.discharged_inpatients)} catatan rawat inap dengan tanggal keluar</small></article>
          <article><span>Masih dirawat</span><strong>{fmt(data.active_inpatients)}</strong><small>Tanggal keluar belum terisi</small></article>
          <article><span>Catatan dengan kode ICD-10 usulan</span><strong>{fmt(data.icd10_coded)}</strong><small>{fmtCoverage(patientRecordCoverage(data.icd10_coded, data.episodes))}</small></article>
          <article><span>No. RM kosong / tidak valid</span><strong>{fmt(data.invalid_mrn)}</strong><small>{fmtCoverage(patientRecordCoverage(data.valid_mrn, data.episodes))} · No. RM valid</small></article>
        </div>

        {view === 'los' && <div className="pmaGrid pmaGridLos">
          <section className="prPanel">
            <h3>Distribusi lama rawat</h3>
            <details className="workspaceUserHelp"><summary>Ketentuan lama rawat</summary><p>Lama rawat hanya dihitung pada catatan rawat inap dengan tanggal masuk dan keluar yang dapat dihitung.</p></details>
            <p>Kelengkapan data lama rawat {fmtCoverage(patientRecordCoverage(data.los_count, data.discharged_inpatients))} · {fmt(data.discharged_inpatients - data.los_count)} catatan dengan tanggal keluar tanpa lama rawat.</p>
            {data.los_count > 0 && data.los_bands.map(b => <div className="pmaBand" key={b.label}>
              <span>{b.label}</span><progress max={data.los_count} value={b.count} aria-label={b.label} /><b>{fmt(b.count)}</b>
            </div>)}
            {!data.los_count && <p className="prEmpty">Belum ada LOS yang dapat dihitung.</p>}
          </section>
          <section className="prPanel">
            <h3>Pelayanan menurut unit</h3>
            <p>Jumlah catatan dan rata-rata lama rawat menurut unit.</p>
            {data.units?.length
              ? <div className="prTableWrap"><table className="prTable"><thead><tr><th>Unit</th><th>Catatan episode</th><th>Rawat inap</th><th>Masih dirawat</th><th>Rata-rata LOS</th><th>Jumlah LOS</th></tr></thead>
                <tbody>{data.units.map(u => <tr key={u.unit}><td>{u.unit}</td><td>{fmt(u.episodes)}</td><td>{fmt(u.inpatient)}</td><td>{fmt(u.active)}</td><td>{u.average_los == null ? '—' : fmt(u.average_los,2)+' hari'}</td><td>{fmt(u.los_count)}</td></tr>)}</tbody></table></div>
              : <p className="prEmpty">Belum ada ringkasan unit pada periode ini.</p>}
          </section>
        </div>}

      </>}

      {showSummary && <details className="workspaceUserHelp">
        <summary>Cara membaca angka</summary>
        <p>Sumber: Logbook Indikator Mutu. Satu kunjungan dapat tercatat di beberapa unit. Lama rawat menggunakan nilai tersimpan atau selisih tanggal masuk dan keluar, dan hanya mencakup catatan dengan tanggal keluar.</p>
        <p>Halaman ini untuk analisis, bukan untuk memasukkan atau memvalidasi data.</p>
      </details>}
    </section>
  )
}
