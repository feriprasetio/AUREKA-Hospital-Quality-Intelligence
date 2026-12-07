import type { ResultRecord } from './quality-results-engine.ts'

/**
 * All persisted, non-archived logbook records are accepted for internal analytics.
 * Project only legacy workflow status in memory. Never persist this projection,
 * fabricate validator attribution, or change the formal/public dataset.
 * Observation extraction, source mapping and mathematical checks still apply.
 */
export function isEnteredQualityStatus(status: unknown): boolean {
  return ['draft','ready','reopened','validated'].includes(String(status??'').trim().toLowerCase())
}
export function enteredQualityRows<T extends ResultRecord>(rows: readonly T[]): T[] {
  return rows.filter(row=>isEnteredQualityStatus(row.status)).map(row=>{
    const status=String(row.status??'').trim().toLowerCase()
    return row.status==='validated'||row.status==='ready'?row:{...row,status:status==='validated'?'validated':'ready'}
  })
}
