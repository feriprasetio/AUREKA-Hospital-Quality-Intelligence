import { normalizeExactHeader, parseDelimited } from './aureka/excel-paste.ts'
import { ATTACHMENT_METRICS, MAX_ATTACHMENT_BYTES, MAX_ATTACHMENT_COLUMNS, MAX_ATTACHMENT_ROWS, MIN_ATTACHMENT_ROWS, type AttachmentSummary } from '../supabase/functions/aureka-tanya/attachment-summary.ts'

export interface DistilledAttachment {
  fileName: string
  fileHash: string
  mimeType: string
  originalBytes: number
  rowCount: number
  columns: string[]
  distilledContext: string
  estimatedRawTokens: number
  distilledTokens: number
  summary: AttachmentSummary
}

const estimateTokens = (text: string) => Math.ceil(text.length / 3.8)

function delimiterFor(text: string, tsv: boolean) {
  if (tsv) return '\t'
  const candidates = new Map([['\t', 0], [';', 0], [',', 0]])
  let quoted = false
  for (const character of text) {
    if (character === '"') quoted = !quoted
    if (quoted) continue
    if (character === '\n' || character === '\r') break
    if (candidates.has(character)) candidates.set(character, candidates.get(character)! + 1)
  }
  return [...candidates].sort((a, b) => b[1] - a[1])[0][0]
}

export async function distillFileForAgent(file: File): Promise<DistilledAttachment> {
  const extension = file.name.toLowerCase().split('.').pop()
  if (extension !== 'csv' && extension !== 'tsv' && extension !== 'txt') {
    throw new Error('Pilih berkas CSV, TSV, atau TXT yang berisi tabel.')
  }
  if (!file.size || file.size > MAX_ATTACHMENT_BYTES) throw new Error('Ukuran berkas harus antara 1 byte dan 1 MiB.')
  const buffer = await file.arrayBuffer()
  const rawText = new TextDecoder('utf-8', { fatal: true }).decode(buffer)
  if (rawText.includes('\0')) throw new Error('Berkas harus berupa teks UTF-8.')
  const text = rawText.replace(/^(?:[ ]*\r?\n)+/, '')
  const delimiter = delimiterFor(text, extension === 'tsv')
  const [headers, ...rows] = parseDelimited(text, delimiter)
  if (extension === 'txt' && (headers?.length ?? 0) < 2) throw new Error('TXT harus berisi tabel dengan header dan pemisah kolom.')
  if (!headers?.length || headers.length > MAX_ATTACHMENT_COLUMNS || rows.length > MAX_ATTACHMENT_ROWS
    || headers.some(header => !header.trim()) || rows.some(row => row.length !== headers.length)) {
    throw new Error('Periksa header dan jumlah kolom. Setiap baris harus mengikuti susunan header.')
  }
  if (rows.length < MIN_ATTACHMENT_ROWS) throw new Error('Ringkasan memerlukan minimal lima baris data.')

  const columns = headers.map(header => header.trim())
  const normalized = columns.map(normalizeExactHeader)
  const metrics: AttachmentSummary['metrics'] = []
  for (const metric of ATTACHMENT_METRICS) {
    const index = normalized.indexOf(metric)
    if (index < 0 || index !== normalized.lastIndexOf(metric)) continue
    let count = 0
    let sum = 0
    for (const row of rows) {
      const cell = row[index].trim()
      if (!/^\d{1,3}(?:[.,]\d+)?\s*%$/.test(cell)) continue
      const percent = Number(cell.replace(/\s*%$/, '').replace(',', '.'))
      if (percent > 100) continue
      sum += percent
      count++
    }
    if (count >= MIN_ATTACHMENT_ROWS) metrics.push({ metric, count, average: Math.round(sum / count * 100) / 100 })
  }

  const summary = { rowCount: rows.length, columnCount: columns.length, metrics }
  const distilledContext = JSON.stringify(summary)
  const hash = await crypto.subtle.digest('SHA-256', buffer)
  return {
    fileName: file.name,
    fileHash: Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join(''),
    mimeType: file.type || (extension === 'tsv' ? 'text/tab-separated-values' : extension === 'csv' ? 'text/csv' : 'text/plain'),
    originalBytes: file.size,
    rowCount: rows.length,
    columns,
    distilledContext,
    estimatedRawTokens: estimateTokens(rawText),
    distilledTokens: estimateTokens(distilledContext),
    summary,
  }
}
