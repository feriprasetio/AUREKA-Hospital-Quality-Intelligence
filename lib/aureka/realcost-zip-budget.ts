// XLSX is a ZIP archive. Inspect its central directory before ExcelJS creates
// its in-memory workbook. This is a resource budget, not a replacement for the
// hardened decoder's ZIP/XML integrity checks.
const MAX_EXPANDED = 256 * 1024 * 1024
const MAX_ENTRY = 128 * 1024 * 1024
const MAX_ENTRIES = 4096

export function checkRealcostZipBudget(buffer: ArrayBuffer): void {
  const view = new DataView(buffer)
  const invalid = () => new Error('Struktur ZIP workbook tidak valid atau tidak didukung.')
  const tooLarge = () => new Error('Isi workbook setelah dekompresi terlalu besar. Kurangi worksheet atau jumlah baris pada salinan workbook.')
  let eocd = -1
  for (let i = view.byteLength - 22; i >= Math.max(0, view.byteLength - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50 && i + 22 + view.getUint16(i + 20, true) === view.byteLength) { eocd = i; break }
  }
  if (eocd < 0) throw invalid()
  const count = view.getUint16(eocd + 10, true)
  const size = view.getUint32(eocd + 12, true)
  const offset = view.getUint32(eocd + 16, true)
  if (view.getUint16(eocd + 4, true) !== 0 || view.getUint16(eocd + 6, true) !== 0 || view.getUint16(eocd + 8, true) !== count || !count || offset + size !== eocd) throw invalid()
  if (count > MAX_ENTRIES) throw tooLarge()
  let pos = offset
  let expanded = 0
  for (let i = 0; i < count; i++) {
    if (pos + 46 > eocd || view.getUint32(pos, true) !== 0x02014b50) throw invalid()
    const bytes = view.getUint32(pos + 24, true)
    if (bytes > MAX_ENTRY || (expanded += bytes) > MAX_EXPANDED) throw tooLarge()
    pos += 46 + view.getUint16(pos + 28, true) + view.getUint16(pos + 30, true) + view.getUint16(pos + 32, true)
  }
  if (pos !== eocd) throw invalid()
}
