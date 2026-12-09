'use client'

import { useEffect, useMemo, useState, useSyncExternalStore, type FormEvent } from 'react'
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
import { parseClinicalCaseMix, type CaseMix } from '@/lib/aureka/historical-clinical-intelligence'

const pageSize = 25
const compactQuery = '(max-width: 768px)'
function subscribeToCompactLayout(update: () => void) {
  const query = window.matchMedia(compactQuery)
  query.addEventListener('change', update)
  return () => query.removeEventListener('change', update)
}
const isCompactLayout = () => window.matchMedia(compactQuery).matches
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
type Result = { ready: Ready } | { summary: CaseMix | null } | { error: string }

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

async function parseEpisodes(episodes: Episode[], signal: AbortSignal) {
  const parsed: ParsedEpisode[] = []
  for (let start = 0; start < episodes.length && !signal.aborted; start += 250) {
    parsed.push(...episodes.slice(start, start + 250).map(episode => parseEpisode(episode)))
    if (start + 250 < episodes.length) await new Promise<void>(resolve => window.setTimeout(resolve, 0))
  }
  return parsed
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
  const compactLayout = useSyncExternalStore(subscribeToCompactLayout, isCompactLayout, () => false)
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
        if (error?.code === '42501') {
          if (year === null) {
            setResult({ summary: null })
            return
          }
          const summary = await readWithDeadline(signal => aurekaSupabase.rpc('aureka_multidiagnosis_case_mix', {
            p_room: roomId, p_year: year,
          }).abortSignal(signal), controller.signal)
          if (summary.error) throw summary.error
          if (!controller.signal.aborted) setResult({ summary: parseClinicalCaseMix(summary.data, year, roomId) })
          return
        }
        if (error?.code === 'PGRST202') {
          setResult({ error: 'Layanan pemetaan ICD-10 belum tersedia. Muat ulang untuk mencoba kembali.' })
          return
        }
        if (error) throw error
        if (!data || !Array.isArray(data.episodes) || typeof data.actor !== 'string') throw new Error('Respons ICD-10 tidak valid.')
        const payload = data as Payload
        const key = `aureka_icd10_manual_overrides_v2:${payload.actor}`
        const parsed = await parseEpisodes(payload.episodes, controller.signal)
        if (controller.signal.aborted) return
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
  const summaryMode = result !== null && 'summary' in result
  const summary = summaryMode ? result.summary : null
  const rows = useMemo(() => {
    const terms = diagnosisKey(query).split(' ').filter(Boolean)
    const source = summaryMode ? (summary?.top_codes ?? []).map(row => ({
      key: row.code, code: row.code, name: row.title || codeName(row.code), count: row.n,
      percent: null, avgLos: row.mean_los, variants: [], statuses: [],
      dominantUnit: summary?.unit_groups.filter(unit => unit.code === row.code)
        .sort((a, b) => b.n - a.n)[0]?.unit ?? '-',
      note: `${format(row.validated_n)} tervalidasi · ${format(row.proposed_n)} usulan`,
    })) : groups.map(row => ({
      ...row, note: `${format(row.variants.length)} variasi tulisan DPJP`,
      statuses: row.statuses.map(status => statusLabels[status]),
    }))
    return source.filter(row => terms.every(term => diagnosisKey(row.code + ' ' + row.name).includes(term)
      || row.variants.some(variant => diagnosisKey(variant.raw).includes(term))))
  }, [groups, query, summary, summaryMode])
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

  const maxCount = Math.max(1, rows[0]?.count ?? 0)
  return <section className="dpjpIcdWorkspace" aria-label="Pemetaan ICD-10">
    <div className="dpjpIcdToolbar">
      {ready && <div className="dpjpIcdScope" role="group" aria-label="Cakupan diagnosis">
        <button type="button" className="prButton" aria-pressed={scope === 'all'} onClick={() => { setScope('all'); setPage(0) }}>Semua diagnosis</button>
        <button type="button" className="prButton" aria-pressed={scope === 'primary'} onClick={() => { setScope('primary'); setPage(0) }}>Diagnosis utama</button>
      </div>}
      <div className="dpjpIcdActions">
        <button type="button" className="prButton" onClick={reload} disabled={!result}>Muat ulang</button>
        <details className="workspaceUserHelp"><summary>Ketentuan data</summary>
          {summaryMode ? <p>Ringkasan menampilkan kelompok dengan sedikitnya lima catatan. Rincian tulisan DPJP dan daftar pasien memerlukan izin klinis.</p>
            : <p>Setiap kode dihitung sekali per episode. Diagnosis utama mengikuti penanda di logbook. Hasil pemetaan otomatis tersedia untuk tinjauan koder, dan koreksi manual berlaku pada akun dan peramban ini.</p>}
        </details>
      </div>
    </div>
    {ready && (compactLayout ? <label className="dpjpIcdStatusSelect">Status pemetaan
      <select value={status} onChange={event => { setStatus(event.target.value as Status | 'all'); setPage(0) }}>
        {Object.entries(statusLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
    </label> :
      <div className="dpjpIcdStatuses" role="group" aria-label="Status pemetaan">
        {(Object.keys(statusLabels) as (Status | 'all')[]).map(key => <button key={key} type="button" className="prButton"
          aria-pressed={key === status} onClick={() => { setStatus(key); setPage(0) }}>{statusLabels[key]}</button>)}
      </div>
    )}
    {!result && <p className="prEmpty" role="status">Memuat dan memetakan diagnosis ICD-10…</p>}
    {result && 'error' in result && <p className="prAlert" role="alert">{result.error}</p>}
    {summaryMode && <p className="pmaNote" role="status">{summary
      ? 'Ringkasan ICD-10 · Rincian DPJP dan daftar pasien memerlukan izin klinis.'
      : 'Pilih satu tahun untuk melihat ringkasan ICD-10 sesuai hak akses.'}</p>}
    {ready?.payload.truncated && <p className="pmaNote" role="status">Menampilkan pemetaan dari 15.000 catatan terbaru. Pilih satu tahun atau unit untuk mempersempit cakupan.</p>}
    {(ready || summary) && <>
      <WorkspaceTableViewport className="prTableWrap dpjpIcdTable" label="Distribusi diagnosis ICD-10">
        <table className="prTable" data-ak-cards="off">
          <thead><tr><th>Kode ICD-10</th><th>Diagnosis standar</th><th>Jumlah kasus</th><th>Rata-rata LOS</th><th>Unit dominan</th></tr></thead>
          <tbody>{rows.slice(start, start + pageSize).map(row => <tr key={row.key}>
            <td>{ready ? <button type="button" className="prButton dpjpIcdCode" aria-label={`Buka rincian ${row.code} ${row.name}`} onClick={() => setSelected(row.key)}>{row.code === 'UNMAPPED' ? 'Belum terpetakan' : row.code}</button>
              : <strong className="dpjpIcdCode">{row.code}</strong>}</td>
            <td><strong>{row.name}</strong><small className="dpjpIcdRowNote">{row.note}{row.statuses.length ? ' · ' + row.statuses.join(' / ') : ''}</small></td>
            <td><strong>{format(row.count)}</strong>{row.percent !== null && <small> ({format(row.percent)}%)</small>}
              <progress max={maxCount} value={row.count} aria-label={`Kasus ${row.code} dibandingkan kelompok terbesar`} /></td>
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
