'use client'
import QualityWorkbookPreviewControls, { useQualityWorkbookPreview } from '@/components/quality/QualityWorkbookPreviewControls'

import { useCallback, useMemo, useState } from 'react'
import { readImportWorkbookBytes, importFileSha256, parseAtomicImportReceipt, type AtomicImportReceipt } from '@/lib/aureka/unified-import'
import { createPortal } from 'react-dom'
import { useAccessibleDialog } from '@/components/layout/useAccessibleDialog'
import { aurekaSupabase } from '@/lib/aureka/supabase'
import type { SpmSourceSummary } from '@/lib/aureka/spm-engine'
import {
  prepareSpmExcelImport,
  type SpmImportPreview,
  type SpmImportProfile,
  type SpmPreparedMeasurement,
} from '@/lib/aureka/spm-excel-import'

type ExistingMeasurement = {
  indicator_id: string
  period_month: number
  room_id: number | null
}

type Props = {
  open: boolean
  year: number
  indicators: SpmImportProfile[]
  measurements: ExistingMeasurement[]
  sourceSummary: SpmSourceSummary | null
  onClose: () => void
  onImported: () => void | Promise<void>
}

type ImportResult = AtomicImportReceipt

const MAX_FILE_BYTES = 15 * 1024 * 1024
const MAX_ROWS = 5000
const MAX_COLUMNS = 120

const MONTH_NAMES = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des']

function cellValue(cell: any): unknown {
  const value = cell?.value
  if (value == null) return ''
  if (value instanceof Date) return value
  if (typeof value === 'object') {
    if ('result' in value && value.result != null) return value.result
    if (Array.isArray(value.richText)) return value.richText.map((part: any) => String(part?.text ?? '')).join('')
    if (typeof value.text === 'string') return value.text
    if (typeof value.hyperlink === 'string') return value.text ?? value.hyperlink
    return ''
  }
  return value
}

function measurementKey(indicatorId: string, month: number, roomId: number | null) {
  return indicatorId + ':' + month + ':' + (roomId ?? 'all')
}

function inputSummary(row: SpmPreparedMeasurement) {
  const v = row.input_json
  if (v.value != null) return 'Nilai ' + v.value
  if (v.score_mean != null) return 'Skor ' + v.score_mean + ' · n=' + v.respondents
  if (v.denominator != null) return 'N=' + v.numerator + ' · D=' + v.denominator
  return 'Numerator=' + v.numerator + ' · denominator tertaut'
}

export default function SpmExcelImportDialog({
  open, year, indicators, measurements, sourceSummary, onClose, onImported,
}: Props) {
  const [file, setFile] = useState<File | null>(null)
  const [parsing, setParsing] = useState(false)
  const [importing, setImporting] = useState(false)
  const [preview, setPreview] = useState<SpmImportPreview | null>(null)
  const previewRows = useMemo(() => preview?.rows ?? [], [preview])
  const previewConfig = useQualityWorkbookPreview(previewRows)
  const [error, setError] = useState('')
  const [result, setResult] = useState<ImportResult | null>(null)
  const [progress, setProgress] = useState('')
  const [reviewedWarnings,setReviewedWarnings]=useState(false)

  const existingKeys = useMemo(() => new Set(
    measurements.map(row => measurementKey(String(row.indicator_id), Number(row.period_month), row.room_id == null ? null : Number(row.room_id))),
  ), [measurements])

  const newCount = preview?.rows.filter(row => !existingKeys.has(measurementKey(row.indicator_id, row.period_month, row.room_id))).length ?? 0
  const updateCount = preview ? preview.rows.length - newCount : 0

  const reset = useCallback(() => {
    setFile(null)
    setPreview(null)
    setError('')
    setResult(null)
    setProgress('')
    setReviewedWarnings(false)
  }, [])

  const close = useCallback(() => {
    if (parsing || importing) return
    reset()
    onClose()
  }, [parsing, importing, reset, onClose])

  const importDialogRef = useAccessibleDialog<HTMLElement>({open,onClose:close,lockScroll:true})

  if (!open) return null

  const parseFile = async (selected: File) => {
    setFile(selected)
    setPreview(null)
    setResult(null)
    setError('')
    setProgress('')
    setReviewedWarnings(false)

    if (!/\.xlsx$/i.test(selected.name)) {
      setError('Pilih file .xlsx. Format .xls, .xlsm, dan .csv tidak diterima.')
      return
    }
    if (selected.size <= 0 || selected.size > MAX_FILE_BYTES) {
      setError('Ukuran workbook harus lebih dari 0 dan tidak melebihi 15 MB.')
      return
    }

    setParsing(true)
    try {
      const ExcelJSModule = await import('exceljs-hardened')
      const ExcelJS: any = (ExcelJSModule as any).default ?? ExcelJSModule
      const workbook = new ExcelJS.Workbook()
      await workbook.xlsx.load(await readImportWorkbookBytes(selected))
      const worksheet = workbook.getWorksheet('Logbook')
      if (!worksheet) throw new Error('Sheet "Logbook" tidak ditemukan. Workbook harus memiliki sheet Logbook.')
      if (worksheet.rowCount > MAX_ROWS) throw new Error('Sheet Logbook melebihi batas ' + MAX_ROWS + ' baris.')
      if (worksheet.columnCount > MAX_COLUMNS) throw new Error('Sheet Logbook melebihi batas ' + MAX_COLUMNS + ' kolom.')

      const grid: unknown[][] = []
      for (let rowNumber = 1; rowNumber <= worksheet.rowCount; rowNumber++) {
        const row = worksheet.getRow(rowNumber)
        const values: unknown[] = []
        for (let column = 1; column <= worksheet.columnCount; column++) {
          values.push(cellValue(row.getCell(column)))
        }
        grid.push(values)
      }

      const { data: roomRows, error: roomError } = await aurekaSupabase.from('master_rooms').select('id,name,code').eq('is_active', true)
      if (roomError) throw new Error('Master unit AUREKA tidak dapat dibaca untuk memetakan blok unit: ' + roomError.message)
      const prepared = prepareSpmExcelImport(grid, indicators, year, selected.name, (roomRows ?? []) as Array<{id:number;name:string;code:string}>)
      const profileById = new Map(indicators.map(profile => [profile.id, profile]))
      const eligibleRows = prepared.rows.filter(row => {
        const profile = profileById.get(row.indicator_id)
        if (profile?.source_mode !== 'quality_denominator_linked') return true
        const denominator = sourceSummary?.falls?.find(item => Number(item.month) === row.period_month)?.denominator
        if (denominator != null && denominator > 0 && row.input_json.numerator > denominator) {
          prepared.warnings.push(
            row.code + ' bulan ' + MONTH_NAMES[row.period_month - 1]
            + ': numerator ' + row.input_json.numerator
            + ' melebihi denominator Indikator Mutu ' + denominator
            + '; nilai ini dilewati agar hasil tidak berstatus tidak valid.',
          )
          return false
        }
        return true
      })
      prepared.rows = eligibleRows
      if (!prepared.rows.length) {
        throw new Error('Tidak ada nilai yang lolos pemeriksaan sumber. Periksa kecocokan tahun dan denominator Indikator Mutu.')
      }
      setPreview(prepared)
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String((cause as any)?.message ?? cause)
      setError(message || 'Workbook belum dapat dibaca. Periksa file dan struktur sheet Logbook.')
    } finally {
      setParsing(false)
    }
  }

  const saveImport = async () => {
    if (!preview?.rows.length || !file || importing || result || ((preview.warnings.length>0 || preview.ignored_unmatched_rows>0) && !reviewedWarnings)) return
    setImporting(true)
    setError('')
    setProgress('Memverifikasi file dan menyimpan seluruh transaksi…')
    try {
      const hash=await importFileSha256(file)
      const {data,error:saveError}=await aurekaSupabase.schema('aureka_quality').rpc('unified_spm_import',{
        p_year:year,p_file_sha256:hash,p_rows:preview.rows.map(row=>({
          indicator_id:row.indicator_id,room_id:row.room_id,period_month:row.period_month,input_json:row.input_json,notes:row.notes,
        })),
      })
      if(saveError)throw saveError
      const receipt=parseAtomicImportReceipt(data,preview.rows.length)
      setResult(receipt)
      setProgress(receipt.replayed?'File dan nilai yang sama sudah pernah diproses; tidak ditulis ulang.':'Commit selesai dan jumlah data terverifikasi.')
      try { await onImported() } catch { setProgress('Commit selesai. Muat ulang halaman untuk memperbarui tampilan.') }
    } catch(cause) {
      setError(String((cause as any)?.message ?? cause)+' Jika koneksi terputus, periksa Pusat Impor; pengulangan file dan payload identik tidak menulis ulang data.')
      setProgress('')
    } finally {setImporting(false)}
  }

  if (!open || typeof document === 'undefined') return null
  return createPortal(
    <div className="spmPortal" style={{display:'contents'}}><div className="spmWorkspace" style={{display:'contents'}}><div
      className="spmOverlay"
      role="presentation"
      onMouseDown={event => { if (event.target === event.currentTarget) close() }}
    >
      <section ref={importDialogRef} tabIndex={-1} className="spmDialog spmConfigDialog spmImportDialog" role="dialog" aria-modal="true" aria-labelledby="spm-import-title">
        <header>
          <div>
            <span>Impor data historis SPM · Tahun tujuan {year}</span>
            <h2 id="spm-import-title">Unggah workbook SPM (.xlsx)</h2>
            <small>File diproses dari sheet Logbook; data yang disimpan hanya nilai numerik bulanan yang berhasil dipetakan.</small>
          </div>
          <button type="button" onClick={close} aria-label="Tutup" disabled={parsing || importing}>×</button>
        </header>

        {!result && (
          <>
            <details className="spmImportInstructions">
              <summary>Format workbook Excel</summary>
              <p>Gunakan workbook dengan sheet <b>Logbook</b>, berisi blok kolom No., Indikator, Parameter, serta Januari–Desember. Sheet Report dan Dashboard hanya rekap dan tidak dijadikan sumber impor.</p>
              <p>Pastikan tahun tujuan sudah benar. Bulan kosong tetap kosong; nilai nol tetap terbaca.</p>
            </details>

            <label className="spmImportFile">
              <strong>Pilih workbook .xlsx</strong>
              <input
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                disabled={parsing || importing}
                onChange={event => {
                  const selected = event.target.files?.[0]
                  if (selected) void parseFile(selected)
                  event.currentTarget.value = ''
                }}
              />
              {file && <small>{file.name} · {(file.size / 1024 / 1024).toFixed(2)} MB</small>}
              <small>Maksimal 15 MB, 5.000 baris, dan 120 kolom.</small>
            </label>
          </>
        )}

        {parsing && <div className="spmNotice">Membaca workbook dan mencocokkan definisi indikator…</div>}
        {error && <div className="spmNotice warning" role="alert">{error}</div>}
        {progress && <div className="spmNotice">{progress}</div>}

        {preview && !result && (
          <>
            <div className="spmImportStats">
              <article><span>Nilai bulanan siap</span><strong>{preview.rows.length.toLocaleString('id-ID')}</strong></article>
              <article><span>Indikator cocok</span><strong>{preview.matched_indicators.length}</strong></article>
              <article><span>Data baru</span><strong>{newCount.toLocaleString('id-ID')}</strong></article>
              <article><span>Data diperbarui</span><strong>{updateCount.toLocaleString('id-ID')}</strong></article>
            </div>

            {(preview.linked_indicators_skipped > 0 || preview.ignored_unmatched_rows > 0 || preview.duplicate_rows_skipped > 0) && (
              <div className="spmImportNote">
                <strong>Catatan pemetaan</strong>
                <ul>
                  {preview.linked_indicators_skipped > 0 && <li>{preview.linked_indicators_skipped} baris indikator yang terhubung otomatis ke Indikator Mutu dilewati.</li>}
                  {preview.ignored_unmatched_rows > 0 && <li>{preview.ignored_unmatched_rows} baris atau blok yang tidak cocok dengan master SPM tidak diimpor.</li>}
                  {preview.duplicate_rows_skipped > 0 && <li>{preview.duplicate_rows_skipped} nilai duplikat dilewati; nilai pertama yang ditemukan dipakai.</li>}
                </ul>
              </div>
            )}

            {preview.warnings.length > 0 && (
              <details className="spmImportWarnings">
                <summary>Peringatan yang perlu ditinjau ({preview.warnings.length})</summary>
                <ul>{preview.warnings.map((warning,index) => <li key={index}>{warning}</li>)}</ul>
              </details>
            )}

            {(preview.warnings.length>0 || preview.ignored_unmatched_rows>0) && <label style={{display:'flex',gap:8,alignItems:'start'}}><input type="checkbox" checked={reviewedWarnings} onChange={e=>setReviewedWarnings(e.target.checked)}/><span>Saya telah memeriksa catatan sumber dan memahami bahwa hanya nilai yang lolos pratinjau akan diimpor.</span></label>}
            <div className="spmImportPreview">
              <div><strong>Pratinjau nilai</strong><span>Periksa nilai sumber sebelum menyimpan.</span></div>
              <div className="spmImportTableScroll">
                <QualityWorkbookPreviewControls config={previewConfig} title="Nilai indikator bulanan" />
                <table>
                  <thead><tr><th>Kode</th><th>Indikator / Unit</th><th>Bulan</th><th>Nilai sumber</th><th>Baris XLSX</th><th>Operasi</th></tr></thead>
                  <tbody>
                    {previewConfig.preview.map((row,index) => {
                      const monthName = MONTH_NAMES[row.period_month - 1]
                      const exists = existingKeys.has(measurementKey(row.indicator_id,row.period_month,row.room_id))
                      return <tr key={row.indicator_id + ':' + row.period_month + ':' + index}>
                        <td><code>{row.code}</code></td>
                        <td><span>{row.title}</span><small>{row.group_name}{row.room_name ? ' · ' + row.room_name : ' · Rekap kelompok'}</small></td>
                        <td>{monthName}</td>
                        <td>{inputSummary(row)}</td>
                        <td>{row.source_row}</td>
                        <td>{exists ? 'Perbarui' : 'Baru'}</td>
                      </tr>
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <p className="spmHelp">
              Seluruh nilai disimpan dalam satu transaksi untuk tahun {year}. Data yang telah divalidasi tidak dapat ditimpa. Nilai identik tidak ditulis ulang; perubahan yang sah berstatus Menunggu Verifikasi.
            </p>
          </>
        )}

        {result && (
          <div className="spmImportSuccess">
            <strong>Impor berhasil disimpan.</strong>
            <div><span>Total tersimpan</span><b>{result.written.toLocaleString('id-ID')}</b></div>
            <div><span>Data baru</span><b>{result.inserted.toLocaleString('id-ID')}</b></div>
            <div><span>Data diperbarui</span><b>{result.updated.toLocaleString('id-ID')}</b></div>
            <div><span>Nilai identik / tidak diubah</span><b>{result.unchanged.toLocaleString('id-ID')}</b></div>
            <small>Bukti transaksi: {result.batch_id}</small>
            <p>Nilai sudah dimuat ulang pada SPM tahun {year}. Status pengukuran hasil impor adalah Menunggu Verifikasi.</p>
          </div>
        )}

        <footer>
          <button type="button" className="spmSecondary" onClick={close} disabled={parsing || importing}>
            {result ? 'Tutup' : 'Batal'}
          </button>
          {!result && (
            <button type="button" className="spmPrimary" onClick={() => void saveImport()} disabled={!preview?.rows.length || parsing || importing || ((preview.warnings.length>0 || preview.ignored_unmatched_rows>0) && !reviewedWarnings)}>
              {importing ? 'Mengimpor…' : 'Impor & perbarui data'}
            </button>
          )}
        </footer>
      </section>
    </div></div></div>, document.body
  )
}