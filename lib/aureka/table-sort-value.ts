const MONTHS: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, mei: 4, may: 4, jun: 5, jul: 6, agu: 7, agt: 7, aug: 7, sep: 8, okt: 9, oct: 9, nov: 10, des: 11, dec: 11 }

export function parseTableSortValue(raw: string): { n: number | null; s: string } {
  const s = raw.trim()
  if (!s || s === '-' || s === '-') return { n: null, s: '' }
  // Tanggal: 2026-10-30 / 30/10/2026 / 30 Okt 2026
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return { n: Date.UTC(+m[1], +m[2] - 1, +m[3]), s }
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/)
  if (m) return { n: Date.UTC(+m[3], +m[2] - 1, +m[1]), s }
  m = s.match(/^(\d{1,2})\s+([A-Za-z]{3})[a-z]*\.?\s+(\d{4})/)
  if (m && MONTHS[m[2].toLowerCase()] !== undefined) return { n: Date.UTC(+m[3], MONTHS[m[2].toLowerCase()], +m[1]), s }
  // No. RM 22-36-68 → angka
  if (/^\d{2}-\d{2}-\d{2}$/.test(s)) return { n: Number(s.replace(/-/g, '')), s }
  // Angka gaya Indonesia: 1.234,5 / 85,7% / 24
  m = s.match(/^([-+]?[\d.]+)(,\d+)?\s*%?$/)
  if (m) {
    const n = Number(m[1].split('.').join('') + (m[2] ? '.' + m[2].slice(1) : ''))
    if (Number.isFinite(n)) return { n, s }
  }
  m = s.match(/^[-+]?\d+(\.\d+)?/)
  if (m && /^[-+]?\d+(\.\d+)?(\s|$)/.test(s)) return { n: Number(m[0]), s }
  return { n: null, s: s.toLocaleLowerCase('id-ID') }
}

