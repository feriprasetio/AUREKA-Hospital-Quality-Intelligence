// Shared request contract; identical copies keep each Edge Function self-contained.
export type JsonObjectResult =
  | { ok: true; value: Record<string, unknown> }
  | { ok: false; status: 400 | 413 }

export async function readBoundedJsonObject(request: Request, maxBytes: number): Promise<JsonObjectResult> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) throw new RangeError('Invalid JSON byte limit')
  const declared = request.headers.get('content-length')
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > maxBytes)) {
    return { ok: false, status: /^\d+$/.test(declared) ? 413 : 400 }
  }
  if (!request.body) return { ok: false, status: 400 }
  const reader = request.body.getReader()
  const bytes = new Uint8Array(maxBytes)
  let length = 0
  let completed = false
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) { completed = true; break }
      if (value.byteLength > maxBytes - length) return { ok: false, status: 413 }
      bytes.set(value, length)
      length += value.byteLength
    }
    const parsed: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length)))
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return { ok: false, status: 400 }
    return { ok: true, value: parsed as Record<string, unknown> }
  } catch {
    return { ok: false, status: 400 }
  } finally {
    if (!completed) void reader.cancel().catch(() => undefined)
    reader.releaseLock()
  }
}
