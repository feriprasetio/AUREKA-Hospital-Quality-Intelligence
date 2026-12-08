'use client'

import { deleteNaraSession, listNaraSessions } from '@/lib/nara/supabase-store'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import TanyaAureka, { type TanyaMessage } from '@/components/TanyaAureka'
import NaraIcd10ReviewWorkspace from '@/components/NaraIcd10ReviewWorkspace'
import { aurekaConfirm } from '@/components/ui/aurekaConfirm'
import NaraArtifactPanel from '@/components/NaraArtifactPanel'
import NaraAgentStage, { specialists } from '@/components/NaraAgentStage'

type Room = { id: number; name: string }
type Convo = { id: string; title: string; updatedAt: number }
const LIST_KEY = 'aureka-nara-convos'
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
const greetingFor = (h: number) => h < 11 ? 'Selamat pagi' : h < 15 ? 'Selamat siang' : h < 18 ? 'Selamat sore' : 'Selamat malam'
const dayGroup = (t: number) => {
  const d = new Date(t), today = new Date()
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
  if (t >= start) return 'Hari ini'
  if (t >= start - 6 * 86_400_000) return '7 hari terakhir'
  return new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(d)
}

export default function NaraAIWorkspace({ sb, page, userName = '', initialPrompt, onInitialPromptConsumed, rooms = [], roomId }: { sb: SupabaseClient; page?: string; userName?: string; initialPrompt?: string; onInitialPromptConsumed?: () => void; rooms?: Room[]; roomId?: number | null; showSafety?: boolean }) {
  const [sessionsReady, setSessionsReady] = useState(false)
  const [engines, setEngines] = useState<string[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [uid, setUid] = useState<string | null>(null)
  const [convos, setConvos] = useState<Convo[]>([])
  const [activeId, setActiveId] = useState<string>(() => newId())
  const [collapsed, setCollapsed] = useState(false)
  const [listOpen, setListOpen] = useState(false)
  const closeMobileHistory = () => setListOpen(false)
  const [historyError, setHistoryError] = useState('')
  const [search, setSearch] = useState('')
  const [attachmentTarget, setAttachmentTarget] = useState<HTMLDivElement | null>(null)
  const [artifactRequest, setArtifactRequest] = useState<{ session: string; index: number; turnCount: number }>()
  const [messages, setMessages] = useState<TanyaMessage[]>([])
  const [workspaceView, setWorkspaceView] = useState<'chat' | 'icd10'>('chat')


  const listKey = uid ? LIST_KEY + ':' + uid : null
  useEffect(() => {
    let cancelled = false
    void sb.auth.getSession().then(async ({ data }) => {
      if (cancelled) return
      const id = data.session?.user?.id ?? null
      setUid(id)
      try {
        const raw = id ? localStorage.getItem(LIST_KEY + ':' + id) : null
        // Buang percakapan yang isinya sudah tidak ada (mis. terhapus saat logout), supaya tidak ada riwayat kosong yang tak bisa dibuka.
        const local = (raw ? (JSON.parse(raw) as Convo[]) : []).filter((c) => id && localStorage.getItem('nara-ai-history:' + id + ':nara:' + c.id))
        const remote = id ? await listNaraSessions(sb, id).catch(() => []) : []
        if (cancelled) return
        const merged = new Map(local.map(item => [item.id, item]))
        for (const row of remote ?? []) {
          const updatedAt = Date.parse(row.updated_at)
          if (!merged.has(row.id) || updatedAt > merged.get(row.id)!.updatedAt) {
            merged.set(row.id, { id: row.id, title: row.title, updatedAt })
          }
        }
        const list = [...merged.values()].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 50)
        setConvos(list)
        if (id) localStorage.setItem(LIST_KEY + ':' + id, JSON.stringify(list))
        if (list[0] && Date.now() - list[0].updatedAt < 6 * 3_600_000) setActiveId(list[0].id) // lanjutkan percakapan terakhir (<6 jam)
      } catch { /* penyimpanan tidak tersedia */ } finally { if (!cancelled) setSessionsReady(true) }
    })
    return () => { cancelled = true }
  }, [sb])
  useEffect(() => {
    if (!uid) return
    let current = true
    void sb.functions.invoke('nara-ai', { body: { warmup: true, routing_status: true } }).then(({ data }) => {
      if (current && Array.isArray(data?.providers)) setEngines(data.providers)
    }).catch(() => undefined)
    return () => { current = false }
  }, [sb, uid])
  const persist = useCallback((list: Convo[]) => {
    setConvos(list)
    try { if (listKey) localStorage.setItem(listKey, JSON.stringify(list.slice(0, 50))) } catch { /* abaikan */ }
  }, [listKey])

  // Judul percakapan = pertanyaan pertama; urutan = terakhir dipakai.
  const onMessages = useCallback((msgs: TanyaMessage[]) => {
    setMessages(msgs)
    if (!msgs.length) {
      if (convos.some(item => item.id === activeId)) persist(convos.filter(item => item.id !== activeId))
      return
    }
    const first = msgs.find((m) => m.role === 'user')?.text?.trim() || 'Percakapan'
    setConvos((prev) => {
      const existing = prev.find((c) => c.id === activeId)
      const next: Convo = { id: activeId, title: existing?.title || (first.length > 60 ? first.slice(0, 57) + '…' : first), updatedAt: Date.now() }
      const list = [next, ...prev.filter((c) => c.id !== activeId)]
      try { if (listKey) localStorage.setItem(listKey, JSON.stringify(list.slice(0, 50))) } catch { /* abaikan */ }
      return list
    })
  }, [activeId, convos, listKey, persist])

  const startNew = () => { setMessages([]); setActiveId(newId()); closeMobileHistory(); setWorkspaceView('chat') }
  const openConvo = (id: string) => { if (id !== activeId) setMessages([]); setActiveId(id); closeMobileHistory(); setWorkspaceView('chat') }
  const removeConvo = async (c: Convo) => {
    if (listOpen) {
      closeMobileHistory()
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    }
    if (!(await aurekaConfirm('Percakapan "' + c.title + '" akan dihapus dari akun dan perangkat ini.', { title: 'Hapus percakapan?', confirmLabel: 'Hapus', danger: true }))) return
    if (!(await deleteNaraSession(sb, c.id))) { setHistoryError('Sesi belum dapat dihapus dari akun.'); return }
    setHistoryError('')
    try { if (uid) localStorage.removeItem('nara-ai-history:' + uid + ':nara:' + c.id) } catch { /* abaikan */ }
    persist(convos.filter((x) => x.id !== c.id))
    if (c.id === activeId) { setActiveId(newId()); setMessages([]) }
  }

  const room = rooms.find(item => item.id === roomId)
  const roomLabel = room?.name ?? (roomId == null ? 'Semua unit yang dapat diakses' : 'Unit aktif')
  const [counts, setCounts] = useState<{ indicators: number | null; logbook: number | null } | null>(null)
  useEffect(() => {
    let current = true
    setCounts(null)
    if (roomId != null && !room) return
    const year = Number(new Intl.DateTimeFormat('id', { year: 'numeric', timeZone: 'Asia/Pontianak' }).format(new Date()))
    const quality = sb.schema('aureka_quality')
    let indicators = quality.from('indicator_profiles').select('code', { count: 'exact', head: true }).eq('profile_year', year).eq('is_active', true)
    let logbook = quality.from('quality_records').select('id', { count: 'exact', head: true }).eq('profile_year', year).is('archived_at', null).neq('status', 'archived')
    if (room) {
      indicators = indicators.eq('unit_name', room.name)
      logbook = logbook.eq('room_id', room.id)
    }
    void Promise.all([indicators, logbook]).then(([a, b]) => {
      if (current) setCounts({ indicators: a.error ? null : a.count, logbook: b.error ? null : b.count })
    })
    return () => { current = false }
  }, [sb, room, roomId])

  const firstName = userName.trim().split(/[\s@]/)[0]
  const hour = Number(new Intl.DateTimeFormat('id', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Pontianak' }).format(new Date()))
  const stage = {
    title: greetingFor(hour) + (firstName ? ', ' + firstName : ''),
    starters: specialists,
    engines,
    onBusyChange: setBusy,
    onOpenArtifact: (index: number) => setArtifactRequest({ session: activeId, index, turnCount: messages.length }),
    attachmentTarget,
    roomLabel,
    roomId,
    openIcdReview: () => { setWorkspaceView('icd10'); closeMobileHistory() },
  }
  const groups = useMemo(() => {
    const map = new Map<string, Convo[]>()
    const query = search.trim().toLocaleLowerCase('id')
    for (const item of convos) {
      if (!item.title.toLocaleLowerCase('id').includes(query)) continue
      const group = dayGroup(item.updatedAt)
      map.set(group, [...(map.get(group) ?? []), item])
    }
    return [...map.entries()]
  }, [convos, search])

  const sidebar = <NaraSessionSidebar groups={groups} activeId={activeId} total={convos.length}
    query={search} onSearch={setSearch} onNew={startNew} onOpen={openConvo} onRemove={removeConvo}
    roomLabel={roomLabel} counts={counts} busy={busy} attachmentRef={setAttachmentTarget} />

  return <div className="naraWorkspace" aria-label="NARA Clinical Studio">
    <header className="naraWorkspaceHeader">
      <button type="button" className="naraDesktopHistory" onClick={() => setCollapsed(value => !value)} aria-expanded={!collapsed} aria-controls="nara-session-sidebar">{collapsed ? 'Tampilkan sesi' : 'Ciutkan sesi'}</button>
      <button type="button" className="naraMobileHistory" onClick={() => setListOpen(true)} aria-expanded={listOpen}>Riwayat sesi</button>
      <strong>NARA Clinical Studio</strong>
    </header>
    {historyError && <p role="alert">{historyError}</p>}
    <div className={'naraZones' + (collapsed ? ' naraHistoryCollapsed' : '')}>
      <div id="nara-session-sidebar" className="naraDesktopSidebar" hidden={collapsed}>{!listOpen && sidebar}</div>
      {listOpen && <NaraMobileHistory onClose={closeMobileHistory}>{sidebar}</NaraMobileHistory>}
      {workspaceView === 'icd10' ? (
        <section className="naraReviewWrap" aria-label="Validasi ICD-10">
          <NaraIcd10ReviewWorkspace sb={sb} onBack={() => setWorkspaceView('chat')}/>
        </section>
      ) : (
        <NaraAgentStage>
          {sessionsReady && <TanyaAureka key={activeId} sb={sb} page={page || 'NARA AI'} embedded assistantName="NARA" showAvatar storageScope={'nara:' + activeId}
            onMessages={onMessages} stage={stage} initialPrompt={initialPrompt} onInitialPromptConsumed={onInitialPromptConsumed}/>}
        </NaraAgentStage>
      )}
      {workspaceView === 'chat' && <NaraArtifactPanel key={activeId} messages={messages} selection={artifactRequest?.session === activeId && artifactRequest.turnCount === messages.length ? artifactRequest : undefined}/>}
    </div>
  </div>
}

function NaraMobileHistory({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog className="naraMobileDrawer" ref={dialog} aria-label="Riwayat sesi" onClose={onClose}>
    <button type="button" onClick={() => dialog.current?.close()}>Tutup riwayat</button>
    {children}
  </dialog>
}

function NaraSessionSidebar({ groups, activeId, total, query, onSearch, onNew, onOpen, onRemove, roomLabel, counts, busy, attachmentRef }: {
  groups: [string, Convo[]][]; activeId: string; total: number; query: string; onSearch: (query: string) => void
  onNew: () => void; onOpen: (id: string) => void; onRemove: (item: Convo) => Promise<void>; roomLabel: string
  counts: { indicators: number | null; logbook: number | null } | null; busy: boolean; attachmentRef: (element: HTMLDivElement | null) => void
}) {
  return <aside className="naraHistory" aria-label="Sesi NARA">
    <button type="button" className="naraNew" disabled={busy} onClick={onNew}>+ Sesi Agent Baru</button>
    <input type="search" placeholder="Cari sesi…" aria-label="Cari sesi" value={query} onChange={event => onSearch(event.target.value)}/>
    <section className="naraContext" aria-label="Konteks Data Aktif">
      <h3>Konteks Data Aktif</h3>
      <strong>{roomLabel}</strong>
      <dl>
        <div><dt>Indikator</dt><dd>{counts?.indicators?.toLocaleString('id-ID') ?? '-'}</dd></div>
        <div><dt>Entri logbook</dt><dd>{counts?.logbook?.toLocaleString('id-ID') ?? '-'}</dd></div>
      </dl>
    </section>
    <div ref={attachmentRef}/>
    <div className="naraHistoryList">
      <h3>Riwayat Sesi <span className="naraCount">({total})</span></h3>
      {!groups.length && <p>{query.trim() ? 'Tidak ada sesi yang cocok.' : 'Sesi pertama akan muncul setelah Anda mengirim pertanyaan.'}</p>}
      {groups.map(([label, items]) => <section key={label} className="naraGroup">
        <h4>{label}</h4>
        {items.map(item => <div key={item.id} className="naraItem">
          <button type="button" className="naraItemOpen" disabled={busy && item.id !== activeId} aria-current={item.id === activeId ? 'true' : undefined} onClick={() => onOpen(item.id)} title={item.title}>{item.title}</button>
          <button type="button" className="naraItemDel" disabled={busy} aria-label={'Hapus sesi ' + item.title} onClick={() => void onRemove(item)}>×</button>
        </div>)}
      </section>)}
    </div>
  </aside>
}
