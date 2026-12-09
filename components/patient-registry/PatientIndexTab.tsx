'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAccessibleDialog } from '@/components/layout/useAccessibleDialog'
import { aurekaSupabase } from '@/lib/aureka/supabase'
import { toUserFacingError } from '@/lib/ui/error-feedback'
import { requestSensitiveAccess } from '@/lib/aureka/sensitive-access'
import CanonicalEncounterPanel from '@/components/patient-registry/CanonicalEncounterPanel'
import { parsePatientCrossModuleHistory, type PatientCrossModuleHistory } from '@/lib/aureka/patient-cross-module-history'

type PatientRow = {
  id: string
  no_rm: string | null
  nama_pasien: string | null
  tanggal_lahir: string | null
  jenis_kelamin: string | null
  first_seen: string | null
  last_seen: string | null
  total_episode: number
  unit_terakhir: string | null
  diagnosis_terakhir: string | null
  invalid_rm: boolean
}
type Episode = {
  id: string
  unit: string | null
  record_date: string | null
  masuk: string | null
  keluar: string | null
  diagnosis: string | null
  dpjp: string | null
  los: string | null
  rawat_inap: boolean | null
}
type PatientDetail = { diagnosis_terakhir: string | null; episodes: Episode[] }
type Room = { id: number; name: string }
type Props = {
  isAdmin: boolean
  rooms: Room[]
  initialRoomId: number | null
  lockRoomScope: boolean
  search: string
  onClearSearch: () => void
}

const PAGE = 25
const columns = 'id,no_rm,nama_pasien,jenis_kelamin,tanggal_lahir,first_seen,last_seen,total_episode,unit_terakhir,diagnosis_terakhir,invalid_rm'
const toDate = (d: string) => new Date(/^\d{4}-\d{2}-\d{2}$/.test(d) ? d + 'T00:00:00' : d)
const dateFormat = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
const shortDateFormat = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' })
const numberFormat = new Intl.NumberFormat('id-ID')
const fmt = (value: string | null) => {
  if (!value) return '-'
  const date = toDate(value)
  return Number.isNaN(date.getTime()) ? value : dateFormat.format(date)
}
const maskName = (value: string | null) => (value || '').split(/\s+/).filter(Boolean).map(part => part[0] + '•••').join(' ') || '-'

function visitDates(first: string | null, last: string | null) {
  if (!first || !last || first === last) return fmt(last ?? first)
  const start = toDate(first)
  return (start.getFullYear() === toDate(last).getFullYear() ? shortDateFormat.format(start) : fmt(first)) + ' – ' + fmt(last)
}

export default function PatientIndexTab({ isAdmin, rooms, initialRoomId, lockRoomScope, search, onClearSearch }: Props) {
  const searchTerm = search.trim()
  const [query, setQuery] = useState(searchTerm)
  const [page, setPage] = useState(0)
  const [selectedRoomId, setRoomId] = useState<number | null>(null)
  const roomId = lockRoomScope ? initialRoomId : selectedRoomId
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [invalid, setInvalid] = useState(false)
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState<{ key: string; rows: PatientRow[]; count: number; error: string }>()
  const [showIdentity, setShowIdentity] = useState(false)
  const identityRequest = useRef(0)
  const [syncing, setSyncing] = useState(false)
  const [note, setNote] = useState('')
  const [detail, setDetail] = useState<PatientRow | null>(null)
  const viewport = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (searchTerm === query) return
    const timer = window.setTimeout(() => {
      setPage(0)
      setQuery(searchTerm)
    }, 350)
    return () => window.clearTimeout(timer)
  }, [searchTerm, query])

  const key = JSON.stringify([page, query, roomId, from, to, invalid, revision, lockRoomScope])
  const current = result?.key === key && searchTerm === query ? result : undefined
  const loading = !current
  const rows = current?.rows ?? []
  const count = current?.count ?? 0
  const error = current?.error ?? ''
  const offset = page * PAGE
  const filtersActive = selectedRoomId !== null || from || to || invalid || searchTerm

  useEffect(() => {
    if (searchTerm !== query) return
    const controller = new AbortController()
    void (async () => {
      try {
        if (lockRoomScope && roomId === null) throw new Error('Unit kerja belum dapat ditentukan.')
        const { data, count, error } = await aurekaSupabase
          .rpc('aureka_patient_directory_page', {
            p_room: roomId, p_from: from || null, p_to: to || null, p_invalid: invalid, p_query: query || null,
          }, { count: 'exact' })
          .select(columns)
          .order('last_seen', { ascending: false, nullsFirst: false })
          .order('no_rm', { nullsFirst: false })
          .order('id')
          .range(offset, offset + 24)
          .abortSignal(controller.signal)
        if (controller.signal.aborted) return
        if (error) throw error
        if (!Array.isArray(data) || count === null) throw new Error('Respons direktori tidak lengkap.')
        setResult({ key, rows: data as PatientRow[], count, error: '' })
        viewport.current?.scrollTo({ top: 0 })
      } catch (cause) {
        if (!controller.signal.aborted) setResult({
          key, rows: [], count: 0, error: toUserFacingError(cause, { fallback: 'Direktori pasien belum dapat dimuat.' }),
        })
      }
    })()
    return () => controller.abort()
  }, [from, invalid, key, lockRoomScope, offset, query, roomId, searchTerm, to])

  const changeRoom = (id: number | null) => {
    identityRequest.current += 1
    setShowIdentity(false)
    setDetail(null)
    setRoomId(id)
    setPage(0)
  }

  const reset = () => {
    if (selectedRoomId !== null) changeRoom(null)
    setFrom('')
    setTo('')
    setInvalid(false)
    setPage(0)
    setQuery('')
    onClearSearch()
  }

  const sync = async () => {
    setSyncing(true)
    setNote('')
    try {
      const { data, error } = await aurekaSupabase.rpc('aureka_patient_index_sync')
      if (error) throw error
      setNote(`Sinkron selesai. ${numberFormat.format(Number(data ?? 0))} pasien diperbarui dari Logbook.`)
      setPage(0)
      setRevision(value => value + 1)
    } catch (cause) {
      setNote(toUserFacingError(cause, { fallback: 'Sinkronisasi gagal.' }))
    } finally {
      setSyncing(false)
    }
  }

  const toggleIdentity = async () => {
    const request = ++identityRequest.current
    if (showIdentity) {
      setShowIdentity(false)
      return
    }
    const granted = await requestSensitiveAccess('patient_identity', 'direktori-pasien', 'Tampilkan identitas pasien')
    if (granted && request === identityRequest.current) setShowIdentity(true)
  }

  return <section className="piWrap" aria-labelledby="pi-title">
    <header className="piHead">
      <div>
        <div className="piTitle">
          <h1 id="pi-title">Direktori Pasien</h1>
          {current && !error && <span className="piPill" aria-label={`${numberFormat.format(count)} hasil`}>{numberFormat.format(count)}</span>}
        </div>
      </div>
      <div className="piActions">
        <button type="button" className="prButton" aria-pressed={showIdentity} onClick={() => void toggleIdentity()}>{showIdentity ? 'Samarkan identitas' : 'Tampilkan identitas'}</button>
        {isAdmin && <button type="button" className="prButton primary" disabled={syncing} onClick={() => void sync()}>{syncing ? 'Menyinkronkan…' : 'Sinkron ulang dari Logbook'}</button>}
      </div>
    </header>

    <div className="piFilters">
      <select value={roomId ?? ''} disabled={lockRoomScope} aria-label="Filter unit" onChange={event => changeRoom(event.target.value ? Number(event.target.value) : null)}>
        <option value="">Semua unit</option>
        {rooms.map(room => <option key={room.id} value={room.id}>{room.name}</option>)}
      </select>
      <div className="piDateRange" role="group" aria-label="Kunjungan terakhir">
        <span>Kunjungan terakhir</span>
        <input type="date" value={from} max={to || undefined} onChange={event => { setFrom(event.target.value); setPage(0) }} aria-label="Kunjungan terakhir dari tanggal" />
        <input type="date" value={to} min={from || undefined} onChange={event => { setTo(event.target.value); setPage(0) }} aria-label="Kunjungan terakhir sampai tanggal" />
      </div>
      <button type="button" className="prButton piChip" aria-pressed={invalid} onClick={() => { setInvalid(!invalid); setPage(0) }}>No. RM bermasalah</button>
      {filtersActive && <button type="button" className="piReset" onClick={reset}>Reset</button>}
    </div>
    {note && <p className="piMuted" role="status">{note}</p>}

    <div ref={viewport} className="piViewport" role="region" aria-label="Tabel direktori pasien" tabIndex={0} aria-busy={loading}>
      <table className="piTable" data-ak-sort="off" data-ak-cards="off">
        <colgroup><col style={{ width: '15%' }} /><col style={{ width: '22%' }} /><col style={{ width: '18%' }} /><col style={{ width: '20%' }} /><col style={{ width: '25%' }} /></colgroup>
        <thead><tr><th scope="col">No. RM</th><th scope="col">Identitas Pasien</th><th scope="col">Riwayat Kunjungan</th><th scope="col">Layanan Terakhir</th><th scope="col">Diagnosis Terakhir</th></tr></thead>
        <tbody>
          {rows.map(row => <tr key={row.id} className="piRow" onClick={() => setDetail(row)}>
            <td>
              <button type="button" className="piRm piLine" aria-haspopup="dialog" aria-label={`Lihat riwayat ${row.no_rm || 'No. RM kosong'}`}>{row.no_rm || '-'}</button>
              {row.invalid_rm && <span className="piPill piWarning">Bermasalah</span>}
            </td>
            <td>
              <strong className="piLine">{showIdentity ? row.nama_pasien || '-' : maskName(row.nama_pasien)}</strong>
              {showIdentity && (row.jenis_kelamin || row.tanggal_lahir) && <span className="piLine piMuted">{[row.jenis_kelamin === 'L' ? 'Laki-laki' : row.jenis_kelamin === 'P' ? 'Perempuan' : null, row.tanggal_lahir && fmt(row.tanggal_lahir)].filter(Boolean).join(' · ')}</span>}
            </td>
            <td><span className="piPill">{row.total_episode}x</span><span className="piLine piMuted">{visitDates(row.first_seen, row.last_seen)}</span></td>
            <td><span className="piLine">{row.unit_terakhir || '-'}</span></td>
            <td><span className="piLine">{row.diagnosis_terakhir || '-'}</span></td>
          </tr>)}
          {!rows.length && <tr><td className="piEmpty" colSpan={5}>
            {loading ? <span role="status">Memuat data pasien…</span>
              : error ? <span role="alert">{error} <button type="button" className="prButton" onClick={() => { setPage(0); setRevision(value => value + 1) }}>Muat ulang</button></span>
              : invalid ? 'Tidak ada episode dengan No. RM bermasalah untuk filter ini.'
              : filtersActive ? 'Tidak ada pasien yang cocok dengan filter ini.' : 'Belum ada pasien di direktori.'}
          </td></tr>}
        </tbody>
      </table>
    </div>
    <footer className="piFooter">
      <span role="status">{loading ? '25 per halaman' : `${rows.length ? numberFormat.format(offset + 1) + '–' + numberFormat.format(offset + rows.length) : '0'} dari ${numberFormat.format(count)} ${invalid ? 'episode' : 'pasien'}`}</span>
      <div className="piActions" aria-label="Paginasi direktori">
        <button className="prButton" type="button" disabled={page === 0 || loading} onClick={() => setPage(page - 1)}>Sebelumnya</button>
        <span>Halaman {page + 1}{!loading && ` / ${Math.max(page + 1, Math.ceil(count / PAGE))}`}</span>
        <button className="prButton" type="button" disabled={loading || offset + PAGE >= count} onClick={() => setPage(page + 1)}>Berikutnya</button>
      </div>
    </footer>

    {detail && <PatientTimeline key={detail.id} roomId={roomId} patient={detail} showIdentity={showIdentity} onToggleIdentity={() => void toggleIdentity()} onClose={() => setDetail(null)} />}

    <style>{`
      .piWrap{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;min-width:0}
      .piHead,.piTitle,.piActions,.piDateRange,.piFilters,.piFooter{display:flex;align-items:center;gap:8px}
      .piHead,.piFooter{justify-content:space-between;flex-wrap:wrap}
      .piHead h1{margin:0;font-size:clamp(20px,2vw,26px);line-height:1.2}
      .piMuted,.piFooter{font-size:12px;color:var(--aureka-color-foreground-secondary)}
      .piFilters,.piDateRange{flex-wrap:wrap;min-width:0}
      .piFilters{padding:2px 2px 5px}
      .piDateRange{font-size:12px;color:var(--aureka-color-foreground-secondary)}
      .piDateRange input{width:145px}
      .piFilters>*{max-width:100%}
      .piFilters select,.piFilters input{min-height:38px;max-width:190px;padding:0 8px;border:1px solid var(--aureka-color-border-strong);border-radius:10px;background:var(--aureka-color-surface);color:var(--aureka-color-foreground);font:inherit;font-size:13px}
      .piChip{border-radius:999px!important}
      .piChip[aria-pressed="true"]{outline:2px solid currentColor;outline-offset:-3px}
      .piReset,.piRm{border:0;padding:0;background:none;color:inherit;font:inherit;cursor:pointer}
      .piReset{font-size:12px;min-height:38px;text-decoration:underline;color:var(--aureka-color-foreground-secondary)}
      .piViewport{overflow:auto;max-height:clamp(224px,calc(100dvh - 290px),1100px);border-block:1px solid var(--aureka-color-border-strong)}
      .piTable{width:100%;min-width:735px;table-layout:fixed;border-collapse:separate;border-spacing:0;text-align:left;color:var(--aureka-color-foreground);font-size:13px}
      .piTable thead{position:sticky;top:0;z-index:1;background:var(--aureka-color-surface)}
      .piTable th,.piTable td{padding:6px 12px;border-bottom:1px solid var(--aureka-color-border-strong)}
      .piTable th{height:44px;font-size:12px;font-weight:700}
      .piRow td{height:56px;box-sizing:border-box}
      .piRow{cursor:pointer}
      .piRow:hover,.piRow:focus-within{background:var(--aureka-color-surface-raised)}
      .piTable .piLine{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%;line-height:19px}
      .piTable .piRm{min-height:0!important;outline-offset:-1px!important;color:var(--aureka-color-foreground)!important;font-weight:700;text-align:left;font-variant-numeric:tabular-nums}
      .piPill{display:inline-flex;align-items:center;padding:2px 7px;border-radius:999px;background:color-mix(in srgb,var(--aureka-color-primary) 8%,var(--aureka-color-surface));color:var(--aureka-color-foreground-secondary);font-size:11px;font-weight:700;line-height:15px;font-variant-numeric:tabular-nums}
      .piWarning{background:var(--aureka-color-warning-soft);color:var(--aureka-color-foreground);outline:1px solid currentColor;outline-offset:-1px}
      .piEmpty{text-align:center;height:110px}
      .piFooter{position:sticky;bottom:0;background:var(--aureka-color-surface);padding:4px 0;font-variant-numeric:tabular-nums}
      @media(max-width:768px){
        .piHead>.piActions{display:flex;width:100%}
        .piHead .prButton{flex:1 1 0;min-width:0;white-space:normal;padding-inline:6px}
        .piFooter .piActions{gap:6px;flex-wrap:wrap}
        .piFooter .prButton{padding-inline:8px}
        .piActions .prButton,.piFilters .prButton,.piFilters select,.piFilters input,.piReset{min-height:48px}
        .piFilters select{width:140px}
        .piDateRange span{flex-basis:100%}
        .piDateRange input{width:min(145px,calc((100% - 8px) / 2));min-width:0;box-sizing:border-box}
        .piFilters select,.piFilters input{font-size:16px}
        .piViewport{max-height:clamp(180px,calc(100dvh - 435px),600px)}
        .piFooter{bottom:var(--spatial-nav-height,76px);padding-inline-end:calc(84px + env(safe-area-inset-right))}
      }
    `}</style>
  </section>
}

function PatientTimeline({ patient, roomId, showIdentity, onToggleIdentity, onClose }: { patient: PatientRow; roomId:number|null; showIdentity: boolean; onToggleIdentity: () => void; onClose: () => void }) {
  const [detail, setDetail] = useState<PatientDetail | null>(null)
  const [error, setError] = useState('')
  const [showLinkedHistory, setShowLinkedHistory] = useState(false)
  const [linkedHistory, setLinkedHistory] = useState<PatientCrossModuleHistory | null>(null)
  const [linkedHistoryError, setLinkedHistoryError] = useState('')
  const episodes = detail?.episodes ?? null
  const drawerRef = useAccessibleDialog<HTMLElement>({ open: true, onClose })

  useEffect(() => {
    if (!showLinkedHistory || patient.invalid_rm || !patient.no_rm) return
    const controller = new AbortController()
    setLinkedHistory(null)
    setLinkedHistoryError('')
    void aurekaSupabase.rpc('aureka_patient_cross_module_history', { p_no_rm: patient.no_rm, p_room:roomId }).abortSignal(controller.signal).then(({ data, error: linkedError }) => {
      if (controller.signal.aborted) return
      if (linkedError) {
        setLinkedHistoryError(toUserFacingError(linkedError, { fallback: 'Keterkaitan indikator mutu dan keselamatan pasien belum dapat dimuat.' }))
        setLinkedHistory(null)
        return
      }
      try{setLinkedHistory(parsePatientCrossModuleHistory(data,roomId))}catch(cause){setLinkedHistoryError(toUserFacingError(cause,{fallback:'Kontrak riwayat pasien tidak lengkap.'}));setLinkedHistory(null)}
    })
    return () => controller.abort()
  }, [patient.invalid_rm, patient.no_rm, roomId, showLinkedHistory])

  useEffect(() => {
    const controller = new AbortController()
    void (async () => {
      try {
        const { data, error } = await aurekaSupabase.rpc('aureka_patient_directory_detail', {
          p_id: patient.id, p_room: roomId, p_invalid: patient.invalid_rm,
        }).abortSignal(controller.signal)
        if (controller.signal.aborted) return
        if (error) throw error
        if (!data || !Array.isArray(data.episodes)) throw new Error('Riwayat kunjungan tidak tersedia.')
        setDetail(data as PatientDetail)
      } catch (cause) {
        if (!controller.signal.aborted) setError(toUserFacingError(cause, { fallback: 'Riwayat kunjungan belum dapat dimuat.' }))
      }
    })()
    return () => controller.abort()
  }, [patient.id, patient.invalid_rm, roomId])

  const units = useMemo(() => new Set((episodes ?? []).map((e) => e.unit).filter(Boolean)).size, [episodes])

  if (typeof document === 'undefined') return null
  return createPortal(<div className="ptBackdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
    <aside ref={drawerRef} tabIndex={-1} className="ptDrawer" role="dialog" aria-modal="true" aria-labelledby="pt-title">
      <header className="ptHead">
        <div>
          <span className="ptEyebrow">Riwayat pasien</span>
          <h3 id="pt-title">{patient.no_rm || "No. RM kosong"}</h3>
          <p>{showIdentity ? patient.nama_pasien || '-' : maskName(patient.nama_pasien)} · {patient.total_episode}× kunjungan{units ? ` · ${units} unit` : ''}</p>
        </div>
        <div className="ptHeadActions">
          <button type="button" className="ptGhost" onClick={onToggleIdentity}>{showIdentity ? 'Samarkan' : 'Tampilkan nama'}</button>
          <button data-dialog-autofocus type="button" className="ptClose" onClick={onClose} aria-label="Tutup riwayat pasien">×</button>
        </div>
      </header>
      <div className="ptBody">
        <section aria-label="Diagnosis terakhir">
          <h4>Diagnosis terakhir</h4>
          <p className="ptDiag">{detail?.diagnosis_terakhir || (detail ? '-' : error || 'Memuat diagnosis…')}</p>
        </section>
        <h4>Riwayat kunjungan</h4>
        {error ? <p className="ptEmpty" role="alert">{error}</p>
          : episodes === null ? <p className="ptEmpty" role="status">Memuat riwayat kunjungan…</p>
          : episodes.length === 0 ? <p className="ptEmpty">Belum ada episode yang dapat ditampilkan untuk No. RM ini di unit yang boleh Anda akses.</p>
          : <ol className="ptList">{episodes.map((e) => {
              return <li key={e.id}>
                <span className="ptDot" aria-hidden="true" />
                <div className="ptCard">
                  <div className="ptRow"><b>{fmt(e.record_date)}</b><span>{e.unit || '-'}</span>{e.rawat_inap && <em className="ptTag">Rawat inap</em>}</div>
                  {e.diagnosis && <p className="ptDiag">{e.diagnosis}</p>}
                  <div className="ptMeta">
                    {e.masuk && <span>Masuk {fmt(e.masuk)}</span>}
                    {e.keluar && <span>Keluar {fmt(e.keluar)}</span>}
                    {e.los && <span>LOS {e.los}{/hari/i.test(e.los) ? '' : ' hari'}</span>}
                    {e.dpjp && <span>DPJP / petugas pada sumber: {e.dpjp}</span>}
                  </div>
                </div>
              </li>
            })}</ol>}
        {!patient.invalid_rm && (
        <details className="ptLinkedPanel" onToggle={event => { if (event.currentTarget.open) setShowLinkedHistory(true) }}>
          <summary>Jejak layanan lintas modul</summary>
          {linkedHistoryError ? <p className="ptEmpty">{linkedHistoryError}</p> : linkedHistory === null ? <p className="ptEmpty">Memuat keterkaitan indikator mutu dan keselamatan pasien…</p> : <>
            <div className="ptLinkedSection">
              <b>Pengukuran indikator mutu terkait episode pasien</b>
              {linkedHistory.episodes.length === 0 ? <p className="ptEmpty">Belum ada episode logbook pasien yang dapat ditampilkan pada unit dalam kewenangan Anda.</p> : linkedHistory.episodes.map((item) => <div className="ptLinkedRow" key={item.id}><strong>{fmt(item.record_date)} · {item.unit || 'Unit tidak tercatat'}</strong><em>{item.status === 'validated' ? 'Tervalidasi' : item.review_required ? 'Perlu review' : 'Tercatat'}</em>{item.local_episode_id&&<small>Episode ID lokal: {item.local_episode_id}</small>}{item.diagnosis_items&&item.diagnosis_items.length>0&&<div className="ptLinkedIndicators"><b>Diagnosis individual · ICD-10</b>{item.diagnosis_items.map((d,i)=><div key={i} className="ptLinkedIndicator"><span>{d.term}</span><b>{d.code||'Belum dipetakan'}</b><small>{d.status==='validated'?'Pemetaan tervalidasi':d.status==='proposed'?'Usulan kode':d.status==='context_review'?'Perlu review konteks':'Perlu pemetaan'}</small></div>)}</div>}{item.validation_note && <small>{item.validation_note}</small>}{item.indicators?.length > 0 && <div className="ptLinkedIndicators">{item.indicators.map((indicator) => <div className="ptLinkedIndicator" key={indicator.code}><span>{indicator.code} · {indicator.title}</span><b>{indicator.answer || 'Belum ada jawaban'}</b>{indicator.review_required && <small>Perlu verifikasi</small>}</div>)}</div>}</div>)}
            </div>
            {linkedHistory.clinical_visible&&showIdentity&&<CanonicalEncounterPanel roomId={roomId} records={linkedHistory.episodes.map(e=>({id:e.id,date:e.record_date,unit:e.unit}))}/>}
            <div className="ptLinkedSection">
              <b>Clinical Pathway</b>
              {!linkedHistory.clinical_visible?<p className="ptEmpty">Akses rincian klinis tidak tersedia.</p>:!linkedHistory.pathways.length?<p className="ptEmpty">Belum ada audit dengan Patient ID yang sama pada cakupan ini.</p>:linkedHistory.pathways.map(a=><div className="ptLinkedRow" key={a.id}><strong>{a.template_name} · versi {a.template_version}</strong><span>{a.unit||'Unit belum tercatat'} · {fmt(a.admission_date)} – {fmt(a.discharge_date)}</span><em>{a.status}</em><small>{a.source_quality_record_id?'Referensi logbook tersimpan':'Referensi logbook belum terhubung'}</small></div>)}
            </div>
            <div className="ptLinkedSection">
              <b>Telaah klinis dan kematian</b>
              {!linkedHistory.clinical_visible?<p className="ptEmpty">Akses rincian klinis tidak tersedia.</p>:!linkedHistory.clinical_reviews.length?<p className="ptEmpty">Belum ada telaah dengan Patient ID yang sama pada cakupan ini.</p>:linkedHistory.clinical_reviews.map(a=><div className="ptLinkedRow" key={a.id}><strong>{a.audit_type==='death'?'Telaah kematian':'Telaah klinis'} · {a.review_period}</strong><span>{a.unit||'Unit belum tercatat'} · {fmt(a.created_at)}</span><em>{a.status}</em><small>{a.source_record_id?'Referensi episode sumber tersimpan':'Referensi episode sumber belum terhubung'}</small></div>)}
            </div>
            <div className="ptLinkedSection">
              <b>Audit Realcost · kandidat berdasarkan No. RM</b>
              {!linkedHistory.realcost_visible?<p className="ptEmpty">Hanya tersedia untuk pengguna berwenang dengan cakupan seluruh unit karena Realcost belum memiliki ID unit terverifikasi.</p>:!linkedHistory.realcost_candidates.length?<p className="ptEmpty">Belum ada kandidat dari impor selesai.</p>:linkedHistory.realcost_candidates.map(a=><div className="ptLinkedRow" key={a.id}><strong>{fmt(a.admission_date)} – {fmt(a.discharge_date)}</strong><span>INA-CBG {a.inacbg_code||'—'} · Kelas {a.class_code||'—'}</span><small>Tarif RS {a.tarif_rs.toLocaleString('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0})} · INA-CBG {a.tariff_inacbg.toLocaleString('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0})} · LOS {a.los} hari</small><em>Kandidat, belum terverifikasi sebagai episode yang sama</em></div>)}
              <small>Maksimal 100 record terbaru per domain. Impor berbeda dapat memuat kandidat kunjungan yang sama. Nilai tarif tidak otomatis merupakan laba/rugi.</small>
            </div>
            <div className="ptLinkedSection">
              <b>Insiden keselamatan pasien</b>
              {!linkedHistory.incidents_visible ? <p className="ptEmpty">Detail insiden hanya tersedia bagi role pengelola alur keselamatan pasien.</p> : linkedHistory.incidents.length === 0 ? <p className="ptEmpty">Belum ada insiden yang tertaut pada indeks pasien ini.</p> : linkedHistory.incidents.map((item) => <div className="ptLinkedRow" key={item.id}><strong>{item.incident_code} · {fmt(item.incident_date)}</strong><span>{item.unit_name} · {item.incident_type}</span><em>{item.status}</em>{item.summary && <small>{item.summary}</small>}</div>)}
            </div>
          </>}
        </details>
        )}
      </div>
      <footer className="ptFoot">Sumber: Logbook episode pasien semua unit yang dapat Anda akses. Identitas mengikuti pengaturan samaran.</footer>
    </aside>
    <style>{`
      .ptBackdrop{position:fixed;inset:0;z-index:var(--aureka-z-dialog,2147483500);display:flex;justify-content:flex-end;background:rgba(15,18,24,.32)}
      .ptDrawer{width:min(520px,100%);height:100%;display:flex;flex-direction:column;background:#fff;color:#1f2430;box-shadow:-24px 0 60px rgba(15,18,24,.18);font-family:var(--font-aureka),system-ui,sans-serif}
      .ptHead{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;padding:22px 22px 16px;border-bottom:1px solid #e6edf4;background:linear-gradient(180deg,rgba(236,243,250,.9),#fff)}
      .ptEyebrow{font-size:12px;font-weight:700;color:#2c6aa0}.ptHead h3{margin:2px 0 4px;font-size:24px;font-weight:800;letter-spacing:-.01em;font-variant-numeric:tabular-nums}.ptHead p{margin:0;font-size:13px;color:#4b5565}
      .ptHeadActions{display:flex;gap:6px;align-items:center}
      .ptGhost{min-height:44px;padding:0 12px;border-radius:10px;border:1px solid #d9e4ef;background:#fff;font:inherit;font-size:12px;font-weight:700;color:#1f2430;cursor:pointer}
      .ptClose{width:44px;height:44px;border-radius:12px;border:1px solid #d9e4ef;background:#fff;font-size:20px;line-height:1;color:#1f2430;cursor:pointer}
      .ptBody{flex:1;overflow:auto;padding:16px 22px}
      .ptLinkedPanel{margin-top:20px;padding-block:12px;border-top:1px solid var(--aureka-color-border-strong)}.ptLinkedPanel summary{cursor:pointer;font-size:14px;font-weight:700}.ptLinkedSection{display:grid;gap:7px}.ptLinkedSection>b{font-size:12px;color:#315e77}.ptLinkedRow{display:grid;gap:3px;padding:9px 10px;border-radius:10px;background:#fff;border:1px solid #e5edf3;font-size:12px}.ptLinkedRow strong{font-variant-numeric:tabular-nums}.ptLinkedRow span,.ptLinkedRow small{color:#64748b}.ptLinkedRow em{font-style:normal;font-size:11px;color:#0b6b50;font-weight:700}.ptLinkedIndicators{display:grid;gap:5px;margin-top:5px}.ptLinkedIndicator{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:4px;padding:6px 8px;border-radius:8px;background:#f2f7fa;font-size:11px}.ptLinkedIndicator span{color:#475569}.ptLinkedIndicator b{color:#123f5b}.ptLinkedIndicator small{color:#a16207;font-weight:700}.ptList{list-style:none;margin:0;padding:0 0 0 18px;border-left:2px solid #e3eaf1;display:grid;gap:12px}
      .ptList li{position:relative}.ptDot{position:absolute;left:-25px;top:16px;width:12px;height:12px;border-radius:99px;background:#5ec4cf;border:2px solid #fff;box-shadow:0 0 0 2px #cdeef1}
      .ptCard{padding:10px 0;border-bottom:1px solid var(--aureka-color-border-strong)}
      .ptRow{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;font-size:13px}.ptRow b{font-variant-numeric:tabular-nums}.ptRow span{color:#334155;font-weight:600}
      .ptDiag{overflow-wrap:anywhere;white-space:pre-wrap;margin:6px 0 0;font-size:13px;line-height:1.5;color:#1f2430}
      .ptMeta{display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:6px;font-size:12px;color:#5b6878}
      .ptEmpty{margin:20px 0;color:#5b6878;font-size:13px;text-align:center}
      .ptFoot{padding:12px 22px;border-top:1px solid #e6edf4;font-size:12px;color:#64748b}
      @media(prefers-reduced-motion:no-preference){@keyframes ptIn{from{transform:translateX(24px);opacity:0}to{transform:none;opacity:1}}.ptDrawer{animation:ptIn .3s cubic-bezier(.22,1,.36,1) both}}
      html[data-mode="gelap"] .ptDrawer{background:#121821;color:#eef2f7}
      html[data-mode="gelap"] .ptHead{background:linear-gradient(180deg,rgba(94,196,207,.1),#121821);border-color:rgba(255,255,255,.08)}
      html[data-mode="gelap"] .ptHead p,html[data-mode="gelap"] .ptMeta,html[data-mode="gelap"] .ptFoot,html[data-mode="gelap"] .ptEmpty{color:#aab6c6}
      html[data-mode="gelap"] .ptEyebrow{color:#8ee3ea}
      html[data-mode="gelap"] :is(.ptGhost,.ptClose){background:rgba(255,255,255,.06);border-color:rgba(255,255,255,.14);color:#eef2f7}
      html[data-mode="gelap"] .ptLinkedRow{background:rgba(255,255,255,.04);border-color:rgba(255,255,255,.1)}html[data-mode="gelap"] .ptLinkedSection>b{color:#8ee3ea}html[data-mode="gelap"] .ptLinkedRow span,html[data-mode="gelap"] .ptLinkedRow small{color:#aab6c6}html[data-mode="gelap"] .ptLinkedIndicator{background:rgba(255,255,255,.06)}html[data-mode="gelap"] .ptLinkedIndicator span{color:#aab6c6}html[data-mode="gelap"] .ptLinkedIndicator b{color:#bde5f1}
      html[data-mode="gelap"] .ptRow span,html[data-mode="gelap"] .ptDiag{color:#dbe3ee}
      html[data-mode="gelap"] .ptList{border-color:rgba(255,255,255,.12)}html[data-mode="gelap"] .ptDot{border-color:#121821}
      html[data-mode="gelap"] .ptFoot{border-color:rgba(255,255,255,.08)}
    `}</style>
  </div>, document.body)
}
