'use client'

import { useMemo, useState, type ChangeEvent } from 'react'
import { MAX_LOCAL_FILE_BYTES } from '@/lib/aureka/local-documents'
import { useLatestWorkspaceRequest } from '@/lib/ui/use-latest-workspace-request'
import {
  analyzeClinicalPathwayText,
  type ClinicalTextMiningItem,
  type ClinicalTextMiningSuggestion,
} from '@/lib/clinical-pathway/text-mining'

type Props = {
  items: ClinicalTextMiningItem[]
  days: string[]
  admissionDate?: string
  disabled?: boolean
  onAccept: (suggestion: ClinicalTextMiningSuggestion, day: string) => void
}

function suggestionKey(row: ClinicalTextMiningSuggestion): string {
  return row.item_id + '|' + (row.day || row.day_candidate || 'undated')
}

function statusLabel(status: ClinicalTextMiningSuggestion['status']): string {
  if (status === 'completed') return 'Bukti pelaksanaan'
  if (status === 'planned') return 'Masih rencana'
  if (status === 'negated') return 'Negasi / berlawanan'
  return 'Perlu verifikasi'
}

function statusClass(status: ClinicalTextMiningSuggestion['status']): string {
  if (status === 'completed') return 'completed'
  if (status === 'planned') return 'planned'
  if (status === 'negated') return 'negated'
  return 'uncertain'
}

export default function ClinicalPathwayTextMiningPanel({ items, days, admissionDate, disabled = false, onAccept }: Props) {
  const [soap, setSoap] = useState('')
  const [result, setResult] = useState<ReturnType<typeof analyzeClinicalPathwayText> | null>(null)
  const [dayChoices, setDayChoices] = useState<Record<string, string>>({})
  const [accepted, setAccepted] = useState<Record<string, boolean>>({})
  const [filter, setFilter] = useState<'all' | 'completed' | 'planned' | 'negated' | 'uncertain'>('all')
  const [analyzing, setAnalyzing] = useState(false)
  const [importingPdf, setImportingPdf] = useState(false)
  const [pdfSource, setPdfSource] = useState<{ pages: number | null } | null>(null)
  const [pdfError, setPdfError] = useState('')
  const [pdfReviewed, setPdfReviewed] = useState(false)
  const beginPdfRequest = useLatestWorkspaceRequest(String(disabled))

  const filtered = useMemo(() => {
    if (!result) return []
    return result.suggestions.filter((row) => filter === 'all' || row.status === filter)
  }, [filter, result])

  function resetSuggestions() {
    setResult(null)
    setDayChoices({})
    setAccepted({})
    setFilter('all')
  }

  async function importSoapPdf(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file || disabled || importingPdf) return
    const isCurrent = beginPdfRequest()
    if (!isCurrent) return
    setPdfError('')
    if (!/\.pdf$/i.test(file.name)) {
      setPdfError('Pilih dokumen PDF.')
      return
    }
    if (!file.size || file.size > MAX_LOCAL_FILE_BYTES) {
      setPdfError('Ukuran PDF harus lebih dari 0 dan maksimal 15 MB.')
      return
    }
    setImportingPdf(true)
    try {
      const { readLocalDocument } = await import('@/lib/aureka/local-documents')
      const parsed = await readLocalDocument(file, { requireCompletePdfText: true })
      if (!isCurrent()) return
      if (parsed.status !== 'completed' || !parsed.extractedText.trim()) {
        setPdfError('PDF tidak memiliki teks digital. Gunakan PDF yang dapat disalin atau tempel SOAP secara manual.')
        return
      }
      setSoap(parsed.extractedText)
      setPdfSource({ pages: parsed.pageCount })
      setPdfReviewed(false)
      resetSuggestions()
    } catch (error: unknown) {
      if (!isCurrent()) return
      const message = error instanceof Error ? error.message : ''
      setPdfError(/^(Halaman |Teks PDF |PDF terlalu panjang|Isi file tidak sesuai|Ukuran file)/.test(message)
        ? message : 'PDF tidak dapat dibaca. Pastikan file tidak rusak atau terkunci, lalu coba kembali.')
    } finally {
      if (isCurrent()) setImportingPdf(false)
    }
  }

  function analyze() {
    if (disabled || importingPdf || (pdfSource && !pdfReviewed) || !soap.trim() || !items.length) return
    setAnalyzing(true)
    try {
      const next = analyzeClinicalPathwayText({ text: soap, items, admissionDate, days })
      setResult(next)
      setDayChoices({})
      setAccepted({})
      setFilter('all')
    } finally {
      setAnalyzing(false)
    }
  }

  function accept(row: ClinicalTextMiningSuggestion, day: string) {
    if (disabled || importingPdf || (pdfSource && !pdfReviewed) || row.status !== 'completed' || !day || !days.includes(day)) return
    onAccept(row, day)
    setAccepted((current) => ({ ...current, [suggestionKey(row)]: true }))
  }

  function acceptAllDated() {
    if (!result || disabled || importingPdf || (pdfSource && !pdfReviewed)) return
    result.suggestions
      .filter((row) => row.status === 'completed' && !!row.day && !accepted[suggestionKey(row)])
      .forEach((row) => accept(row, row.day as string))
  }

  const acceptedCount = Object.values(accepted).filter(Boolean).length
  const acceptReadyCount = result?.suggestions.filter((row) => row.status === 'completed' && !!row.day && !accepted[suggestionKey(row)]).length || 0

  return <section className="cpGlass cpPanel cpTextMining">
    <div className="cpSectionHead">
      <div>
        <h4>Text Mining SOAP / CPPT · Auto-Ceklis berbasis bukti</h4>
        <p>Impor PDF SOAP/CPPT atau tempel catatan untuk menemukan bukti pelaksanaan item Clinical Pathway.</p>
      </div>
      <span className="cpBadge">Analisis lokal</span>
    </div>
    <div className="cpTextMiningWarning">
      Hasil analisis merupakan rekomendasi dokumentasi, bukan penetapan tindakan klinis. Hanya bukti berstatus “Bukti pelaksanaan” yang dapat diajukan untuk diceklis; setiap penerimaan tetap membutuhkan tindakan PIC.
    </div>
    <div className="cpField">
      <label htmlFor="cp-soap-pdf">Impor PDF SOAP / CPPT</label>
      <input id="cp-soap-pdf" type="file" accept=".pdf,application/pdf" onChange={importSoapPdf} disabled={disabled || importingPdf || analyzing} />
      <small className="cpTiny">PDF teks digital, maksimal 15 MB / 150 halaman. Impor mengganti isi kolom SOAP, bukan checklist audit. File diproses di perangkat dan tidak diunggah.</small>
      {importingPdf && <small role="status">Membaca PDF…</small>}
      {pdfError && <div role="alert" className="cpNotice error">{pdfError}</div>}
      {pdfSource && <div className="cpNotice info" role="status">PDF berhasil dibaca{pdfSource.pages != null ? ' · ' + pdfSource.pages + ' halaman' : ''}. Periksa hasil ekstraksi di bawah.</div>}
    </div>
    <div className="cpField">
      <label htmlFor="cp-soap-text">SOAP / CPPT / resume medis</label>
      <textarea
        id="cp-soap-text"
        className="cpTextMiningInput"
        value={soap}
        onChange={(event) => { setSoap(event.target.value); setPdfReviewed(false); resetSuggestions() }}
        placeholder={'Tempel catatan pasien di sini. Pertahankan tanggal atau hari pada setiap catatan, misalnya:\\n10 November 2026, 09:15\\nS: ...\\nO: ...\\nA: ...\\nP: ...'}
        rows={8}
        disabled={disabled || importingPdf}
      />
      <small className="cpTiny">{soap.length.toLocaleString('id-ID')} karakter · Isi SOAP tidak disimpan otomatis ke audit.</small>
    </div>
    {pdfSource && <label className="cpChoiceToggle" style={{ whiteSpace: 'normal' }}>
      <input type="checkbox" checked={pdfReviewed} disabled={disabled || importingPdf} onChange={(event) => { setPdfReviewed(event.target.checked); if (!event.target.checked) resetSuggestions() }} />
      Saya telah mencocokkan identitas pasien, episode perawatan, tanggal, dan isi teks dengan PDF sumber.
    </label>}
    <div className="cpActions cpTextMiningActions">
      <button type="button" className="cpBtn primary" onClick={analyze} disabled={disabled || analyzing || importingPdf || !!(pdfSource && !pdfReviewed) || !soap.trim()}>
        {analyzing ? 'Menganalisis…' : '⚙ Analisis & Auto-Ceklis'}
      </button>
      <button type="button" className="cpBtn" onClick={() => { setSoap(''); setPdfSource(null); setPdfReviewed(false); setPdfError(''); resetSuggestions() }} disabled={importingPdf || !soap}>
        Bersihkan teks
      </button>
      {result && <button type="button" className="cpBtn" onClick={acceptAllDated} disabled={disabled || importingPdf || !!(pdfSource && !pdfReviewed) || acceptReadyCount === 0}>
        Terima semua bukti bertanggal ({acceptReadyCount})
      </button>}
    </div>

    {result && <>
      <div className="cpTextMiningStats">
        <div><small>Item dianalisis</small><strong>{result.total_items}</strong></div>
        <div><small>Item terdeteksi</small><strong>{result.matched_items}</strong></div>
        <div><small>Bukti positif</small><strong className="ok">{result.completed_count}</strong></div>
        <div><small>Rencana</small><strong className="warn">{result.planned_count}</strong></div>
        <div><small>Negasi</small><strong className="bad">{result.negated_count}</strong></div>
        <div><small>Perlu verifikasi</small><strong>{result.uncertain_count}</strong></div>
        <div><small>Tidak ditemukan</small><strong>{result.missing_count}</strong></div>
        <div><small>Tanpa hari/tanggal</small><strong>{result.undated_count}</strong></div>
      </div>
      <div className="cpTextMiningFilters">
        {(['all', 'completed', 'planned', 'negated', 'uncertain'] as const).map((value) => <button type="button" key={value} className={'cpTextMiningFilter ' + (filter === value ? 'active' : '')} onClick={() => setFilter(value)}>
          {value === 'all' ? 'Semua temuan' : statusLabel(value)}
        </button>)}
      </div>
      <div className="cpTextMiningResults">
        {filtered.length === 0 ? <div className="cpEmpty">Tidak ada hasil pada kategori ini.</div> : filtered.map((row) => {
          const key = suggestionKey(row)
          const dayValue = row.day || dayChoices[key] || ''
          const done = !!accepted[key]
          return <article key={key} className="cpTextMiningResult">
            <div className="cpTextMiningResultHead">
              <div>
                <div className="cpItemLabel">{row.label}</div>
                <div className="cpTiny">{row.profession || 'Profesi belum ditentukan'}{row.stage ? ' · ' + row.stage : ''} · Keyakinan pencocokan {Math.round(row.confidence * 100)}%</div>
              </div>
              <span className={'cpTextMiningBadge ' + statusClass(row.status)}>{statusLabel(row.status)}</span>
            </div>
            <blockquote className="cpTextMiningEvidence">“{row.evidence}”</blockquote>
            <div className="cpTiny">{row.reason}</div>
            <div className="cpTextMiningResultFoot">
              <span className="cpTiny">{row.date ? 'Tanggal: ' + row.date : row.day_candidate ? 'Kandidat hari: H' + row.day_candidate : 'Tanggal / hari belum dapat ditentukan'}</span>
              {row.status === 'completed' && !row.day && <select className="cpInput cpTextMiningDay" value={dayChoices[key] || ''} onChange={(event) => setDayChoices((current) => ({ ...current, [key]: event.target.value }))} disabled={disabled || done} aria-label={'Pilih hari untuk ' + row.label}>
                <option value="">Tentukan hari…</option>
                {days.map((day) => <option value={day} key={day}>Hari {day}</option>)}
              </select>}
              {row.day && <span className="cpTextMiningDayTag">Hari {row.day}</span>}
              {row.status === 'completed' && <button type="button" className="cpBtn cpTextMiningAccept" disabled={disabled || importingPdf || !!(pdfSource && !pdfReviewed) || done || !dayValue || !days.includes(dayValue)} onClick={() => accept(row, dayValue)}>
                {done ? '✓ Diterima PIC' : 'Terima & ceklis'}
              </button>}
              {row.status !== 'completed' && <span className="cpTextMiningManual">Tidak otomatis diceklis</span>}
            </div>
          </article>
        })}
      </div>
      <div className="cpTextMiningFooter">
        <span>{acceptedCount} saran diterima pada checklist. Temuan lain tetap hanya sebagai bahan telaah.</span>
        <span>Item yang tidak ditemukan tidak otomatis dianggap tidak dilakukan atau N/A.</span>
      </div>
    </>}
  </section>
}
