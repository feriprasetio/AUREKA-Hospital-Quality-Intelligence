import type { PageResponse } from './pagination'

/** Seek through an ordered created_at / UUID result without deep OFFSET.
 * Preserve the database's exact timestamp string (including sub-millisecond precision).
 * This is a complete read, not a transaction-wide snapshot; concurrent edits can still change results.
 */
export type CreatedCursor = { created_at: string; id: string }
const timestampPattern = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}(?::?\d{2})?)$/
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function createdCursorFilter(cursor: CreatedCursor, idAscending = true): string {
  if (!timestampPattern.test(cursor.created_at) || !uuidPattern.test(cursor.id)) {
    throw new TypeError('Cursor pembacaan database tidak valid.')
  }
  return `created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.${idAscending ? 'gt' : 'lt'}.${cursor.id})`
}

export async function readAllCreatedPages<T extends CreatedCursor>(
  readPage: (cursor: CreatedCursor | null, size: number) => PromiseLike<PageResponse<T>>,
  pageSize = 500,
  signal?: AbortSignal,
  smallerPageOnError?: (error: unknown, size: number) => number | undefined,
): Promise<T[]> {
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 1000) throw new RangeError('Ukuran halaman cursor tidak valid.')
  const rows: T[] = []
  const seen = new Set<string>()
  let cursor: CreatedCursor | null = null
  for (;;) {
    signal?.throwIfAborted()
    const { data, error } = await readPage(cursor, pageSize)
    signal?.throwIfAborted()
    if (error) {
      const nextSize = smallerPageOnError?.(error, pageSize)
      if (nextSize === undefined || !Number.isSafeInteger(nextSize) || nextSize < 1 || nextSize >= pageSize) throw error
      pageSize = nextSize
      continue
    }
    if (!Array.isArray(data) || data.length > pageSize) throw new TypeError('Halaman cursor tidak valid.')
    for (const row of data) {
      if (seen.has(row.id)) throw new Error('Halaman database berulang; muat ulang data.')
      seen.add(row.id)
      rows.push(row)
    }
    if (data.length < pageSize) return rows
    const last = data[data.length - 1]
    const next = { created_at: last.created_at, id: last.id }
    createdCursorFilter(next)
    cursor = next
  }
}
