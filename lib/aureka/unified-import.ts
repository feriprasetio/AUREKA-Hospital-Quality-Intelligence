/** Shared workbook preflight and verified transaction receipt. No file contents leave the browser here. */
export function assertWorkbookBytes(bytes: ArrayBuffer): ArrayBuffer {
  const h = new Uint8Array(bytes, 0, Math.min(4, bytes.byteLength))
  if (h.length !== 4 || h[0] !== 0x50 || h[1] !== 0x4b || h[2] !== 3 || h[3] !== 4)
    throw new Error('File bukan workbook XLSX yang valid. Simpan ulang sebagai .xlsx; jangan hanya mengganti ekstensi.')
  return bytes
}
export async function readImportWorkbookBytes(file: Blob): Promise<ArrayBuffer> {
  return assertWorkbookBytes(await file.arrayBuffer())
}
export async function importFileSha256(file: Blob): Promise<string> {
  const bytes=await readImportWorkbookBytes(file)
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('')
}
export type AtomicImportReceipt = { batch_id:string; written:number; inserted:number; updated:number; unchanged:number; replayed:boolean }
export function parseAtomicImportReceipt(value: unknown, expected:number):AtomicImportReceipt {
  if (!value || typeof value!=='object') throw new Error('Server belum mengembalikan bukti commit. Periksa riwayat impor sebelum mengulangi.')
  const r=value as Record<string,unknown>
  const valid=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0
  if (typeof r.batch_id!=='string'||!/^[0-9a-f-]{36}$/i.test(r.batch_id)||!valid(r.written)||!valid(r.inserted)||!valid(r.updated)||!valid(r.unchanged)||r.written!==expected||r.inserted+r.updated+r.unchanged!==expected||typeof r.replayed!=='boolean')
    throw new Error('Bukti commit tidak sesuai jumlah pratinjau. Periksa riwayat impor.')
  return {batch_id:r.batch_id,written:r.written,inserted:r.inserted,updated:r.updated,unchanged:r.unchanged,replayed:r.replayed}
}
