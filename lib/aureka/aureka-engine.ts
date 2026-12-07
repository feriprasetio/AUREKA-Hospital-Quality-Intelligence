import type { IndicatorSummarizer } from './quality-results-engine.ts'
import type { RealcostReconciler } from './realcost-engine.ts'
import type { BulkValidationPreview, LogbookEvidenceBatch } from './bulk-validation.ts'

export type AurekaEngine = {
  summarize_indicator: IndicatorSummarizer
  reconcile_realcost: RealcostReconciler
  preview_logbook: (input: LogbookEvidenceBatch) => BulkValidationPreview
}

// Avoid loading and crossing the WASM boundary for small inputs.
export const AUREKA_WASM_MIN_ROWS = 1000

let engine: Promise<AurekaEngine | undefined> | undefined

export function loadAurekaEngine(directory: URL): Promise<AurekaEngine | undefined> {
  const loader = new URL('aureka-engine/loader.js', directory).href
  return engine ??= import(/* webpackIgnore: true */ /* turbopackIgnore: true */ loader)
    .then(module => module.load())
    .catch(() => undefined)
}
