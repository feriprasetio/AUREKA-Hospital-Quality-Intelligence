'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { useAccessibleDialog } from '@/components/layout/useAccessibleDialog'
import WorkspaceTableViewport from '@/components/workspace/WorkspaceTableViewport'
import { aurekaSupabase } from '@/lib/aureka/supabase'
import {
  aggregateEpisodesToIcd10, codeName, diagnosisKey, ICD10_CODE, parseEpisode,
  type Episode, type Group, type Mapping, type ParsedEpisode, type Role, type Status,
} from '@/lib/aureka/icd10-normalizer'
import { readWithDeadline, ReadDeadlineError } from '@/lib/ui/read-deadline'
import { toUserFacingError } from '@/lib/ui/error-feedback'
import HistoricalClinicalIntelligence from './HistoricalClinicalIntelligence'

const pageSize = 25
const statusLabels: Record<Status | 'all', string> = {
  all: 'Semua status', recorded: 'Kode tercatat', mapped: 'Pemetaan otomatis',
  suggested: 'Usulan / DD', unmapped: 'Belum terpetakan', override: 'Koreksi manual',
}
const roles: Record<Role, string> = {
  primary: 'Primer', secondary: 'Sekunder', suggested: 'Usulan / DD', unspecified: 'Tidak ditandai',
}
const format = (value: number) => value.toLocaleString('id-ID', { maximumFractionDigits: 1 })
const variantKey = (roomId: number, raw: string) => JSON.stringify([roomId, diagnosisKey(raw)])

type Payload = { actor: string; can_override: boolean; truncated: boolean; episodes: Episode[] }
type Ready = { payload: Payload; key: string; parsed: ParsedEpisode[]; digests: Map<string, string> }
type Result = { ready: Ready } | { denied: true } | { error: string }

function readOverrides(key: string) {
  const mappings = new Map<string, Mapping>()
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? '{}')
    for (const [digest, mapping] of Object.entries(stored)) {
      const value = mapping as Partial<Mapping> | null
      if (/^[0-9a-f]{64}$/.test(digest) && typeof value?.code === 'string' && ICD10_CODE.test(value.code) && typeof value.name === 'string') {
        mappings.set(digest, { code: value.code, name: value.name })
      }
    }
  } catch { /* Storage may be unavailable. */ }
  return mappings
}

async function indexVariants(parsed: ParsedEpisode[], actor: string, signal: AbortSignal) {
  const keys = new Set<string>()
  for (const { episode, items } of parsed) {
    for (const item of items) {
      // Recorded source codes are retained independently of browser mappings.
      if (item.status === 'recorded') continue
      item.segments.forEach(raw => keys.add(variantKey(episode.room_id, raw)))
    }
  }
  const digests = new Map<string, string>()
  if (!globalThis.crypto?.subtle) return digests
  const encoder = new TextEncoder()
  const list = [...keys]
  for (let start = 0; start < list.length && !signal.aborted; start += 100) {
    await Promise.all(list.slice(start, start + 100).map(async key => {
      const hash = await crypto.subtle.digest('SHA-256', encoder.encode(JSON.stringify([actor, key])))
      digests.set(key, Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join(''))
    }))
  }
  return digests
}

export default function DpjpIcd10Workspace({ roomId, year, searchQuery }: {
  roomId: number | null; year: number | null; searchQuery: string
}) {
  const [result, setResult] = useState<Result | null>(null)
  const [revision, setRevision] = useState(0)
  const [scope, setScope] = useState<'all' | 'primary'>('all')
  const [status, setStatus] = useState<Status | 'all'>('all')
  const [query, setQuery] = useState(searchQuery)
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState<string | null>(null)
  const [overrides, setOverrides] = useState(new Map<string, Mapping>())
  const ready = result && 'ready' in result ? result.ready : null

  useEffect(() => {
    const timer = window.setTimeout(() => { setQuery(searchQuery); setPage(0) }, 350)
    return () => window.clearTimeout(timer)
  }, [searchQuery])

  useEffect(() => {
    const controller = new AbortController()
    void (async () => {
      try {
        const { data, error } = await readWithDeadline(signal => aurekaSupabase.rpc('aureka_dpjp_icd10_workspace', {
          p_room: roomId, p_year: year,
        }).abortSignal(signal), controller.signal)
        if (controller.signal.aborted) return
        if (error?.code === '42501' || error?.code === 'PGRST202') {
          setResult({ denied: true })
          return
        }
        if (error) throw error
        if (!data || !Array.isArray(data.episodes) || typeof data.actor !== 'string') throw new Error('Respons ICD-10 tidak valid.')
        const payload = data as Payload
        const key = `aureka_icd10_manual_overrides_v2:${payload.actor}`
        const parsed = payload.episodes.map(episode => parseEpisode(episode))
        const digests = payload.can_override ? await indexVariants(parsed, payload.actor, controller.signal) : new Map<string, string>()
        if (!controller.signal.aborted) {
          setOverrides(payload.can_override ? readOverrides(key) : new Map())
          setResult({ ready: { payload, key, parsed, digests } })
        }
      } catch (cause) {
        if (!controller.signal.aborted) setResult({ error: cause instanceof ReadDeadlineError ? cause.message
          : toUserFacingError(cause, { fallback: 'Diagnosis belum dapat dimuat. Periksa koneksi dan hak akses.' }) })
      }
    })()
    return () => controller.abort()
  }, [roomId, year, revision])

  const parsed = useMemo(() => {
    if (!ready) return []
    if (!overrides.size) return ready.parsed
    return ready.parsed.map(sample => {
      const { episode, items } = sample
      const active = new Map<string, Mapping>()
      for (const item of items) for (const raw of item.segments) {
        const digest = ready.digests.get(variantKey(episode.room_id, raw))
        const mapping = digest && overrides.get(digest)
        if (mapping) active.set(diagnosisKey(raw), mapping)
      }
      return active.size ? parseEpisode(episode, active) : sample
    })
  }, [ready, overrides])

  const groups = useMemo(() => aggregateEpisodesToIcd10(parsed, scope, status), [parsed, scope, status])
  const rows = useMemo(() => {
    const terms = diagnosisKey(query).split(' ').filter(Boolean)
    if (!terms.length) return groups
    return groups.filter(row => terms.every(term => diagnosisKey(row.code + ' ' + row.name).includes(term)
      || row.variants.some(variant => diagnosisKey(variant.raw).includes(term))))
  }, [groups, query])
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize))
  const currentPage = Math.min(page, pageCount - 1)
  const start = currentPage * pageSize
  const detail = groups.find(group => group.key === selected)

  function reload() {
    setResult(null)
    setSelected(null)
    setPage(0)
    setRevision(value => value + 1)
  }

  function updateOverride(digest: string, mapping: Mapping | null) {
    if (!ready?.payload.can_override) return
    const next = readOverrides(ready.key)
    if (mapping) next.set(digest, mapping)
    else next.delete(digest)
    localStorage.setItem(ready.key, JSON.stringify(Object.fromEntries(next)))
    setOverrides(next)
    if (mapping && (status === 'all' || status === 'override')) setSelected(mapping.code)
  }

  if (result && 'denied' in result) return year === null
    ? <p className="prEmpty" role="status">Pilih satu tahun untuk melihat ringkasan ICD-10 sesuai hak akses.</p>
    : <HistoricalClinicalIntelligence roomId={roomId} year={year} mode="icd" compact searchQuery={query} />
  return <section className="dpjpIcdWorkspace" aria-label="Pemetaan ICD-10">
    <div className="prFilters dpjpIcdFilters">
      <label>Cakupan diagnosis<select value={scope} onChange={event => { setScope(event.target.value as typeof scope); setPage(0) }}>
        <option value="all">Semua diagnosis</option><option value="primary">Diagnosis utama tercatat</option>
      </select></label>
      <label>Status pemetaan<select value={status} onChange={event => { setStatus(event.target.value as typeof status); setPage(0) }}>
        {Object.entries(statusLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      <button type="button" className="prButton" onClick={reload} disabled={!result}>Muat ulang</button>
      <details className="workspaceUserHelp"><summary>Ketentuan data</summary>
        <p>Pemetaan otomatis membantu tinjauan koder. Diagnosis utama mengikuti penanda yang tercatat di logbook. Jumlah kasus dihitung sekali per kode per catatan. Persentase menggunakan seluruh penetapan kode dalam cakupan dan status terpilih.</p>
        <p>Rata-rata LOS memakai lama rawat yang dapat dihitung dari logbook. Koreksi manual berlaku untuk frasa dan unit yang sama pada peramban serta akun ini.</p>
      </details>
    </div>
    {!result && <p className="prEmpty" role="status">Memuat dan memetakan diagnosis ICD-10…</p>}
    {result && 'error' in result && <p className="prAlert" role="alert">{result.error}</p>}
    {ready && <>
      {ready.payload.truncated && <p className="pmaNote" role="status">Menampilkan pemetaan dari 15.000 catatan terbaru. Pilih satu tahun atau unit untuk mempersempit cakupan.</p>}
      <WorkspaceTableViewport className="prTableWrap" label="Distribusi diagnosis ICD-10">
        <table className="prTable" data-ak-cards="off">
          <thead><tr><th>Kode ICD-10</th><th>Diagnosis standar</th><th>Jumlah kasus</th><th>Rata-rata LOS</th><th>Unit dominan</th></tr></thead>
          <tbody>{rows.slice(start, start + pageSize).map(row => <tr key={row.key} onClick={() => setSelected(row.key)}>
            <td><button type="button" className="prButton" aria-label={`Buka rincian ${row.code} ${row.name}`} onClick={() => setSelected(row.key)}>{row.code === 'UNMAPPED' ? 'Belum terpetakan' : row.code}</button></td>
            <td>{row.name}<br/><small>{format(row.variants.length)} variasi tulisan DPJP</small></td>
            <td>{format(row.count)} <small>({format(row.percent)}%)</small></td>
            <td>{row.avgLos === null ? '-' : `${format(row.avgLos)} hari`}</td><td>{row.dominantUnit}</td>
          </tr>)}</tbody>
        </table>
      </WorkspaceTableViewport>
      {!rows.length && <p className="prEmpty">Tidak ada diagnosis yang sesuai. Ubah filter atau kata kunci.</p>}
      {rows.length > 0 && <nav className="pmaPager" aria-label="Halaman ICD-10">
        <span>{format(start + 1)}–{format(Math.min(start + pageSize, rows.length))} dari {format(rows.length)} kelompok</span>
        <button className="prButton" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Sebelumnya</button>
        <button className="prButton" disabled={currentPage + 1 >= pageCount} onClick={() => setPage(currentPage + 1)}>Berikutnya</button>
      </nav>}
    </>}
    {detail && ready && <AuditDrawer row={detail} onClose={() => setSelected(null)} overrides={overrides}
      digests={ready.digests} onOverride={updateOverride} />}
  </section>
}

function AuditDrawer({ row, onClose, overrides, digests, onOverride }: {
  row: Group; onClose: () => void; overrides: ReadonlyMap<string, Mapping>; digests: ReadonlyMap<string, string>
  onOverride: (digest: string, mapping: Mapping | null) => void
}) {
  const ref = useAccessibleDialog<HTMLElement>({ open: true, onClose })
  const [tab, setTab] = useState<'variants' | 'episodes'>('variants')
  const [visible, setVisible] = useState(pageSize)
  return createPortal(
    <div className="dpjpIcdBackdrop" onClick={event => { if (event.target === event.currentTarget) onClose() }}>
      <aside className="dpjpIcdDrawer" ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="dpjp-icd-drawer-title">
        <header><div><h2 id="dpjp-icd-drawer-title">{row.name}</h2><p>{row.code === 'UNMAPPED' ? 'Belum terpetakan' : row.code} · {format(row.count)} kasus</p></div>
          <button type="button" className="prButton" data-dialog-autofocus onClick={onClose}>Tutup</button>
        </header>
        <div className="dpjpIcdDrawerNav" role="group" aria-label="Isi rincian ICD-10">
          <button className="prButton" aria-pressed={tab === 'variants'} onClick={() => setTab('variants')}>Pemetaan kalimat DPJP</button>
          <button className="prButton" aria-pressed={tab === 'episodes'} onClick={() => setTab('episodes')}>Daftar pasien</button>
        </div>
        <div className="dpjpIcdDrawerBody">
          {tab === 'variants' ? <>
            {row.variants.slice(0, visible).map(variant => {
              const key = variantKey(variant.roomId, variant.raw)
              const digest = digests.get(key)
              const mapping = digest ? overrides.get(digest) : undefined
              return <article key={JSON.stringify([variant.roomId, variant.raw])}>
                <h3>{variant.raw}</h3>
                <p>{variant.unit} · {format(variant.count)} catatan</p>
                <p>{variant.sample.episode.diagnosis ?? '-'}</p>
                <ul>{variant.sample.items.map(item => <li key={JSON.stringify([item.code, item.name])}>
                  <b>{roles[item.role]}</b> · {item.code === 'UNMAPPED' ? 'Belum terpetakan' : item.code} · {item.segments.join(' / ')}
                </li>)}</ul>
                {digest && <OverrideForm key={JSON.stringify([row.code, mapping])} code={row.code} mapping={mapping}
                  onSubmit={value => onOverride(digest, value)} />}
              </article>
            })}
            {visible < row.variants.length && <button className="prButton" onClick={() => setVisible(value => value + pageSize)}>Tampilkan variasi berikutnya</button>}
          </> : <>
            {row.count > row.episodes.length && <p>Menampilkan {row.episodes.length} catatan terbaru dari {format(row.count)} kasus.</p>}
            <WorkspaceTableViewport className="prTableWrap" label="Daftar pasien pada kode terpilih">
              <table className="prTable" data-ak-cards="off">
                <thead><tr><th>No. RM</th><th>Unit</th><th>Peran</th><th>Diagnosis asli</th></tr></thead>
                <tbody>{row.episodes.map(({ episode, role, status }) => <tr key={episode.id}>
                  <td>{episode.no_rm || '-'}</td><td>{episode.unit}</td><td>{roles[role]}<br/><small>{statusLabels[status]}</small></td><td>{episode.diagnosis ?? '-'}</td>
                </tr>)}</tbody>
              </table>
            </WorkspaceTableViewport>
          </>}
        </div>
      </aside>
    </div>, document.body,
  )
}

function OverrideForm({ code, mapping, onSubmit }: { code: string; mapping?: Mapping; onSubmit: (value: Mapping | null) => void }) {
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  function save(value: Mapping | null) {
    try { onSubmit(value); setError(''); setNotice(value ? 'Koreksi tersimpan.' : 'Koreksi dihapus.') }
    catch { setError('Koreksi gagal disimpan di peramban.'); setNotice('') }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const newCode = String(values.get('code')).trim().toUpperCase()
    if (!ICD10_CODE.test(newCode)) { setError('Gunakan format kode ICD-10, misalnya A01.0.'); setNotice(''); return }
    save({ code: newCode, name: String(values.get('name')).trim() || codeName(newCode) })
  }
  return <form onSubmit={submit} className="dpjpIcdOverride">
    <label>Kode ICD-10<input name="code" required maxLength={8} defaultValue={mapping?.code ?? (code === 'UNMAPPED' ? '' : code)} /></label>
    <label>Nama standar (opsional)<input name="name" maxLength={160} defaultValue={mapping?.name ?? ''} /></label>
    <button className="prButton" type="submit">Simpan koreksi</button>
    {mapping && <button className="prButton" type="button" onClick={() => save(null)}>Reset</button>}
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
  </form>
}
