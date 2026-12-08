'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { SupabaseClient } from '@supabase/supabase-js'
import { aurekaConfirm } from '@/components/ui/aurekaConfirm'
import NaraAvatar from '@/components/nara/NaraAvatar'
import { responseMascotState, type MascotCue } from '@/components/nara/nara-mascot-state'
import type { NaraModuleSpec } from '@/lib/nara/modules'
import { NARA_PROVIDERS, type NaraProvider } from '@/lib/nara-providers'
import { archiveNaraOriginal, deleteNaraSession, fetchNaraOriginal, listNaraOriginals, loadNaraMessages } from '@/lib/nara/supabase-store'
import { buildNaraContext } from '@/lib/nara/token-router'
import { distillFileForAgent, NARA_FILE_ACCEPT, type DistilledAttachment } from '@/lib/nara/file-distiller'
import { readNaraTables } from '@/lib/nara-artifacts'
import NaraVisualRenderer from '@/components/NaraVisualRenderer'
import { parseNaraVisual, type NaraVisualSpec } from '@/lib/nara-visual'

import NaraLiveMascot, { NaraDot } from '@/components/nara/NaraLiveMascot'

type Reminder = { units: string[]; message: string; selected?: string[]; status?: 'draft' | 'sending' | 'sent' | 'cancelled'; result?: string }
type NaraIntelligence = {
  cache_hit?: boolean
  saved_tokens?: number
  model?: string
  route?: { attempted: string[]; fallback: boolean }
  skills?: string[]
  domains?: string[]
  snapshot_status?: 'available' | 'unavailable' | 'not_required'
  source?: string
  generated_at?: string
  page?: string | null
}
type Msg = { role: 'user' | 'model'; text: string; error?: boolean; reminder?: Reminder; visual?: NaraVisualSpec; intelligence?: NaraIntelligence }
type Room = { id: number; name: string }

/** AI menandai draf pengingat dengan blok [[KIRIM_PENGINGAT]]{json}[[/KIRIM_PENGINGAT]]; dipisah dari teks jawaban. */
function extractReminder(answer: string): { text: string; reminder?: Reminder } {
  const m = /`{0,3}\s*\[\[KIRIM_PENGINGAT\]\]([\s\S]*?)\[\[\/KIRIM_PENGINGAT\]\]\s*`{0,3}/.exec(answer)
  if (!m) return { text: answer }
  const text = answer.replace(m[0], '').trim()
  try {
    const raw = JSON.parse(m[1].trim().replace(/^json\s*/i, ''))
    const units = Array.isArray(raw.unit) ? raw.unit.map(String).filter(Boolean) : Array.isArray(raw.units) ? raw.units.map(String).filter(Boolean) : []
    const message = String(raw.pesan ?? raw.message ?? '').trim()
    if (!units.length || !message) return { text }
    return { text, reminder: { units, message, selected: units, status: 'draft' } }
  } catch { return { text } }
}
const norm = (v: string) => v.toLocaleLowerCase('id-ID').replace(/[^a-z0-9]+/g, ' ').trim()

const SUGGESTIONS = [
  'Halo! Hari ini aku sebaiknya fokus ke mana dulu?',
  'Unit mana yang paling banyak risiko Sangat Tinggi?',
  'Unit mana saja yang belum input logbook triwulan ini?',
  'Jelasin dong beda KTD, KNC, KTC, dan KPC',
]
const STORE_KEY = 'nara-ai-history'

/** Render teks jawaban AI secara aman (tanpa HTML): paragraf, poin, dan **tebal**. */
function renderAnswer(text: string): ReactNode[] {
  const inline = (line: string, key: string): ReactNode[] => line.split(/(`[^`]+`|\*\*\*[^*]+\*\*\*|\*\*(?:[^*\n]|\*[^*\n]+\*)+\*\*|\*[^*\n]+\*)/g).map((part, i) => {
    const id = key + i
    if (/^`[^`]+`$/.test(part)) return <code key={id}>{part.slice(1, -1)}</code>
    if (/^\*\*\*[^*]+\*\*\*$/.test(part)) return <strong key={id}><em>{part.slice(3, -3)}</em></strong>
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={id}>{inline(part.slice(2, -2), id + '-')}</strong>
    if (/^\*[^*]+\*$/.test(part)) return <em key={id}>{part.slice(1, -1)}</em>
    return <span key={id}>{part}</span>
  })
  const blocks: ReactNode[] = []
  let list: { ordered: boolean; items: string[] } | null = null
  const flush = () => {
    if (!list) return
    const items = list.items.map((it, i) => <li key={i}>{inline(it, 'li' + blocks.length + '-' + i)}</li>)
    blocks.push(list.ordered ? <ol key={'b' + blocks.length}>{items}</ol> : <ul key={'b' + blocks.length}>{items}</ul>)
    list = null
  }
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd()
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line)
    const num = /^\s*\d+[.)]\s+(.*)$/.exec(line)
    if (bullet || num) {
      const ordered = Boolean(num)
      if (!list || list.ordered !== ordered) { flush(); list = { ordered, items: [] } }
      list.items.push((bullet || num)![1])
      continue
    }
    flush()
    if (!line.trim()) continue
    const heading = /^#{1,6}\s+(.*)$/.exec(line) ?? /^\*\*([^*]+)\*\*:?$/.exec(line.trim())
    blocks.push(heading ? <h5 key={'b' + blocks.length}>{inline(heading[1], 'h' + blocks.length)}</h5> : <p key={'b' + blocks.length}>{inline(line, 'p' + blocks.length)}</p>)
  }
  flush()
  return blocks
}

async function errorText(error: unknown): Promise<string> {
  const e = error as { name?: string; context?: Response; message?: string }
  if (e?.context && typeof e.context.json === 'function') {
    if (e.context.status === 404) return 'NARA AI belum diaktifkan di server. Super Admin perlu men-deploy fungsi "nara-ai".'
    try { const body = await e.context.json(); if (body?.error) return String(body.error) + (body.detail ? ' (' + String(body.stage || '') + ': ' + String(body.detail) + ')' : '') } catch { /* abaikan */ }
  }
  if (e?.name === 'FunctionsFetchError') return 'NARA AI belum dapat dihubungi. Periksa koneksi, atau fungsi server belum diaktifkan.'
  return 'Pertanyaan Anda belum dapat dijawab NARA. Coba lagi sebentar lagi.'
}

export type TanyaStage = {
  title: string
  compact?: boolean
  onOpenArtifact?: (index: number) => void
  attachmentTarget?: HTMLElement | null
  starters: (Pick<NaraModuleSpec, 'slug' | 'label' | 'shortTag' | 'description' | 'starterPrompts'> & { command: string; icon: ReactNode })[]
  engines: string[] | null
  onBusyChange: (busy: boolean) => void
  roomLabel: string
  roomId?: number | null
  openIcdReview: () => void
}
export type TanyaMessage = Msg

export default function TanyaAureka({ sb, page, embedded = false, assistantName = 'NARA AI', assistantSubtitle, showAvatar = false, initialPrompt, onInitialPromptConsumed, storageScope, onMessages, stage, incomingAttachment, onAttachmentConsumed }: { sb: SupabaseClient; page?: string; embedded?: boolean; assistantName?: string; assistantSubtitle?: string; showAvatar?: boolean; initialPrompt?: string; onInitialPromptConsumed?: () => void; /** Riwayat terpisah (mis. satu percakapan NARA); tanpa ini riwayat dibagi dengan Tanya AUREKA. */ storageScope?: string; onMessages?: (msgs: Msg[]) => void; /** Tampilan awal ala aplikasi chat: sapaan besar + kotak tanya di tengah. */ stage?: TanyaStage; incomingAttachment?: { file: File; slug: NaraModuleSpec['slug']; prompt: string }; onAttachmentConsumed?: () => void }) {
  const [open, setOpen] = useState(embedded)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [specialist, setSpecialist] = useState<TanyaStage['starters'][number]>()
  const [historyError, setHistoryError] = useState('')
  const sessionId = stage && storageScope?.startsWith('nara:') ? storageScope.slice(5) : undefined
  const [attachment, setAttachment] = useState<DistilledAttachment>()
  const [original, setOriginal] = useState<File>()
  const [keepOriginal, setKeepOriginal] = useState(false)
  const [archiveRetry, setArchiveRetry] = useState<{ turnId: string; file: File; summary: DistilledAttachment }>()
  const [archiveVersion, setArchiveVersion] = useState(0)
  const [savedOriginals, setSavedOriginals] = useState<{ file_name: string; storage_path: string }[]>([])
  const [attachmentError, setAttachmentError] = useState('')
  const [distilling, setDistilling] = useState(false)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [mascotCue, setMascotCue] = useState<MascotCue | null>(null)
  const studio = Boolean(stage && !stage.compact)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [provider, setProvider] = useState<NaraProvider | ''>('')
  const engines = stage?.engines ?? null
  const [routeOpen, setRouteOpen] = useState(false)
  const [useRoom, setUseRoom] = useState(true)
  const [showRooms, setShowRooms] = useState(false)
  const agentic = Boolean(stage)
  useEffect(() => {
    const input = inputRef.current
    if (!agentic || !input) return
    input.style.height = 'auto'
    input.style.height = Math.min(input.scrollHeight + 2, 176) + 'px'
  }, [agentic, draft])
  const [mounted, setMounted] = useState(false)
  const [historyReady, setHistoryReady] = useState(false)
  const [rooms, setRooms] = useState<Room[]>([])
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  // Riwayat disimpan per akun di browser ini (sampai logout / dihapus), dan disamakan antar-panel (tombol pojok, pusat komunikasi, Halaman Utama).
  const instanceId = useRef(Math.random().toString(36).slice(2))
  const storeKey = useRef<string | null>(null)
  const applyingRemote = useRef(false)
  const hydrated = useRef(false)
  const handledInitialPrompt = useRef<string | null>(null)

  useEffect(() => {
    if (embedded) setOpen(true)
    setMounted(true)
    let cancelled = false
    void sb.auth.getSession().then(async ({ data }) => {
      if (cancelled) return
      const uid = data.session?.user?.id
      storeKey.current = uid ? STORE_KEY + ':' + uid + (storageScope ? ':' + storageScope : '') : null
      try {
        const raw = (storeKey.current && localStorage.getItem(storeKey.current)) || (storageScope ? null : sessionStorage.getItem(STORE_KEY))
        if (raw) { applyingRemote.current = true; setMsgs(JSON.parse(raw)) }
        else if (uid && sessionId) {
          const saved = await loadNaraMessages(sb, uid, sessionId)
          if (cancelled) return
          if (saved.length) setMsgs(saved.map(row => {
            if (row.role === 'user') return { role: 'user', text: row.content }
            const parsed = parseNaraVisual(row.content)
            const { text } = extractReminder(parsed.text)
            return { role: 'model', text, visual: parsed.visual, intelligence: row.artifact_json ?? undefined }
          }))
        }
        if (!storageScope) sessionStorage.removeItem(STORE_KEY)
      } catch { /* abaikan */ }
      hydrated.current = true
      setHistoryReady(true)
    })
    const onSync = (e: Event) => {
      const d = (e as CustomEvent<{ from: string; msgs: Msg[]; scope?: string }>).detail
      if (!d || d.from === instanceId.current || (d.scope || '') !== (storageScope || '')) return
      applyingRemote.current = true
      setMsgs(d.msgs)
    }
    window.addEventListener('aureka-tanya-sync', onSync)
    return () => { cancelled = true; window.removeEventListener('aureka-tanya-sync', onSync) }
  }, [embedded, sb, storageScope, sessionId])
  useEffect(() => {
    // Jangan simpan/siarkan sebelum riwayat dimuat (panel baru tidak boleh menghapus riwayat panel lain).
    if (!hydrated.current) { applyingRemote.current = false; return }
    if (applyingRemote.current) { applyingRemote.current = false; return }
    try { if (storeKey.current) { if (msgs.length) localStorage.setItem(storeKey.current, JSON.stringify(msgs.slice(-60))); else localStorage.removeItem(storeKey.current) } } catch { /* abaikan */ }
    window.dispatchEvent(new CustomEvent('aureka-tanya-sync', { detail: { from: instanceId.current, msgs, scope: storageScope || '' } }))
  }, [msgs])
  const onMessagesRef = useRef(onMessages)
  onMessagesRef.current = onMessages
  useEffect(() => { if (hydrated.current) onMessagesRef.current?.(msgs) }, [msgs])

  useEffect(() => {
    if (!sessionId) return
    let current = true
    void listNaraOriginals(sb, sessionId).then(data => {
      if (current) setSavedOriginals(data)
    }).catch(() => undefined)
    return () => { current = false }
  }, [sb, sessionId, archiveVersion])

  const saveOriginal = async (turnId: string, file: File, summary: DistilledAttachment) => {
    if (!sessionId) return
    try {
      if (await archiveNaraOriginal(sb, sessionId, turnId, file, summary)) {
        setArchiveRetry(undefined)
        setArchiveVersion(version => version + 1)
        setHistoryError('Berkas asli tersimpan di akun.')
        return
      }
    } catch { /* Berkas dapat dicoba kembali pada giliran yang sama. */ }
    setArchiveRetry({ turnId, file, summary })
    setHistoryError('Berkas asli belum tersimpan. Anda dapat mencoba unggah lagi.')
  }

  const downloadOriginal = async (file: typeof savedOriginals[number]) => {
    const data = await fetchNaraOriginal(sb, file.storage_path)
    if (!data) { setHistoryError('Berkas asli tidak dapat diunduh.'); return }
    const url = URL.createObjectURL(data)
    const link = document.createElement('a')
    link.href = url
    link.download = file.file_name
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const clearChat = async () => {
    if (!msgs.length) return
    if (!(await aurekaConfirm(sessionId ? 'Hapus percakapan ini dari akun dan perangkat?' : 'Hapus riwayat percakapan di perangkat ini?', { danger: true }))) return
    if (sessionId) {
      if (!(await deleteNaraSession(sb, sessionId))) { setHistoryError('Percakapan belum dapat dihapus dari akun.'); return }
    }
    setHistoryError('')
    setArchiveRetry(undefined)
    setSavedOriginals([])
    setMsgs([])
  }
  const saveChat = () => {
    if (!msgs.length) return
    const stamp = new Date()
    const lines = [
      'Percakapan ' + assistantName,
      'Disimpan: ' + stamp.toLocaleString('id-ID'),
      '',
      ...msgs.map(m => (m.role === 'user' ? 'Anda' : assistantName) + ':\n' + m.text.trim() + '\n'),
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'nara-ai-' + stamp.toISOString().slice(0, 16).replace(/[T:]/g, '-') + '.txt'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' }) }, [msgs, busy])
  useEffect(() => {
    if (!open) return
    // Panel yang ditanam (Welcome Page/pusat komunikasi) tidak merebut fokus: fokus otomatis membuat halaman melompat ke bawah.
    if (!embedded) setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 50)
    // Pemanasan: server menyiapkan ringkasan data selagi pengguna mengetik (paling sering 1x per 4 menit per tab).
    try {
      const lastWarm = Number(sessionStorage.getItem('aureka-tanya-warm') || 0)
      if (!agentic && Date.now() - lastWarm > 4 * 60 * 1000) {
        sessionStorage.setItem('aureka-tanya-warm', String(Date.now()))
        void sb.functions.invoke('nara-ai', { body: { warmup: true } }).catch(() => undefined)
      }
    } catch { /* abaikan */ }
    if (embedded) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, embedded, agentic, sb])

  const loadRooms = async () => {
    if (rooms.length) return rooms
    const { data } = await sb.from('master_rooms').select('id,name').eq('is_active', true).order('sort_order', { ascending: true })
    const list = ((data ?? []) as Room[]).map(r => ({ id: Number(r.id), name: String(r.name) }))
    setRooms(list)
    return list
  }
  const updateReminder = (index: number, patch: Partial<Reminder>) =>
    setMsgs(m => m.map((x, i) => i === index && x.reminder ? { ...x, reminder: { ...x.reminder, ...patch } } : x))
  /** Kirim pengingat ke Chat tiap unit terpilih — hanya setelah pengguna menekan Kirim. Hak kirim mengikuti RLS (Super Admin). */
  const sendReminder = async (index: number) => {
    const r = msgs[index]?.reminder
    if (!r || r.status === 'sending' || r.status === 'sent') return
    const chosen = r.selected ?? r.units
    const body = r.message.trim()
    if (!chosen.length || !body) { updateReminder(index, { result: 'Pilih minimal satu unit dan isi pesannya.' }); return }
    const confirmed = await aurekaConfirm(`Pesan pengingat akan dikirim ke ${chosen.length} unit melalui Pusat Komunikasi AUREKA.`, { title: 'Konfirmasi pengiriman pengingat', confirmLabel: 'Kirim pengingat' })
    if (!confirmed) return
    updateReminder(index, { status: 'sending', result: '' })
    const list = await loadRooms()
    const { data: auth } = await sb.auth.getUser()
    const uid = auth.user?.id
    let ok = 0
    const failed: string[] = []
    for (const name of chosen) {
      const room = list.find(x => norm(x.name) === norm(name)) ?? list.find(x => norm(x.name).includes(norm(name)) || norm(name).includes(norm(x.name)))
      if (!room || !uid) { failed.push(name); continue }
      const conv = await sb.schema('aureka_system').from('support_conversations').insert({ room_id: room.id, created_by: uid, subject: 'Pengingat Komite PMKP' }).select('id').single()
      if (conv.error || !conv.data) { failed.push(name); continue }
      const msg = await sb.schema('aureka_system').from('support_messages').insert({ conversation_id: conv.data.id, sender_id: uid, body: body.slice(0, 4000) })
      if (msg.error) failed.push(name); else ok++
    }
    if (ok) setMascotCue(c => ({ state: 'celebrate', id: (c?.id ?? 0) + 1 }))
    updateReminder(index, {
      status: ok ? 'sent' : 'draft',
      result: ok
        ? `Terkirim ke ${ok} unit lewat Chat (Pusat Komunikasi).` + (failed.length ? ` Gagal: ${failed.join(', ')}.` : '')
        : 'Belum terkirim. Pastikan akun Anda Super Admin dan nama unit sesuai.' + (failed.length ? ` (${failed.join(', ')})` : ''),
    })
  }

  const ask = async (q: string, moduleSlug: NaraModuleSpec['slug'] | null | undefined = specialist?.slug) => {
    const question = q.trim()
    if (!question || busy || distilling) return
    const attachmentSummary = stage && moduleSlug !== null ? attachment?.summary : undefined
    const turnId = sessionId ? crypto.randomUUID() : undefined
    const shouldArchive = Boolean(attachmentSummary && keepOriginal && original && turnId)
    const history = msgs.filter(m => !m.error).slice(-10).map(m => ({ role: m.role, text: m.text + (m.reminder ? '\n(Draf pengingat untuk: ' + (m.reminder.selected ?? m.reminder.units).join(', ') + ', status: ' + (m.reminder.status === 'sent' ? 'sudah dikirim' : m.reminder.status === 'cancelled' ? 'dibatalkan' : 'belum dikirim') + ')' : '') }))
    const requestsIcd10Proposal = /\b(icd[\s-]?10|kodefikasi|koding)\b/i.test(question)
      && /\b(usulkan|buat|generate|saran|pemetaan|mapping|kodekan|analisis|proses)\b/i.test(question)
    const requestBody = { question, history, page,
      ...(provider ? { preferred_provider: provider } : {}),
      ...(stage ? { clinical_workspace: true, ...buildNaraContext({
        unit: useRoom ? stage.roomId ?? undefined : undefined,
        period: Number(/\b20\d{2}\b/.exec(question)?.[0]) || undefined,
        module: moduleSlug ?? undefined,
        attachment: attachmentSummary,
      }) } : {}),
      ...(sessionId ? { session_id: sessionId, turn_id: turnId } : {}),
      ...(shouldArchive ? { attachment_file_hash: attachment?.fileHash } : {}), ...(!attachmentSummary && requestsIcd10Proposal ? { task: 'icd10_suggest' } : {}) }
    setMsgs(m => [...m, { role: 'user', text: question }])
    setDraft('')
    setShowRooms(false)
    setRouteOpen(false)
    setBusy(true)
    stage?.onBusyChange(true)
    // Penyedia AI gratis kadang menolak sesaat (sibuk/kuota per menit): coba ulang otomatis hingga 2× sebelum menampilkan galat.
    let { data, error } = await sb.functions.invoke('nara-ai', { body: requestBody })
    for (let attempt = 1; attempt <= 2 && error && [429, 500, 502, 503, 504].includes(Number((error as { context?: { status?: number } }).context?.status)); attempt++) {
      await new Promise((r) => setTimeout(r, attempt * 2500))
      ;({ data, error } = await sb.functions.invoke('nara-ai', { body: requestBody }))
    }
    if (error || !data?.answer) {
      setBusy(false)
      stage?.onBusyChange(false)
      const text = error ? await errorText(error) : 'AI tidak memberikan jawaban.'
      setMascotCue(c => ({ state: 'alert', id: (c?.id ?? 0) + 1 }))
      setMsgs(m => [...m, { role: 'model', text, error: true }])
      return
    }
    if (attachmentSummary) {
      setAttachment(undefined)
      setOriginal(undefined)
      setKeepOriginal(false)
    }
    setHistoryError(data.persisted === false ? 'Jawaban tersimpan di perangkat ini.' : '')
    if (shouldArchive && turnId && original && attachment) {
      if (data.persisted === true) await saveOriginal(turnId, original, attachment)
      else setHistoryError('Berkas asli belum tersimpan karena giliran belum tercatat di akun.')
    }
    setBusy(false)
    stage?.onBusyChange(false)
    const parsedVisual = parseNaraVisual(String(data.answer))
    const { text, reminder } = extractReminder(parsedVisual.text)
    if (reminder) void loadRooms()
    setMascotCue(c => ({ state: responseMascotState(false, data.intelligence?.snapshot_status, data.intelligence?.target_achieved === true), id: (c?.id ?? 0) + 1 }))
    setMsgs(m => [...m, { role: 'model', text: text || (parsedVisual.visual ? 'Berikut visualisasi berdasarkan data yang tersedia.' : 'Berikut jawabannya.'), reminder, visual: parsedVisual.visual, intelligence: data.intelligence && typeof data.intelligence === 'object' ? data.intelligence as NaraIntelligence : undefined }])
  }

  useEffect(() => {
    if (!historyReady) return
    const prompt = initialPrompt?.trim()
    if (!prompt) { handledInitialPrompt.current = null; return }
    if (handledInitialPrompt.current === prompt) return
    handledInitialPrompt.current = prompt
    void ask(prompt, null)
    onInitialPromptConsumed?.()
  }, [initialPrompt, onInitialPromptConsumed, historyReady])

  const prepareAttachment = async (file: File) => {
    setAttachmentError('')
    setKeepOriginal(false)
    setOriginal(undefined)
    setAttachment(undefined)
    setDistilling(true)
    try {
      setAttachment(await distillFileForAgent(file))
      setOriginal(file)
    } catch (error) {
      setAttachmentError(error instanceof Error ? error.message : 'Ringkasan lampiran gagal dibuat.')
    } finally {
      setDistilling(false)
    }
  }

  useEffect(() => {
    if (!incomingAttachment || busy || distilling) return
    setSpecialist(stage?.starters.find(item => item.slug === incomingAttachment.slug))
    setDraft(incomingAttachment.prompt)
    void prepareAttachment(incomingAttachment.file)
    onAttachmentConsumed?.()
  }, [incomingAttachment, busy, distilling, stage, onAttachmentConsumed])

  const commands = stage && /^\/[a-z0-9]*$/i.test(draft.trim())
    ? stage.starters.filter(item => item.command.startsWith(draft.trim().slice(1).toLowerCase()) || (item.slug === 'eksekutif_pdsa' && 'pdsa'.startsWith(draft.trim().slice(1).toLowerCase())))
    : []
  const chooseSpecialist = (item: NonNullable<TanyaStage>['starters'][number]) => {
    setSpecialist(item)
    setDraft(item.starterPrompts[0])
    inputRef.current?.focus({ preventScroll: true })
  }
  const archivedList = savedOriginals.length > 0 && <section className="naraComposerOptions naraArchivedFiles" aria-label="Berkas terlampir">
    <strong>Berkas terlampir</strong>
    {savedOriginals.map(file => <button key={file.storage_path} type="button" onClick={() => void downloadOriginal(file)}>Unduh {file.file_name}</button>)}
  </section>
  const [copyStatus, setCopyStatus] = useState<{ index: number; label: string }>()
  const replyIndex = msgs.findLastIndex(message => message.role === 'model' && !message.error)
  const followUp = (prompt: string) => {
    setDraft(prompt)
    inputRef.current?.focus({ preventScroll: true })
  }
  const copyReply = async (message: Msg, index: number) => {
    try {
      await navigator.clipboard.writeText(message.text)
      setCopyStatus({ index, label: 'Disalin' })
    } catch {
      setCopyStatus({ index, label: 'Gagal menyalin' })
    }
  }
  const lastResult = msgs.findLast(message => message.role === 'model')
  const route = lastResult?.intelligence?.route
  const staged = Boolean(stage) && msgs.length === 0 && !busy
  const panel = open && <section className={(embedded ? 'tanyaPanel tanyaPanelEmbedded' : 'tanyaPanel') + (studio ? ' naraCompactStudio' : '')} role={embedded ? 'region' : 'dialog'} aria-label={assistantName}>
    {studio && <header className="naraCompactHeader">
      <NaraLiveMascot busy={busy} empty={msgs.length === 0} cue={mascotCue}/>
      <button type="button" onClick={saveChat} disabled={!msgs.length} aria-label="Simpan sesi" title="Simpan sesi">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/></svg>
      </button>
      <button type="button" onClick={clearChat} disabled={!msgs.length || busy} aria-label="Hapus sesi" title="Hapus sesi">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13m-8 4v5m4-5v5"/></svg>
      </button>
    </header>}
    {!studio && !staged && <header className="tanyaHead">
      <span className="tanyaMark" aria-hidden="true">✦</span>
      <div><strong>{assistantName}</strong>{assistantSubtitle && <span>{assistantSubtitle}</span>}</div>
      {msgs.length > 0 && <>
        <button type="button" className="tanyaGhost" onClick={saveChat} title="Unduh percakapan sebagai file teks">Simpan</button>
        <button type="button" className="tanyaGhost danger" disabled={busy} onClick={clearChat} title={sessionId ? "Hapus percakapan dari akun dan perangkat" : "Hapus riwayat chat di perangkat ini"}>Hapus</button>
      </>}
      <button type="button" className="tanyaClose" aria-label={'Tutup ' + assistantName} onClick={() => setOpen(false)}>×</button>
    </header>}
    {(studio || !staged) && <div className="tanyaList" ref={listRef} aria-live="polite">
      {studio && staged && stage && <div className="naraStudioWelcome">
        <h2>{stage.title}</h2>
        <div className="naraSpecialistGrid">{stage.starters.map(item => <button type="button" key={item.command} onClick={() => chooseSpecialist(item)}>
          {item.icon}<span><strong>{item.label}</strong><small>{item.description}</small></span>
        </button>)}</div>
        <button type="button" className="naraIcdReviewLink" onClick={stage.openIcdReview}>Buka antrean tinjauan ICD-10</button>
      </div>}
      {!studio && msgs.length === 0 && <div className="tanyaWelcome">
        <p>Halo, Aku {assistantName}, rekan kerjamu untuk urusan mutu, keselamatan pasien, dan risiko. Mau ngobrol, tanya istilah, atau cek data unit, langsung tulis aja ya.</p>
        <div className="tanyaChips">{SUGGESTIONS.map(s => <button type="button" key={s} onClick={() => void ask(s)}>{s}</button>)}</div>
      </div>}
      {msgs.map((m, i) => {
        const parsed = stage && m.role === 'model' && !m.error ? readNaraTables(m.text) : null
        const blocks = m.role === 'model' && !m.error
          ? renderAnswer(parsed ? parsed.summary || 'Buka tabel untuk melihat hasilnya.' : m.text)
          : []
        const longReply = studio && blocks.length > 5 && m.text.length > 1000
        return <div key={i} className={'tanyaMsg ' + m.role + (m.error ? ' error' : '') + (showAvatar && m.role === 'model' ? ' naraModelMsg' : '')}>
        {m.role === 'model' && !m.error ? <>{studio ? <span className="naraMessageDot"><NaraDot/></span> : showAvatar && <NaraAvatar size={28}/>}<div className="naraAnswerBody">
          {longReply ? <>{blocks.slice(0, 4)}<details className="naraReplyDetails"><summary>Baca selengkapnya</summary>{blocks.slice(4)}</details></> : blocks}{m.visual && <NaraVisualRenderer spec={m.visual}/>}
          {!studio && m.intelligence && <div className="naraEvidenceMeta" style={{ display: 'grid', gap: 3, marginTop: 10, padding: '8px 10px', border: '1px solid rgba(125,145,165,.24)', borderRadius: 10, fontSize: 11, lineHeight: 1.45, color: 'var(--muted, #66788a)' }}>
            <span><b>Model:</b> {m.intelligence.model || 'Tidak tersedia'}</span>
            {Boolean(m.intelligence.domains?.length) && <span><b>Domain data:</b> {m.intelligence.domains?.join(' · ')}</span>}
            {Boolean(m.intelligence.skills?.length) && <span><b>Keahlian analitik:</b> {m.intelligence.skills?.join(' · ')}</span>}
            {m.intelligence.cache_hit && <span><b>Cache akun:</b> {m.intelligence.saved_tokens ? `${m.intelligence.saved_tokens.toLocaleString('id-ID')} token dihemat` : 'Jawaban digunakan kembali'}</span>}
            <span><b>Status data:</b> {m.intelligence.snapshot_status === 'available' ? 'Data agregat tersedia' : m.intelligence.snapshot_status === 'unavailable' ? 'Snapshot tidak tersedia; jawaban dibatasi' : 'Tidak diperlukan untuk pertanyaan ini'}</span>
            {m.intelligence.source && <span><b>Basis jawaban:</b> {m.intelligence.source}</span>}
            {m.intelligence.generated_at && <span><b>Waktu jawaban:</b> {new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Pontianak'}).format(new Date(m.intelligence.generated_at))}</span>}
          </div>}
          {studio && <div className="naraReplyActions" role="group" aria-label="Aksi jawaban">
            <button type="button" onClick={() => void copyReply(m, i)} aria-label="Salin jawaban" title="Salin jawaban">
              <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>
            </button>
            {copyStatus?.index === i && <span role="status">{copyStatus.label}</span>}
            {stage?.onOpenArtifact && (Boolean(parsed?.tables.length) || m.visual) &&
              <button type="button" onClick={() => stage.onOpenArtifact?.(i)}>Lihat tabel</button>}
          </div>}
        </div></> : <p>{m.text}</p>}
        {m.reminder && <div className="tanyaReminder">
          <b>Draf pengingat ke PIC unit</b>
          <div className="tanyaReminderUnits">{m.reminder.units.map(u => {
            const on = (m.reminder!.selected ?? m.reminder!.units).includes(u)
            return <label key={u} className={on ? 'on' : ''}><input type="checkbox" checked={on} disabled={m.reminder!.status === 'sent' || m.reminder!.status === 'sending'}
              onChange={() => updateReminder(i, { selected: on ? (m.reminder!.selected ?? m.reminder!.units).filter(x => x !== u) : [...(m.reminder!.selected ?? m.reminder!.units), u] })} />{u}</label>
          })}</div>
          <textarea value={m.reminder.message} rows={4} maxLength={4000} disabled={m.reminder.status === 'sent' || m.reminder.status === 'sending'} aria-label="Isi pesan pengingat"
            onChange={e => updateReminder(i, { message: e.target.value })} />
          {m.reminder.status === 'cancelled' ? <small>Dibatalkan.</small>
            : m.reminder.status === 'sent' ? null
            : <div className="tanyaReminderActions">
              <button type="button" className="primary" disabled={m.reminder.status === 'sending'} onClick={() => void sendReminder(i)}>{m.reminder.status === 'sending' ? 'Mengirim…' : `Kirim ke ${(m.reminder.selected ?? m.reminder.units).length} unit`}</button>
              <button type="button" disabled={m.reminder.status === 'sending'} onClick={() => updateReminder(i, { status: 'cancelled' })}>Batal</button>
            </div>}
          {m.reminder.result && <small className={m.reminder.status === 'sent' ? 'ok' : 'err'}>{m.reminder.result}</small>}
        </div>}
        </div>
      })}
      {studio && !busy && replyIndex === msgs.length - 1 && replyIndex >= 0 && <div className="naraFollowUps" aria-label="Lanjutkan percakapan">
        <button type="button" onClick={() => followUp('Ringkas jawaban terakhir menjadi tiga poin utama. Pertahankan angka dan batasan yang relevan.')}>Ringkas jawaban</button>
        <button type="button" onClick={() => followUp('Apa langkah berikutnya dari jawaban terakhir? Susun prioritas dan hal yang perlu diverifikasi.')}>Susun langkah berikutnya</button>
        <button type="button" onClick={() => followUp('Jelaskan sumber, periode, dan keterbatasan dari jawaban terakhir. Sebutkan bila informasinya belum tersedia.')}>Jelaskan dasar jawaban</button>
      </div>}
      {busy && <div className="tanyaMsg model typing" role="status" aria-label="NARA sedang menyiapkan jawaban"><i /><i /><i /></div>}
    </div>}
    {historyError && <p role="status">{historyError}</p>}
    <form className="tanyaComposer" onSubmit={event => {
      event.preventDefault()
      if (commands.length) chooseSpecialist(commands[0])
      else if (stage && draft.trim() === '@') setShowRooms(true)
      else void ask(draft)
    }}>
      <textarea ref={inputRef} rows={staged ? 2 : 1} value={draft} maxLength={1500}
        placeholder={stage ? 'Tulis pertanyaan, ketik / untuk agen atau @ untuk ruangan' : 'Tulis pertanyaan…'}
        aria-label={'Pertanyaan untuk ' + assistantName}
        onChange={event => {
          setDraft(event.target.value)
          setShowRooms(Boolean(stage) && event.target.value.trim() === '@')
        }}
        onKeyDown={event => {
          if (event.key === 'Escape') { setShowRooms(false); setRouteOpen(false) }
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault()
            event.currentTarget.form?.requestSubmit()
          }
        }}/>
      {stage && <input ref={fileInputRef} type="file" hidden accept={NARA_FILE_ACCEPT} disabled={busy || distilling}
        onChange={async event => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (file) await prepareAttachment(file)
        }}/>}
      {stage && (attachment || distilling || attachmentError) && <div className="naraComposerOptions naraAttachmentControls">
        {distilling && <small role="status">Meringkas berkas…</small>}
        {attachmentError && <small role="alert">{attachmentError}</small>}
        {attachment && <>
          <small role="status">{attachment.fileName}{!attachment.summary.document && ` · ${attachment.rowCount.toLocaleString('id-ID')} baris`}
            {!studio && attachment.estimatedRawTokens > attachment.distilledTokens && <strong className="naraTokenBadge">Hemat {Math.floor(100 * (1 - attachment.distilledTokens / attachment.estimatedRawTokens))}% token</strong>}
          </small>
          {attachment.samples.length > 0 && <details className="naraLocalSample">
            <summary>Sampel lokal ({attachment.samples.length} baris)</summary>
            <div role="region" aria-label="Sampel lampiran di perangkat" tabIndex={0}>
              <table><thead><tr>{attachment.columns.slice(0, 10).map((column, i) => <th key={i}>{column}</th>)}</tr></thead>
                <tbody>{attachment.samples.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody></table>
            </div>
          </details>}
          {sessionId && <label className="naraKeepOriginal">
            <input type="checkbox" checked={keepOriginal} disabled={busy || distilling || Boolean(archiveRetry)} onChange={event => setKeepOriginal(event.target.checked)}/>
            Simpan berkas asli di penyimpanan privat akun
          </label>}
          <button type="button" disabled={busy || distilling} onClick={() => { setAttachment(undefined); setOriginal(undefined); setKeepOriginal(false) }}>Lepas lampiran</button>
        </>}
      </div>}
      {archivedList && (stage?.attachmentTarget ? createPortal(archivedList, stage.attachmentTarget) : archivedList)}
      {sessionId && archiveRetry && <div className="naraComposerOptions" role="group" aria-label="Unggahan tertunda">
        {archiveRetry && <button type="button" disabled={busy} onClick={async () => {
          setBusy(true)
          stage?.onBusyChange(true)
          try { await saveOriginal(archiveRetry.turnId, archiveRetry.file, archiveRetry.summary) }
          finally { setBusy(false); stage?.onBusyChange(false) }
        }}>Coba unggah berkas lagi</button>}
      </div>}
      {specialist && <div className="naraComposerOptions" role="group" aria-label={'Prompt agen ' + specialist.label}>
        <button type="button" aria-label={'Lepas agen ' + specialist.label} onClick={() => { setSpecialist(undefined); inputRef.current?.focus() }}>{specialist.shortTag} ×</button>
        {specialist.starterPrompts.map(prompt => <button type="button" key={prompt} onClick={() => { setDraft(prompt); inputRef.current?.focus() }}>{prompt}</button>)}
      </div>}
      {commands.length > 0 && <div className="naraComposerOptions" role="group" aria-label="Perintah agen">
        {commands.map(item => <button type="button" key={item.command} onClick={() => chooseSpecialist(item)}>/{item.command} · {item.label}</button>)}
      </div>}
      {stage && showRooms && <div className="naraComposerOptions" role="group" aria-label="Pilih konteks ruangan">
        <button type="button" onClick={() => { setUseRoom(true); setShowRooms(false); if (draft.trim() === '@') setDraft(''); inputRef.current?.focus() }}>{stage.roomLabel}</button>
        {stage.roomId != null && <button type="button" onClick={() => { setUseRoom(false); setShowRooms(false); if (draft.trim() === '@') setDraft(''); inputRef.current?.focus() }}>Gunakan cakupan akses akun</button>}
      </div>}
      <div className={stage ? 'naraComposerBar' : 'tanyaSend'}>
        {stage && <>
          <button type="button" className="naraAttachButton" aria-label="Lampirkan berkas" title="Lampirkan berkas" disabled={busy || distilling} onClick={() => fileInputRef.current?.click()}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m20 11-7.5 7.5a5 5 0 0 1-7.1-7.1L14 2.8a3.4 3.4 0 0 1 4.8 4.8l-8.6 8.6a1.8 1.8 0 0 1-2.5-2.5l7.3-7.3"/></svg>
          </button>
          <select className="naraModuleChip" aria-label="Modul analisis" value={specialist?.slug ?? ''} onChange={event => {
            setSpecialist(stage.starters.find(item => item.slug === event.target.value))
          }}>
            <option value="">Modul otomatis</option>
            {stage.starters.map(item => <option key={item.slug} value={item.slug}>{item.label}</option>)}
          </select>
          <button type="button" className="naraUnitChip" aria-expanded={showRooms} onClick={() => { setRouteOpen(false); setShowRooms(value => !value) }}><span>{useRoom ? stage.roomLabel : 'Semua unit'}</span></button>
          {!studio && <div className="naraRouting">
            <button type="button" onClick={() => { setShowRooms(false); setRouteOpen(value => !value) }} aria-expanded={routeOpen}>
              {provider ? 'Prioritas: ' + NARA_PROVIDERS.find(item => item.id === provider)?.label : 'Auto-Router (5 API)'}
            </button>
            {routeOpen && <div className="naraRoutingPopover" role="group" aria-label="Prioritas API" onKeyDown={event => { if (event.key === 'Escape') { setRouteOpen(false); event.currentTarget.previousElementSibling instanceof HTMLElement && event.currentTarget.previousElementSibling.focus() } }}>
              <button type="button" aria-pressed={!provider} onClick={() => { setProvider(''); setRouteOpen(false); inputRef.current?.focus() }}>Auto-Router (5 API)</button>
              {NARA_PROVIDERS.map(engine => <button type="button" key={engine.id} aria-pressed={provider === engine.id} disabled={engines !== null && !engines.includes(engine.id)} onClick={() => { setProvider(engine.id); setRouteOpen(false); inputRef.current?.focus() }}>
                <b>{engine.label}</b><small>{engines === null ? 'Status belum diketahui' : engines.includes(engine.id) ? 'Terkonfigurasi' : 'Tidak tersedia'}</small>
              </button>)}
              <small>Router beralih otomatis bila API prioritas gagal.</small>
            </div>}
          </div>}
          {!studio && !busy && route?.fallback && <span className="naraFailover">Auto-failover</span>}
        </>}
        <button type="submit" disabled={busy || distilling || !draft.trim()} aria-label="Kirim pertanyaan">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </button>
      </div>
    </form>
  </section>

  const fab = <button type="button" className={'tanyaFab' + (open ? ' on' : '')} title={assistantName} aria-label={open ? 'Tutup ' + assistantName : assistantName} aria-expanded={open} onClick={() => setOpen(v => !v)}>
    {open
      ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z" /><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" /></svg>}
    {!open && <span className="tanyaFabLabel">{assistantName}</span>}
  </button>

  if (embedded) return panel
  return mounted ? createPortal(<>{panel}{fab}</>, document.body) : null
}
