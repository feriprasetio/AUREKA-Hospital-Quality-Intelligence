'use client'

import { useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import TanyaAureka from '@/components/TanyaAureka'
import NaraAgentStage, { specialists } from '@/components/NaraAgentStage'
import type { NaraModuleSlug } from '@/lib/nara/modules'
import { NARA_FILE_ACCEPT } from '@/lib/nara/file-distiller'

const options = [
  { slug: 'mutu_indikator', title: 'Audit mutu', prompt: 'Ringkas profil lampiran untuk audit mutu. Sebutkan cakupan dan data yang masih diperlukan.' },
  { slug: 'ikp_keselamatan', title: 'Tinjau keselamatan pasien', prompt: 'Tinjau lampiran sebagai bahan evaluasi keselamatan pasien. Jelaskan batas agregat dan tindak lanjut yang perlu diverifikasi.' },
  { slug: 'riset_statistik', title: 'Ringkas statistik', prompt: 'Ringkas statistik yang tersedia dari lampiran dan jelaskan analisis lanjutan yang dapat dilakukan.' },
] as const

export default function NaraCompanion({ sb, open, onOpen, onClose, page, roomId, roomLabel, onStudio }: {
  sb: SupabaseClient; open: boolean; onOpen: () => void; onClose: () => void; page: string
  roomId: number | null; roomLabel: string; onStudio: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const dragDepth = useRef(0)
  const [dragging, setDragging] = useState(false)
  const [dropped, setDropped] = useState<File>()
  const [dropError, setDropError] = useState('')
  const [selection, setSelection] = useState<{ file: File; slug: NaraModuleSlug; prompt: string }>()
  const [sessionId, setSessionId] = useState<string>()
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const element = dialog.current
    if (open && element && !element.open) element.showModal()
    if (!open && element?.open) element.close()
  }, [open])

  useEffect(() => {
    const acceptsDrag = (event: DragEvent) =>
      event.dataTransfer?.types.includes('Files') && !(event.target instanceof Element && event.target.closest('input[type=file]'))
      && !document.querySelector('dialog[open]:not(.naraCompanionDialog), [role=dialog][aria-modal=true]')
    const enter = (event: DragEvent) => {
      if (!acceptsDrag(event)) return
      dragDepth.current++
      setDragging(true)
    }
    const leave = () => {
      dragDepth.current = Math.max(0, dragDepth.current - 1)
      if (!dragDepth.current) setDragging(false)
    }
    const over = (event: DragEvent) => {
      if (!acceptsDrag(event)) return
      event.preventDefault()
      if (event.dataTransfer) event.dataTransfer.dropEffect = busy ? 'none' : 'copy'
    }
    const drop = (event: DragEvent) => {
      dragDepth.current = 0
      setDragging(false)
      if (!acceptsDrag(event)) return
      event.preventDefault()
      if (busy) return
      const files = event.dataTransfer?.files
      const file = files?.[0]
      const accepted = Boolean(file && files?.length === 1 && NARA_FILE_ACCEPT.split(',').some(ext => file.name.toLowerCase().endsWith(ext)))
      setDropError(accepted ? '' : 'Pilih satu berkas CSV, TSV, TXT, JSON, XLSX, atau PDF.')
      setDropped(accepted ? file : undefined)
      onOpen()
    }
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragleave', leave)
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('dragover', over)
      window.removeEventListener('drop', drop)
    }
  }, [busy, onOpen])

  useEffect(() => {
    if (open && !sessionId) setSessionId(crypto.randomUUID().replaceAll('-', ''))
  }, [open, sessionId])

  return <>
    {dragging && <div className="naraGlobalDrop" aria-hidden="true"><strong>{busy ? 'NARA sedang memproses pertanyaan' : 'Lepas berkas untuk memilih analisis NARA'}</strong></div>}
    <dialog ref={dialog} className="naraWorkspace naraCompanionDialog" aria-label="NARA Companion"
      onCancel={event => { if (busy) event.preventDefault() }}
      onClose={() => { setDropped(undefined); setDropError(''); onClose() }}>
      <header className="naraCompanionHeader">
        <div><strong>NARA Companion</strong><small>{page} · {roomLabel}</small></div>
        <button type="button" disabled={busy} onClick={onStudio}>Buka Clinical Studio</button>
        <button type="button" disabled={busy} onClick={onClose} aria-label="Tutup NARA Companion">×</button>
      </header>
      {dropError && <p role="alert">{dropError}</p>}
      {dropped && <section className="naraDropChoices" aria-label="Analisis cepat">
        <strong>{dropped.name}</strong>
        {options.map(option => <button key={option.slug} type="button" onClick={() => {
          setSelection({ file: dropped, slug: option.slug, prompt: option.prompt })
          setDropped(undefined)
        }}>{option.title}</button>)}
        <button type="button" onClick={() => setDropped(undefined)}>Batal</button>
      </section>}
      {sessionId && <NaraAgentStage>
        <TanyaAureka sb={sb} page={page} embedded assistantName="NARA" storageScope={'nara:' + sessionId}
          stage={{ title: 'Tanya NARA', starters: specialists, engines: null, onBusyChange: setBusy, roomId, roomLabel, openIcdReview: onStudio, compact: true }}
          incomingAttachment={selection} onAttachmentConsumed={() => setSelection(undefined)}/>
      </NaraAgentStage>}
    </dialog>
  </>
}
