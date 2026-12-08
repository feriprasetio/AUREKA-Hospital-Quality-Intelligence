'use client'

import { useMemo, useState } from 'react'
import type { TanyaMessage } from '@/components/TanyaAureka'
import { naraVisualTable, readNaraTables, type NaraTable } from '@/lib/nara-artifacts'
import { buildCsvTable, downloadCsv } from '@/lib/aureka/csv-export'

export default function NaraArtifactPanel({ messages, selection }: { messages: TanyaMessage[]; selection?: { index: number } }) {
  const artifact = useMemo(() => {
    const indices = messages.map((_, index) => index).reverse()
    if (selection) indices.unshift(selection.index)
    for (const index of indices) {
      const message = messages[index]
      if (!message || message.role !== 'model' || message.error) continue
      const { summary, tables } = readNaraTables(message.text)
      if (message.visual) tables.push(naraVisualTable(message.visual))
      if (tables.length) return { summary: summary || message.visual?.interpretation, tables, message }
    }
  }, [messages, selection])
  const [closed, setClosed] = useState<{ message: TanyaMessage; selection?: { index: number } }>()
  if (!artifact) return null
  if (closed?.message === artifact.message && closed.selection === selection) return <button className="naraArtifactReopen" type="button" onClick={() => setClosed(undefined)}>Buka artefak</button>
  return <ArtifactContent key={messages.indexOf(artifact.message)} artifact={artifact} onClose={() => setClosed({ message: artifact.message, selection })}/>
}

function ArtifactContent({ artifact, onClose }: {
  artifact: { summary?: string; tables: NaraTable[] }; onClose: () => void
}) {
  const [view, setView] = useState<'table' | 'summary'>('table')
  const [index, setIndex] = useState(0)
  const [notice, setNotice] = useState('')
  const table = artifact.tables[index]
  const csv = () => buildCsvTable(table.columns, table.rows)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(view === 'table' ? csv().replace(/^\uFEFF/, '') : artifact.summary || '')
      setNotice('Disalin.')
    } catch {
      setNotice('Tidak dapat menyalin. Pilih teks atau unduh CSV.')
    }
  }
  return <aside className="naraArtifacts" aria-label="Artefak jawaban" onKeyDown={event => { if (event.key === 'Escape') onClose() }}>
    <header><h3>Artefak jawaban</h3><button type="button" onClick={onClose} aria-label="Tutup artefak">×</button></header>
    <div className="naraArtifactTabs" role="group" aria-label="Tampilan artefak">
      <button type="button" aria-pressed={view === 'table'} onClick={() => { setView('table'); setNotice('') }}>Tabel</button>
      <button type="button" aria-pressed={view === 'summary'} onClick={() => { setView('summary'); setNotice('') }}>Ringkasan</button>
    </div>
    {artifact.tables.length > 1 && view === 'table' && <select aria-label="Pilih tabel" value={index} onChange={event => { setIndex(Number(event.target.value)); setNotice('') }}>
      {artifact.tables.map((_, i) => <option key={i} value={i}>Tabel {i + 1}</option>)}
    </select>}
    {view === 'table' ? <div className="naraArtifactScroll" role="region" tabIndex={0} aria-label="Data tabel">
      <table><thead><tr>{table.columns.map((cell, i) => <th key={i} scope="col">{cell}</th>)}</tr></thead>
        <tbody>{table.rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell || '-'}</td>)}</tr>)}</tbody>
      </table>
    </div> : <p className="naraArtifactSummary">{artifact.summary || 'Jawaban hanya berisi tabel.'}</p>}
    <footer>
      <button type="button" disabled={view === 'summary' && !artifact.summary} onClick={() => void copy()}>Salin</button>
      <button type="button" onClick={() => downloadCsv('nara-artefak-' + (index + 1), csv())}>Unduh CSV</button>
      <span role="status">{notice}</span>
    </footer>
  </aside>
}
