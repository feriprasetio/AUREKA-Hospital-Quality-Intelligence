export const MIN_ATTACHMENT_ROWS = 5
export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024
export const MAX_ATTACHMENT_ROWS = 50_000
export const MAX_ATTACHMENT_COLUMNS = 256
export const ATTACHMENT_METRICS = ['target', 'capaian', 'persentase', 'kepatuhan'] as const
export type AttachmentMetric = typeof ATTACHMENT_METRICS[number]

export type AttachmentSummary = {
  rowCount: number
  columnCount: number
  document?: { format: "pdf" | "xlsx" | "txt" | "json"; pages?: number }
  metrics: { metric: AttachmentMetric; count: number; average: number }[]
}

export function readAttachmentSummary(value: unknown): AttachmentSummary | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const document = (value as Partial<AttachmentSummary>).document
  if (document !== undefined) {
    if (!document || !["pdf", "xlsx", "txt", "json"].includes(document.format)
      || (document.pages !== undefined && (document.format !== "pdf" || !Number.isInteger(document.pages)
        || document.pages < 1 || document.pages > 150))) return null
    return { rowCount: 0, columnCount: 0, metrics: [], document: {
      format: document.format, ...(document.pages === undefined ? {} : { pages: document.pages }),
    } }
  }

  const { rowCount, columnCount, metrics } = value as Partial<AttachmentSummary>
  if (typeof rowCount !== 'number' || !Number.isInteger(rowCount) || rowCount < MIN_ATTACHMENT_ROWS || rowCount > MAX_ATTACHMENT_ROWS
    || typeof columnCount !== 'number' || !Number.isInteger(columnCount) || columnCount < 1 || columnCount > MAX_ATTACHMENT_COLUMNS
    || !Array.isArray(metrics) || metrics.length > Math.min(columnCount, ATTACHMENT_METRICS.length)) return null

  const sanitized: AttachmentSummary['metrics'] = []
  for (const entry of metrics) {
    if (!entry || typeof entry !== 'object') return null
    const { metric, count, average } = entry
    if (!ATTACHMENT_METRICS.some(name => name === metric) || sanitized.some(item => item.metric === metric)
      || !Number.isInteger(count) || count < MIN_ATTACHMENT_ROWS || count > rowCount
      || !Number.isFinite(average) || average < 0 || average > 100) return null
    sanitized.push({ metric, count, average: Math.round(average * 100) / 100 })
  }
  return { rowCount, columnCount, metrics: sanitized }
}
