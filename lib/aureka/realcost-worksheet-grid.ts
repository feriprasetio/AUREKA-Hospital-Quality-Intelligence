import { headerPosition } from './realcost-xlsx-import.ts'

// ExcelJS row.values is sparse and one-based. Preserve Excel row and column numbers
// without creating empty cells or scanning the full rectangular used range.
export type RealcostWorksheet = {
  name: string
  rowCount: number
  columnCount: number
  getRow: (number: number) => { values: unknown }
  eachRow: (callback: (row: { values: unknown }, rowNumber: number) => void) => void
}

function rowValues(row: { values: unknown }): unknown[] {
  return Array.isArray(row.values) ? row.values.slice(1) : []
}

export function realcostWorksheetGrid(sheet: RealcostWorksheet): unknown[][] | null {
  if (sheet.rowCount > 50000 || sheet.columnCount > 150) {
    throw new Error('Dimensi worksheet melewati batas aman (50.000 baris dan 150 kolom).')
  }
  const headerRows: unknown[][] = []
  for (let row = 1; row <= Math.min(20, sheet.rowCount); row++) {
    headerRows.push(rowValues(sheet.getRow(row)))
  }
  if (!headerPosition(headerRows)) return null
  const grid: unknown[][] = []
  sheet.eachRow((row, rowNumber) => {
    grid[rowNumber - 1] = rowValues(row)
  })
  return grid
}
