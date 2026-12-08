import type { NaraVisualSpec } from './nara-visual.ts'

export type NaraTable = { columns: string[]; rows: string[][] }

export function readNaraTables(text: string): { summary: string; tables: NaraTable[] } {
  const lines = text.split(/\r?\n/)
  const tables: NaraTable[] = []
  const summary: string[] = []
  const cells = (line: string) => line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map(cell => cell.trim().replace(/\\\|/g, '|'))
  let fenced = false
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(?:```|~~~)/.test(lines[i])) fenced = !fenced
    const columns = cells(lines[i])
    const divider = cells(lines[i + 1] ?? '')
    if (!fenced && columns.length > 1 && divider.length === columns.length && divider.every(cell => /^:?-{3,}:?$/.test(cell))) {
      const rows: string[][] = []
      let end = i + 2
      while (end < lines.length) {
        const row = cells(lines[end])
        if (row.length !== columns.length) break
        rows.push(row)
        end++
      }
      if (rows.length) {
        tables.push({ columns, rows })
        i = end - 1
        continue
      }
    }
    summary.push(lines[i])
  }
  return { summary: summary.join('\n').trim(), tables }
}

export function naraVisualTable(spec: NaraVisualSpec): NaraTable {
  const x = spec.xKey || 'label'
  const y = spec.yKey || 'y'
  const value = spec.valueKey || 'value'
  const fields = spec.chartType === 'risk_matrix'
    ? [{ dataKey: 'likelihood', label: 'Kemungkinan' }, { dataKey: 'impact', label: 'Dampak' }, { dataKey: 'count', label: 'Jumlah' }]
    : [{ dataKey: x, label: x }, ...(spec.chartType === 'heatmap'
      ? [{ dataKey: y, label: y }, { dataKey: value, label: value }]
      : spec.chartType === 'pie'
        ? [{ dataKey: spec.data[0]?.[value] === undefined ? spec.series[0]?.dataKey || value : value, label: spec.unit || 'Nilai' }]
        : spec.series)]
  return { columns: fields.map(field => field.label), rows: spec.data.map(row => fields.map(field => String(row[field.dataKey] ?? ''))) }
}
