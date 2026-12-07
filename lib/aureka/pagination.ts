export type PageResponse<T> = {
  data: T[] | null
  error: unknown | null
}

export type PageReader<T> = (from: number, to: number) => PromiseLike<PageResponse<T>>

/**
 * Reads a complete, deterministically ordered Supabase query in bounded pages.
 * The caller must add stable order clauses before applying range(from, to).
 */
export async function readAllPages<T>(readPage: PageReader<T>, pageSize = 500): Promise<T[]> {
  if (!Number.isSafeInteger(pageSize) || pageSize < 1) {
    throw new RangeError('pageSize harus berupa bilangan bulat positif.')
  }

  const rows: T[] = []
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await readPage(from, from + pageSize - 1)
    if (error) throw error

    const batch = data ?? []
    if (!Array.isArray(batch)) {
      throw new TypeError('Hasil query berpaginasi bukan berupa array.')
    }

    rows.push(...batch)
    if (batch.length < pageSize) return rows
  }
}

/** Read at most a fixed number of rows and distinguish an exact fit from a truncated result. */
export async function readPagesWithLimit<T>(
  readPage: PageReader<T>,
  limit: number,
  pageSize = 500,
): Promise<{ rows: T[]; capped: boolean }> {
  if (!Number.isSafeInteger(limit) || limit < 1 || !Number.isSafeInteger(pageSize) || pageSize < 1) {
    throw new RangeError('Batas data dan ukuran halaman harus berupa bilangan bulat positif.')
  }

  const rows: T[] = []
  for (let from = 0; from < limit; from += pageSize) {
    const count = Math.min(pageSize, limit - from)
    const { data, error } = await readPage(from, from + count - 1)
    if (error) throw error
    rows.push(...(data ?? []))
    if ((data?.length ?? 0) < count) return { rows, capped: false }
  }

  const { data, error } = await readPage(limit, limit)
  if (error) throw error
  return { rows, capped: !!data?.length }
}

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
): Promise<T[]> {
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 1000) throw new RangeError('Ukuran halaman cursor tidak valid.')
  const rows: T[] = []
  const seen = new Set<string>()
  let cursor: CreatedCursor | null = null
  for (;;) {
    signal?.throwIfAborted()
    const { data, error } = await readPage(cursor, pageSize)
    signal?.throwIfAborted()
    if (error) throw error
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
