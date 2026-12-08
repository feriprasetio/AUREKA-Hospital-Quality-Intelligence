import { normalizeExactHeader, parseDelimited } from '../aureka/excel-paste.ts'
import { ATTACHMENT_METRICS, MAX_ATTACHMENT_BYTES, MAX_ATTACHMENT_COLUMNS, MAX_ATTACHMENT_ROWS, MIN_ATTACHMENT_ROWS, type AttachmentSummary } from '../../supabase/functions/aureka-tanya/attachment-summary.ts'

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
  samples: string[][]
  summary: AttachmentSummary
}

export const NARA_FILE_ACCEPT = '.csv,.tsv,.txt,.json,.xlsx,.pdf'
const MIME = {
  csv: 'text/csv', tsv: 'text/tab-separated-values', txt: 'text/plain', json: 'application/json',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pdf: 'application/pdf',
} as const
type Format = keyof typeof MIME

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
  if (!extension || !Object.hasOwn(MIME, extension)) throw new Error('Pilih CSV, TSV, TXT, JSON, XLSX, atau PDF.')
  const format = extension as Format
  if (!file.size || file.size > MAX_ATTACHMENT_BYTES) throw new Error('Ukuran berkas harus antara 1 byte dan 5 MiB.')

  if (format === 'pdf' || format === 'xlsx') {
    const { readLocalDocument } = await import('../aureka/local-documents.ts')
    const document = await readLocalDocument(file)
    return buildAttachment(file, format, document.sha256, document.extractedText, [], [], {
      rowCount: 0, columnCount: 0, metrics: [],
      document: { format, ...(document.pageCount === null ? {} : { pages: document.pageCount }) },
    })
  }

  const buffer = await file.arrayBuffer()
  const rawText = new TextDecoder('utf-8', { fatal: true }).decode(buffer)
  if (rawText.includes('\0')) throw new Error('Berkas harus berupa teks UTF-8.')
  const hash = await crypto.subtle.digest('SHA-256', buffer)
  const fileHash = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')
  const text = rawText.replace(/^(?:[ ]*\r?\n)+/, '')
  let matrix: string[][]
  if (format === 'json') {
    const parsed: unknown = JSON.parse(text)
    if (!parsed || typeof parsed !== 'object') throw new Error('JSON harus berisi objek atau array.')
    const records = Array.isArray(parsed) ? parsed : [parsed]
    if (records.length > MAX_ATTACHMENT_ROWS) throw new Error('Terlalu banyak baris dalam lampiran.')
    if (!records.length || !records.every(row => row && typeof row === 'object' && !Array.isArray(row))) {
      return buildAttachment(file, format, fileHash, rawText, [], [], { rowCount: 0, columnCount: 0, metrics: [], document: { format } })
    }
    const keys = new Set<string>()
    for (const row of records) for (const key of Object.keys(row)) {
      keys.add(key)
      if (keys.size > MAX_ATTACHMENT_COLUMNS) throw new Error('Terlalu banyak kolom dalam lampiran.')
    }
    const headers = [...keys]
    matrix = [headers, ...records.map(row => headers.map(key => {
      const value: unknown = Object.hasOwn(row, key) ? row[key] : undefined
      return typeof value === 'string' || typeof value === 'number' ? String(value) : ''
    }))]
  } else {
    matrix = parseDelimited(text, delimiterFor(text, format === 'tsv'))
  }
  const [headers, ...rows] = matrix
  if ((format === 'txt' || format === 'json') && ((headers?.length ?? 0) < 2 || rows.length < MIN_ATTACHMENT_ROWS)) {
    return buildAttachment(file, format, fileHash, rawText, [], [], { rowCount: 0, columnCount: 0, metrics: [], document: { format } })
  }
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

  const samples = [...rows.slice(0, 3), ...rows.slice(Math.max(3, rows.length - 3))]
    .map(row => row.slice(0, 10).map(cell => cell.slice(0, 120)))
  return buildAttachment(file, format, fileHash, rawText, columns, samples, {
    rowCount: rows.length, columnCount: columns.length, metrics,
  })
}

function buildAttachment(file: File, format: Format, fileHash: string, rawText: string, columns: string[],
  samples: string[][], summary: AttachmentSummary): DistilledAttachment {
  const distilledContext = JSON.stringify(summary)
  return {
    fileName: file.name, fileHash, mimeType: MIME[format], originalBytes: file.size,
    rowCount: summary.rowCount, columns, samples, distilledContext, summary,
    estimatedRawTokens: estimateTokens(rawText), distilledTokens: estimateTokens(distilledContext),
  }
}
