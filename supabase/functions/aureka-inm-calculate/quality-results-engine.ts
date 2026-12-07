import { isOutpatientWaitingIndicator, outpatientWaitingMinutes, outpatientWaitingThreshold } from './outpatient-logbook.ts'
import {
  compareToTarget,
  compareContinuousObservation,
  usesContinuousAttainmentTarget,
  isWithinVisitWindow,
  resolveMeasurementKind,
  usesCategoricalResponseCapture,
  usesStoredAggregateResponse,
  type MeasurementKind,
} from './indicator-engine.ts'

export type ResultRecord = {
  id?: string
  room_id?: number | null
  record_date?: string | null
  status?: string | null
  created_at?: string | null
  updated_at?: string | null
  core_data?: Record<string, any> | null
}

export type IndicatorProfileForResults = Record<string, any> & {
  id?: string
  room_id?: number
  code?: string
  title?: string
  target_text?: string | null
  target_operator?: string | null
  target_value?: number | string | null
  unit_of_measure?: string | null
  measurement_grain?: string | null
  schema_json?: Record<string, any> | null
  options_json?: Array<Record<string, any>>
}

export type MonthlyIndicatorResult = {
  month: number
  numerator: number
  denominator: number
  rate: number | null
  mean: number | null
  targetAttainment: number | null
  observations: number
  readyRecords: number
  validatedRecords: number
}

export type IndicatorResult = {
  profile: IndicatorProfileForResults
  kind: MeasurementKind
  continuous: boolean
  unit: string
  monthly: MonthlyIndicatorResult[]
  annualNumerator: number
  annualDenominator: number
  annualRate: number | null
  annualMean: number | null
  annualTargetAttainment: number | null
  monthlyMeanRate: number | null
  observations: number
  readyRecords: number
  validatedRecords: number
  latestInputAt: string | null
  targetMet: boolean | null
}

type IndicatorMeasurement = Pick<MonthlyIndicatorResult, 'numerator' | 'denominator' | 'rate' | 'mean' | 'targetAttainment'>
export type IndicatorSummarizer = (
  rows: Float64Array, continuous: boolean, useAttainment: boolean,
) => {
  monthly: IndicatorMeasurement[]
  annual: IndicatorMeasurement
  monthlyMeanRate: number | null
  assessedValue: number | null
}

type MeasurementObservation = {
  month: number
  numerator: number
  denominator: number
  value: number | null
  targetMet: boolean | null
  inputAt: string | null
}

function finiteNumber(value: unknown): number | null {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null
  const parsed = typeof value === 'number' ? value : Number(value.trim().replace(',', '.'))
  return Number.isFinite(parsed) ? parsed : null
}

function round2(value: number | null): number | null {
  return value == null ? null : Math.round(value * 100) / 100
}

function safeDate(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  if (!text) return null
  const iso = /^(\d{4}-\d{2}-\d{2})(?:$|[T ])/.exec(text)
  const local = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})(?:$| )/.exec(text)
  const calendar = iso?.[1] ?? (local ? local[3] + '-' + local[2].padStart(2, '0') + '-' + local[1].padStart(2, '0') : null)
  if (calendar) {
    const date = new Date(calendar + 'T00:00:00Z')
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === calendar ? calendar : null
  }
  const parsed = new Date(text)
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10)
}

function recordDate(row: ResultRecord): string | null {
  const core = row.core_data ?? {}
  const form = core.form_fields ?? core.form_data ?? {}
  const candidates = [
    row.record_date,
    core.record_date,
    core.admission_at,
    form['Tanggal pengamatan'],
    form['Tanggal Masuk'],
    form['Tanggal Audit'],
    form['Tanggal Aduan'],
    form['Tanggal Dilayani'],
    form['Tanggal Permintaan'],
  ]
  for (const value of candidates) {
    const parsed = safeDate(value)
    if (parsed) return parsed
  }
  return null
}

function clockMinutes(value: unknown): number | null {
  const match = String(value ?? '').trim().replace('.', ':').match(/^(\d{1,2}):(\d{2})$/)
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  return hours >= 0 && hours < 24 && minutes >= 0 && minutes < 60 ? hours * 60 + minutes : null
}

function timestampMinutes(value: unknown): number | null {
  const text = String(value ?? '').trim()
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:?\d{2})?$/.exec(text)
  if (!m) return null
  const [year, month, day, hour, minute, second] = m.slice(1, 7).map(value => Number(value || 0))
  if (hour > 23 || minute > 59 || second > 59) return null
  const utc = Date.UTC(year, month - 1, day, hour, minute, second)
  const check = new Date(utc)
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 ||
      check.getUTCDate() !== day) return null
  let offsetMinutes = 0
  const tz = m[7]
  if (tz && tz !== 'Z') {
    const compact = tz.slice(1).replace(':', '')
    const zoneHours = Number(compact.slice(0, 2))
    const zoneMinutes = Number(compact.slice(2))
    if (zoneHours > 23 || zoneMinutes > 59) return null
    offsetMinutes = (tz[0] === '+' ? 1 : -1) * (zoneHours * 60 + zoneMinutes)
  }
  return utc / 60000 - offsetMinutes
}

/** Explicit timestamps preserve genuine multi-day incidents and timezone
 * offsets; clock-only inputs roll over once at midnight, never across days. */
function durationBetween(start: unknown, end: unknown): number | null {
  const timestampStart = timestampMinutes(start)
  const timestampEnd = timestampMinutes(end)
  if (timestampStart != null || timestampEnd != null) {
    if (timestampStart == null || timestampEnd == null || timestampEnd < timestampStart) return null
    return Math.round((timestampEnd - timestampStart) * 100) / 100
  }
  const a = clockMinutes(start)
  const b = clockMinutes(end)
  if (a == null || b == null) return null
  return b >= a ? b - a : b + 1440 - a
}

function findOption(profile: IndicatorProfileForResults, response: Record<string, any>): Record<string, any> | null {
  const options = Array.isArray(profile.options_json) ? profile.options_json : []
  if (!options.length) return null
  const answer = String(response.answer ?? '').trim()
  if (answer) {
    const exact = options.filter((option) => String(option.label ?? '').trim() === answer)
    if (exact.length === 1) return exact[0]
    if (exact.length > 1) return null
  }
  const code = finiteNumber(response.code)
  if (code == null) return null
  const matching = options.filter((option) => finiteNumber(option.code) === code)
  if (matching.length === 1) return matching[0]
  if (!answer && response.code_only === true && matching.length > 1) {
    const first = matching[0]
    const directional = indicatorDirection(profile) != null && profile.schema_json?.numerator_from_option !== true
    if (matching.every(option =>
      (option.eligible === false || option.denominator_excluded === true) ===
        (first.eligible === false || first.denominator_excluded === true) &&
      Boolean(option.review_required) === Boolean(first.review_required) &&
      (directional || (option.numerator === first.numerator && option.denominator === first.denominator)),
    )) return first
  }
  return null
}

function indicatorDirection(profile: IndicatorProfileForResults): 'positive' | 'negative' | null {
  const raw = String(profile.schema_json?.indicator_direction ?? '').trim().toLowerCase()
  return raw === 'positive' || raw === 'negative' ? raw : null
}

/**
 * Converts one published categorical option into an observation.
 * undefined means no option matched; null means a matched response must be excluded.
 */
function extractOptionObservation(
  profile: IndicatorProfileForResults,
  response: Record<string, any>,
  month: number,
  inputAt: string | null,
): MeasurementObservation | null | undefined {
  const option = findOption(profile, response)
  if (!option) return undefined

  const mappingStatus = String(response.mapping_status ?? '').trim()
  const direction = indicatorDirection(profile)

  // Explicit clinical eligibility is separate from legacy numerator/denominator flags.
  // Directional profiles must follow code 1/2/3 semantics even when an old master
  // contains stale denominator=false metadata. Only the dedicated eligibility flag
  // removes a response from both numerator and denominator.
  if (option.eligible === false || option.denominator_excluded === true) return null

  // With an approved 1/2/3 direction, an exact option-label + code match is
  // sufficient even when legacy numerator flags need review. Source conflicts,
  // unmatched labels and ambiguous maps remain excluded.
  const answer = String(response.answer ?? '').trim()
  const exactMatches = answer
    ? (Array.isArray(profile.options_json) ? profile.options_json : []).filter(
        (item) => String(item.label ?? '').trim() === answer,
      )
    : []
  const sourceCode = finiteNumber(response.source_code)
  // Recover a pending source code only when the exact label resolves to one
  // published master option. Conflicts and unknown labels remain excluded.
  const responseCode = finiteNumber(response.code) ?? (
    mappingStatus === 'master_pending' && response.review_required === true
      ? sourceCode
      : null
  )
  const optionCode = finiteNumber(option.code)
  const exactDirectionalMatch =
    direction != null &&
    exactMatches.length === 1 &&
    optionCode != null &&
    [1, 2, 3].includes(optionCode) &&
    responseCode === optionCode &&
    (sourceCode == null || sourceCode === optionCode) &&
    !['source_code_conflict', 'ambiguous_master', 'not_in_master'].includes(mappingStatus)

  // Do not fall back to code-only matching when the answer label conflicts.
  if (direction && answer && exactMatches.length !== 1) return null
  if (direction && responseCode != null && responseCode !== optionCode) return null
  if (direction && sourceCode != null && sourceCode !== optionCode) return null

  if (mappingStatus === 'source_code_conflict' ||
      mappingStatus === 'ambiguous_master' ||
      mappingStatus === 'not_in_master') return null

  if (
    (response.review_required === true || (mappingStatus && mappingStatus !== 'mapped')) &&
    !exactDirectionalMatch
  ) return null

  if (direction) {
    // Code 2 is an excused exception: included in D but never in raw N.
    // Positive N = Code 1; negative N = Code 3; D = Codes 1 + 2 + 3.
    const code = optionCode
    if (code == null || ![1, 2, 3].includes(code)) return null
    if (profile.schema_json?.numerator_from_option === true && typeof option.numerator !== 'boolean') return null
    const configured = profile.schema_json?.numerator_codes
    const metricNumerator = profile.schema_json?.numerator_from_option === true
      ? option.numerator === true
      : Array.isArray(configured) && configured.length > 0 && configured.every(item => [1, 2, 3].includes(item))
        ? configured.includes(code)
        : direction === 'negative' ? code === 3 : code === 1
    return { month, numerator: metricNumerator ? 1 : 0, denominator: 1, value: null, targetMet: null, inputAt }
  }

  // Backward compatibility for profiles that have not yet been assigned a direction.
  if (option.denominator === false || typeof option.numerator !== 'boolean') return null
  return { month, numerator: option.numerator ? 1 : 0, denominator: 1, value: null, targetMet: null, inputAt }
}

export function indicatorProfileIssue(profile: IndicatorProfileForResults): string | null {
  if (Number(profile.room_id) !== 14 || String(profile.code) !== '14.4') return null
  const options = Array.isArray(profile.options_json) ? profile.options_json : []
  const hasConflictingVisit = options.some(option =>
    /^(tidak visite|visite hari kerja \(diatas 14\.00\))$/i.test(String(option.label ?? '').trim()) &&
    (Number(option.code) !== 3 || option.numerator !== false),
  )
  return hasConflictingVisit
    ? 'Profil 14.4 masih memberi kode atau numerator yang bertentangan untuk kunjungan terlambat atau tidak visite. Periksa profil bersama Komite PMKP.'
    : null
}

function extractObservation(
  profile: IndicatorProfileForResults,
  row: ResultRecord,
  month: number,
): MeasurementObservation | null {
  const core = row.core_data ?? {}
  if (core.source_import?.exclude_from_profile_year_metrics === true) return null
  const values = core.indicator_values ?? {}
  const response = values[String(profile.code ?? '')] ?? values[String(profile.id ?? '')]
  // A PMKP-approved original source label is an observation in its own right,
  // not a new published master option. The server records the N/D decision.
  if (response && typeof response === 'object' &&
      ['source_text_code', 'source_text_exclusion'].includes(String(response.resolution_action ?? ''))) {
    if (response.review_status !== 'classified' || response.mapping_status !== 'mapped' ||
        response.review_required !== false || !response.classified_by) return null
    if (response.resolution_action === 'source_text_exclusion') return null
    if (![1, 2, 3].includes(response.code) || response.eligible !== true ||
        response.denominator !== true || typeof response.numerator !== 'boolean') return null
    return { month, numerator: response.numerator ? 1 : 0, denominator: 1, value: null, targetMet: null, inputAt: row.created_at ?? row.updated_at ?? null }
  }
  if (isOutpatientWaitingIndicator(profile.room_id, profile.code)) {
    const value = outpatientWaitingMinutes({ ...core.form_data, ...core.form_fields })
    if (value == null) return null
    const meetsThreshold = value < outpatientWaitingThreshold(profile.schema_json?.threshold_minutes)
    return {
      month, numerator: meetsThreshold ? 1 : 0, denominator: 1,
      value, targetMet: null, inputAt: row.created_at ?? row.updated_at ?? null,
    }
  }
  if (!response || typeof response !== 'object') return null
  const reviewStatus = String(response.review_status ?? '').trim().toLowerCase()
  if (reviewStatus && !['classified', 'not_required'].includes(reviewStatus)) return null

  const inputAt = row.created_at ?? row.updated_at ?? null

  // ICU/HCU 2026 uses one coded categorical response per patient episode,
  // even when a legacy profile still declares ratio or visit as its type.
  if (usesCategoricalResponseCapture(profile) && !usesStoredAggregateResponse(profile, response)) {
    const categorical = extractOptionObservation(profile, response, month, inputAt)
    if (categorical !== undefined) return categorical
    const hasCategoricalValue = !!String(response.answer ?? '').trim() ||
      response.code != null || response.source_code != null ||
      !!String(response.source_value ?? response.source_label ?? '').trim()
    // Explicit categorical captures never fall back to numeric inputs. Inferred
    // patient-episode captures retain compatibility with historical N/D records
    // that predate coded answer storage.
    if (String(profile.schema_json?.response_capture_mode ?? '').trim() || hasCategoricalValue) return null
  }

  const kind = resolveMeasurementKind(profile)
  const numerator = finiteNumber(response.numerator)
  const denominator = finiteNumber(response.denominator)

  if (kind === 'ratio') {
    // Ratio profiles may store either aggregate N/D values or one categorical
    // answer per observation. ICU/HCU imports use answer + code, so derive N/D
    // from the approved directional option when numeric N/D fields are absent.
    if (numerator == null && denominator == null && indicatorDirection(profile)) {
      const optionObservation = extractOptionObservation(profile, response, month, inputAt)
      if (optionObservation !== undefined) return optionObservation
    }
    if (numerator == null || denominator == null || denominator <= 0 || numerator < 0 || numerator > denominator) return null
    return { month, numerator, denominator, value: null, targetMet: null, inputAt }
  }

  if (kind === 'visit') {
    const time = String(response.time ?? '')
    const within = isWithinVisitWindow(profile, time)
    if (within == null) return null
    return { month, numerator: within ? 1 : 0, denominator: 1, value: null, targetMet: within, inputAt }
  }

  if (kind === 'door') {
    const duration = durationBetween(response.start, response.end)
    if (duration == null) return null
    return { month, numerator: 0, denominator: 1, value: duration, targetMet: compareContinuousObservation(profile, duration, '<='), inputAt }
  }

  if (kind === 'minutes') {
    const duration = finiteNumber(response.minutes)
    if (duration == null || duration < 0) return null
    return { month, numerator: 0, denominator: 1, value: duration, targetMet: compareContinuousObservation(profile, duration, '<='), inputAt }
  }

  if (kind === 'numeric') {
    const value = finiteNumber(response.value)
    if (value == null) return null
    return { month, numerator: 0, denominator: 1, value, targetMet: compareContinuousObservation(profile, value, '>='), inputAt }
  }

  const optionObservation = extractOptionObservation(profile, response, month, inputAt)
  if (optionObservation !== undefined) return optionObservation

  if (kind === 'occurrence') {
    const occurrence = String(response.occurrence ?? '').trim().toLowerCase()
    if (occurrence === 'terjadi' || occurrence === 'ya' || occurrence === 'ada') {
      return { month, numerator: 1, denominator: 1, value: null, targetMet: null, inputAt }
    }
    if (occurrence === 'tidak terjadi' || occurrence === 'tidak' || occurrence === 'nihil' || occurrence === 'tidak ada') {
      return { month, numerator: 0, denominator: 1, value: null, targetMet: null, inputAt }
    }
  }

  return null
}
function emptyMonthly(month: number): MonthlyIndicatorResult {
  return { month, numerator: 0, denominator: 0, rate: null, mean: null, targetAttainment: null, observations: 0, readyRecords: 0, validatedRecords: 0 }
}

/** Calculate each unit's indicator profile only from records belonging to that unit.
 *  Required for hospital-wide dashboards: indicator codes are commonly reused across units.
 */
export function calculateIndicatorResultsForProfiles(
  profiles: IndicatorProfileForResults[],
  rows: ResultRecord[],
  year: number,
  includeReady = false,
  summarize?: IndicatorSummarizer,
): IndicatorResult[] {
  const byRoom = new Map<number, ResultRecord[]>()
  for (const row of rows) {
    if (row.room_id == null) continue
    const roomId = Number(row.room_id)
    const roomRows = byRoom.get(roomId)
    if (roomRows) roomRows.push(row)
    else byRoom.set(roomId, [row])
  }
  // Each record date is independent of the profile and can be shared by
  // indicators that consume the same unit's records.
  const dates = new WeakMap<ResultRecord, string | null>()
  const readDate = (row: ResultRecord) => {
    const cached = dates.get(row)
    if (cached !== undefined) return cached
    const date = recordDate(row)
    dates.set(row, date)
    return date
  }
  return profiles.map(profile => calculateIndicatorResult(
    profile, profile.room_id == null ? rows : byRoom.get(Number(profile.room_id)) ?? [], year, includeReady, summarize, readDate,
  ))
}

export function isResultStatusIncluded(status: unknown, includeReady: boolean): boolean {
  const value = String(status ?? '').toLowerCase()
  return value === 'validated' || (includeReady && value === 'ready')
}

export function calculateIndicatorResult(
  profile: IndicatorProfileForResults,
  rows: ResultRecord[],
  year: number,
  includeReady = false,
  summarize?: IndicatorSummarizer,
  readDate = recordDate,
): IndicatorResult {
  const kind = isOutpatientWaitingIndicator(profile.room_id, profile.code) ? 'ratio' : resolveMeasurementKind(profile)
  const continuous = !usesCategoricalResponseCapture(profile) && (kind === 'door' || kind === 'minutes' || kind === 'numeric')
  const profileIssue = indicatorProfileIssue(profile)
  const accumulators = Array.from({ length: 12 }, (_, index) => ({
    month: index + 1,
    numerator: 0,
    denominator: 0,
    values: [] as number[],
    targetMet: 0,
    targetDenominator: 0,
    observations: 0,
    readyRecords: 0,
    validatedRecords: 0,
  }))
  let readyRecords = 0
  let validatedRecords = 0
  let latestInputAt: string | null = null

  const packed = summarize ? new Float64Array(rows.length * 5) : null
  let packedLength = 0
  const accumulate = (month: number, numerator: number, denominator: number, value: number | null, targetMet: boolean | null) => {
    const bucket = accumulators[month - 1]
    bucket.numerator += numerator
    bucket.denominator += denominator
    if (value != null) bucket.values.push(value)
    if (targetMet != null) {
      bucket.targetDenominator++
      if (targetMet) bucket.targetMet++
    }
  }

  for (const row of profileIssue ? [] : rows) {
    const status = String(row.status ?? '').toLowerCase()
    if (status !== 'ready' && status !== 'validated') continue
    const date = readDate(row)
    if (!date || Number(date.slice(0, 4)) !== year) continue
    const observation = extractObservation(profile, row, Number(date.slice(5, 7)))
    if (!observation) continue
    const bucket = accumulators[observation.month - 1]
    if (!bucket) continue
    bucket.observations += 1
    if (status === 'validated') {
      bucket.validatedRecords += 1
      validatedRecords += 1
    } else {
      bucket.readyRecords += 1
      readyRecords += 1
    }
    if (isResultStatusIncluded(status, includeReady)) {
      const { month, numerator, denominator, value, targetMet } = observation
      if (packed) {
        packed[packedLength++] = month
        packed[packedLength++] = numerator
        packed[packedLength++] = denominator
        packed[packedLength++] = value ?? NaN
        packed[packedLength++] = targetMet == null ? NaN : Number(targetMet)
      } else {
        accumulate(month, numerator, denominator, value, targetMet)
      }
    }
    if (observation.inputAt && (!latestInputAt || observation.inputAt > latestInputAt)) latestInputAt = observation.inputAt
  }

  const useAttainment = continuous && usesContinuousAttainmentTarget(profile)
  const result = (summary: ReturnType<IndicatorSummarizer>): IndicatorResult => ({
    profile,
    kind,
    continuous,
    unit: String(profile.unit_of_measure ?? ''),
    monthly: accumulators.map(({ month, observations, readyRecords, validatedRecords }, index) => ({
      month, ...summary.monthly[index], observations, readyRecords, validatedRecords,
    })),
    annualNumerator: summary.annual.numerator,
    annualDenominator: summary.annual.denominator,
    annualRate: summary.annual.rate,
    annualMean: summary.annual.mean,
    annualTargetAttainment: summary.annual.targetAttainment,
    monthlyMeanRate: summary.monthlyMeanRate,
    observations: accumulators.reduce((sum, bucket) => sum + bucket.observations, 0),
    readyRecords,
    validatedRecords,
    latestInputAt,
    targetMet: summary.assessedValue == null ? null : compareToTarget(profile, summary.assessedValue, kind === 'door' || kind === 'minutes' ? '<=' : '='),
  })
  if (summarize && packed) {
    try {
      return result(summarize(packed.subarray(0, packedLength), continuous, useAttainment))
    } catch {
      for (let i = 0; i < packedLength; i += 5) {
        const [month, numerator, denominator, value, met] = packed.subarray(i, i + 5)
        accumulate(month, numerator, denominator, Number.isNaN(value) ? null : value, Number.isNaN(met) ? null : met === 1)
      }
    }
  }

  const monthly = accumulators.map((bucket): IndicatorMeasurement => {
    const mean = bucket.values.length ? bucket.values.reduce((sum, value) => sum + value, 0) / bucket.values.length : null
    const targetAttainment = bucket.targetDenominator ? (bucket.targetMet / bucket.targetDenominator) * 100 : null
    const rate = continuous
      ? targetAttainment
      : bucket.denominator > 0 ? (bucket.numerator / bucket.denominator) * 100 : null
    return {
      numerator: bucket.numerator,
      denominator: bucket.denominator,
      rate: round2(rate),
      mean: round2(mean),
      targetAttainment: round2(targetAttainment),
    }
  })

  const allObservations = accumulators.flatMap((bucket) => bucket.values)
  const annualNumerator = accumulators.reduce((sum, bucket) => sum + bucket.numerator, 0)
  const annualDenominator = accumulators.reduce((sum, bucket) => sum + bucket.denominator, 0)
  const targetCount = accumulators.reduce((sum, bucket) => sum + bucket.targetMet, 0)
  const targetDenominator = accumulators.reduce((sum, bucket) => sum + bucket.targetDenominator, 0)
  const annualMean = allObservations.length
    ? allObservations.reduce((sum, value) => sum + value, 0) / allObservations.length
    : null
  const annualAttainment = targetDenominator ? (targetCount / targetDenominator) * 100 : null
  const annualRate = continuous ? annualAttainment : annualDenominator ? (annualNumerator / annualDenominator) * 100 : null
  const rates = monthly.map((item) => item.rate).filter((value): value is number => value != null)
  return result({
    monthly,
    annual: {
      numerator: annualNumerator,
      denominator: annualDenominator,
      rate: round2(annualRate),
      mean: round2(annualMean),
      targetAttainment: round2(annualAttainment),
    },
    monthlyMeanRate: rates.length ? round2(rates.reduce((sum, value) => sum + value, 0) / rates.length) : null,
    assessedValue: continuous && !useAttainment ? annualMean : annualRate,
  })
}

function numericFrom(source: any, fallback: number | null = null): number | null {
  const value = finiteNumber(source)
  return value == null ? fallback : value
}

function median(values: number[]): number | null {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

function quantileNearestRank(values: number[], probability: number): number | null {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.max(0, Math.min(sorted.length - 1, Math.ceil(probability * sorted.length) - 1))
  return sorted[index]
}

export type ClinicalPathwayRow = {
  room_id?: number | null
  admission_date?: string | null
  created_at?: string | null
  updated_at?: string | null
  status?: string | null
  template_code?: string | null
  template_name?: string | null
  template_snapshot?: Record<string, any> | null
  selected_items_json?: Record<string, boolean> | null
  additional_phases_json?: string[] | null
  inclusion_json?: Record<string, any> | null
  answers_json?: Record<string, any> | null
  variations_json?: Record<string, any> | null
  calculation_json?: Record<string, any> | null
}

export type PathwayAuditMetrics = {
  expected: number
  filled: number
  done: number
  notDone: number
  notApplicable: number
  evaluation: number
  completionPct: number | null
  compliancePct: number | null
  inclusionReady: boolean
  included: boolean
  sectionDPass: boolean
  variationCount: number
  targetPct: number
  completionThresholdPct: number
  targetMet: boolean | null
}

export function calculatePathwayAuditMetrics(row: ClinicalPathwayRow): PathwayAuditMetrics {
  const template = row.template_snapshot ?? {}
  const items = Array.isArray(template.items) ? template.items : []
  const selected = row.selected_items_json ?? {}
  const answers = row.answers_json ?? {}
  const activePhases = new Set(Array.isArray(row.additional_phases_json) ? row.additional_phases_json : [])
  let expected = 0
  let filled = 0
  let done = 0
  let notDone = 0
  let notApplicable = 0

  for (const item of items) {
    if (selected[item.id] !== true) continue
    const scheduled = Array.isArray(item.schedule) ? item.schedule : []
    const cells = scheduled
      .filter((schedule: any) => schedule.policy !== 'not_scheduled')
      .map((schedule: any) => schedule.day)
    for (const day of cells) {
      expected += 1
      const status = answers[item.id]?.[day]?.status
      if (status === 'done' || status === 'not_done' || status === 'not_applicable') {
        filled += 1
        if (status === 'done') done += 1
        else if (status === 'not_done') notDone += 1
        else notApplicable += 1
      }
    }
    for (const phase of activePhases) {
      expected += 1
      const status = answers[item.id]?.[phase]?.status
      if (status === 'done' || status === 'not_done' || status === 'not_applicable') {
        filled += 1
        if (status === 'done') done += 1
        else if (status === 'not_done') notDone += 1
        else notApplicable += 1
      }
    }
  }

  const evaluation = done + notDone
  const scoring = template.scoring_rules ?? {}
  const criteria = Array.isArray(scoring.inclusion_criteria) ? scoring.inclusion_criteria : []
  const inclusion = row.inclusion_json ?? {}
  const inclusionReady = criteria.every((criterion: any) => typeof inclusion[criterion.id] === 'boolean')
  const included = inclusionReady && criteria.every(
    (criterion: any) => inclusion[criterion.id] === (criterion.expected !== false),
  )
  const variations = Array.isArray(row.variations_json?.items) ? row.variations_json.items : []
  const variationsReviewed = row.variations_json?.reviewed === true
  const variationRequired = scoring.variation_required !== false
  const variationComplete = !variationRequired || (
    variationsReviewed && variations.every((variation: any) =>
      !!variation.date && !!String(variation.variation ?? '').trim() &&
      !!String(variation.reason ?? '').trim() && !!String(variation.justification ?? '').trim(),
    )
  )
  const completionThresholdPct = numericFrom(scoring.completion_threshold_pct, 85) ?? 85
  const targetPct = numericFrom(scoring.compliance_target_pct, 100) ?? 100
  const completionPct = expected ? (filled / expected) * 100 : null
  const compliancePct = evaluation ? (done / evaluation) * 100 : null
  const completionPass = completionPct != null && completionPct >= completionThresholdPct
  const compliancePass = compliancePct != null && compliancePct >= targetPct
  const sectionDPass = inclusionReady && included && completionPass && compliancePass && variationComplete
  return {
    expected, filled, done, notDone, notApplicable, evaluation,
    completionPct: round2(completionPct), compliancePct: round2(compliancePct),
    inclusionReady, included, sectionDPass, variationCount: variations.length,
    targetPct, completionThresholdPct,
    targetMet: compliancePct == null ? null : compliancePct >= targetPct,
  }
}

export type ClinicalPathwayAggregate = {
  totalRecords: number
  analyzedRecords: number
  validatedRecords: number
  readyRecords: number
  draftRecords: number
  reopenedRecords: number
  completionPct: number | null
  compliancePct: number | null
  episodeTargetMetPct: number | null
  sectionDPassPct: number | null
  meanEpisodeCompliancePct: number | null
  expected: number
  filled: number
  done: number
  notDone: number
  targetMetRecords: number
  assessedRecords: number
}

export function aggregateClinicalPathwayRows(rows: ClinicalPathwayRow[]) {
  const statusCounts = { validated: 0, submitted: 0, ready: 0, draft: 0, reopened: 0, other: 0 }
  const validated: Array<{ row: ClinicalPathwayRow; metrics: PathwayAuditMetrics }> = []
  for (const row of rows) {
    const status = String(row.status ?? '').toLowerCase()
    if (status === 'archived') continue
    if (status in statusCounts) statusCounts[status as keyof typeof statusCounts] += 1
    else statusCounts.other += 1
    if (status === 'validated' || status === 'submitted' || status === 'ready') validated.push({ row, metrics: calculatePathwayAuditMetrics(row) })
  }

  const expected = validated.reduce((sum, item) => sum + item.metrics.expected, 0)
  const filled = validated.reduce((sum, item) => sum + item.metrics.filled, 0)
  const done = validated.reduce((sum, item) => sum + item.metrics.done, 0)
  const notDone = validated.reduce((sum, item) => sum + item.metrics.notDone, 0)
  const targetMetRecords = validated.filter((item) => item.metrics.targetMet === true).length
  const assessedRecords = validated.filter((item) => item.metrics.targetMet != null).length
  const sectionDPassRecords = validated.filter((item) => item.metrics.sectionDPass).length
  const complianceValues = validated.map((item) => item.metrics.compliancePct).filter((value): value is number => value != null)

  return {
    statusCounts,
    overall: {
      totalRecords: rows.filter((row) => String(row.status ?? '').toLowerCase() !== 'archived').length,
      analyzedRecords: validated.length,
      validatedRecords: statusCounts.validated,
      readyRecords: statusCounts.ready + statusCounts.submitted,
      draftRecords: statusCounts.draft,
      reopenedRecords: statusCounts.reopened,
      completionPct: expected ? round2((filled / expected) * 100) : null,
      compliancePct: (done + notDone) ? round2((done / (done + notDone)) * 100) : null,
      episodeTargetMetPct: assessedRecords ? round2((targetMetRecords / assessedRecords) * 100) : null,
      sectionDPassPct: validated.length ? round2((sectionDPassRecords / validated.length) * 100) : null,
      meanEpisodeCompliancePct: complianceValues.length ? round2(complianceValues.reduce((sum, value) => sum + value, 0) / complianceValues.length) : null,
      expected, filled, done, notDone, targetMetRecords, assessedRecords,
    } as ClinicalPathwayAggregate,
    analyzedRows: validated,
    validatedRows: validated.filter(item => String(item.row.status ?? '').toLowerCase() === 'validated'),
  }
}

export type ClinicalPathwayMonthly = {
  month: number
  cases: number
  expected: number
  filled: number
  done: number
  notDone: number
  compliancePct: number | null
  completionPct: number | null
}

export function aggregatePathwayByMonth(rows: ClinicalPathwayRow[], year: number): ClinicalPathwayMonthly[] {
  return Array.from({ length: 12 }, (_, index) => {
    const month = index + 1
    const selected = rows.filter((row) => {
      const date = safeDate(row.admission_date)
      const status = String(row.status ?? '').toLowerCase()
      return (status === 'validated' || status === 'submitted' || status === 'ready') && date != null &&
        Number(date.slice(0, 4)) === year && Number(date.slice(5, 7)) === month
    }).map(calculatePathwayAuditMetrics)
    const expected = selected.reduce((sum, item) => sum + item.expected, 0)
    const filled = selected.reduce((sum, item) => sum + item.filled, 0)
    const done = selected.reduce((sum, item) => sum + item.done, 0)
    const notDone = selected.reduce((sum, item) => sum + item.notDone, 0)
    return {
      month, cases: selected.length, expected, filled, done, notDone,
      compliancePct: done + notDone ? round2((done / (done + notDone)) * 100) : null,
      completionPct: expected ? round2((filled / expected) * 100) : null,
    }
  })
}

export type ClinicalDeathAuditResultRow = {
  room_id?: number | null
  audit_type?: 'clinical' | 'death' | string
  review_period?: string | null
  review_json?: Record<string, any> | null
  review_phases?: Record<string, any> | null
  review_recommended_actions?: string | null
  review_learning_points?: string | null
  overall_care_score?: number | null
  care_issue_identified?: string | null
  contribution_to_outcome?: string | null
  avoidability_score?: number | null
  status?: string | null
  created_at?: string | null
  updated_at?: string | null
  validated_at?: string | null
}

export type OrdinalSummary = {
  n: number
  median: number | null
  q1: number | null
  q3: number | null
  distribution: Record<number, number>
}

export function summarizeOrdinal(values: number[], minimum: number, maximum: number): OrdinalSummary {
  const valid = values.filter((value) => Number.isFinite(value) && value >= minimum && value <= maximum)
  const distribution: Record<number, number> = {}
  for (let value = minimum; value <= maximum; value += 1) {
    distribution[value] = valid.filter((item) => item === value).length
  }
  return {
    n: valid.length,
    median: median(valid),
    q1: quantileNearestRank(valid, 0.25),
    q3: quantileNearestRank(valid, 0.75),
    distribution,
  }
}

export function aggregateClinicalDeathAudits(rows: ClinicalDeathAuditResultRow[], auditType: 'clinical' | 'death') {
  const scoped = rows.filter((row) =>
    String(row.audit_type ?? '') === auditType && String(row.status ?? '').toLowerCase() !== 'archived',
  )
  const statusCounts = { validated: 0, submitted: 0, ready: 0, draft: 0, reopened: 0, other: 0 }
  scoped.forEach((row) => {
    const status = String(row.status ?? '').toLowerCase()
    if (status === 'validated' || status === 'submitted' || status === 'ready' || status === 'draft' || status === 'reopened') statusCounts[status] += 1
    else statusCounts.other += 1
  })
  const validated = scoped.filter((row) => ['validated','submitted','ready'].includes(String(row.status ?? '').toLowerCase()))
  const phaseIds = ['admission', 'ongoing', 'procedure', 'perioperative', 'end_of_life']
  const phaseLabels = ['Admisi dan perawatan awal', 'Perawatan lanjutan', 'Perawatan selama prosedur', 'Perioperatif / perawatan prosedural', 'Akhir hayat / pemulangan']
  const phases = phaseIds.map((id, index) => {
    const values = validated.map((row) => row.review_json?.phases?.[id]).filter((item) =>
      item && item.notApplicable !== true && finiteNumber(item.score) != null,
    ).map((item) => Number(item.score))
    return { id, label: phaseLabels[index], summary: summarizeOrdinal(values, 1, 5) }
  })
  const overallScores = validated.map((row) => finiteNumber(row.overall_care_score)).filter((value): value is number => value != null)
  const careIssue = { yes: 0, no: 0, uncertain: 0, missing: 0 }
  validated.forEach((row) => {
    const value = String(row.care_issue_identified ?? '')
    if (value === 'yes' || value === 'no' || value === 'uncertain') careIssue[value] += 1
    else careIssue.missing += 1
  })
  const contribution = { yes: 0, no: 0, uncertain: 0, missing: 0 }
  const avoidabilityScores: number[] = []
  if (auditType === 'death') {
    validated.forEach((row) => {
      const value = String(row.contribution_to_outcome ?? '')
      if (value === 'yes' || value === 'no' || value === 'uncertain') contribution[value] += 1
      else contribution.missing += 1
      const score = finiteNumber(row.avoidability_score)
      if (score != null) avoidabilityScores.push(score)
    })
  }
  const createdActions = validated.filter((row) => String(row.review_json?.recommended_actions ?? '').trim().length >= 10).length
  const learningDocumented = validated.filter((row) => String(row.review_json?.learning_points ?? '').trim().length >= 10).length
  return {
    totalRecords: scoped.length,
    analyzedRecords: validated.length,
    validatedRecords: statusCounts.validated,
    statusCounts,
    overallScore: summarizeOrdinal(overallScores, 1, 5),
    careIssue,
    contribution,
    avoidability: summarizeOrdinal(avoidabilityScores, 1, 6),
    phases,
    createdActions,
    learningDocumented,
    latestInputAt: scoped.map((row) => row.created_at ?? row.updated_at ?? '').filter(Boolean).sort().at(-1) ?? null,
  }
}

export function aggregateClinicalDeathByValidationMonth(rows: ClinicalDeathAuditResultRow[], auditType: 'clinical' | 'death', year: number) {
  return Array.from({ length: 12 }, (_, index) => {
    const month = index + 1
    const selected = rows.filter((row) => {
      if (String(row.audit_type ?? '') !== auditType || String(row.status ?? '').toLowerCase() !== 'validated') return false
      const date = safeDate(row.validated_at)
      return date != null && Number(date.slice(0, 4)) === year && Number(date.slice(5, 7)) === month
    })
    return { month, validated: selected.length }
  })
}

export type IndicatorDiagnosis = {
  total: number
  draft: number
  noDate: number
  otherYear: number
  noValue: number
  notCountable: number
  /** Rincian notCountable. */
  needsProfileSetup: number
  optionMismatch: number
  invalidNumbers: number
  needsReview: number
  counted: number
  /** Kalimat awam: penyebab utama mengapa capaian kosong / sedikit. */
  reasons: string[]
}

/**
 * Menjelaskan mengapa catatan logbook sebuah unit tidak masuk perhitungan indikator.
 * Urutan pemeriksaan sama dengan calculateIndicatorResult, sehingga setiap catatan
 * dihitung tepat satu kali pada alasan pertama yang menggugurkannya.
 */
export function diagnoseIndicator(profile: IndicatorProfileForResults, rows: ResultRecord[], year: number): IndicatorDiagnosis {
  const d: IndicatorDiagnosis = { total: 0, draft: 0, noDate: 0, otherYear: 0, noValue: 0, notCountable: 0, needsProfileSetup: 0, optionMismatch: 0, invalidNumbers: 0, needsReview: 0, counted: 0, reasons: [] }
  let explicitExclusions = 0
  const kind = resolveMeasurementKind(profile)
  const direction = indicatorDirection(profile)
  const unitRows = profile.room_id == null ? rows : rows.filter((row) => Number(row.room_id) === Number(profile.room_id))
  const profileIssue = indicatorProfileIssue(profile)
  if (profileIssue) {
    d.total = unitRows.length
    d.notCountable = unitRows.length
    d.needsProfileSetup = unitRows.length
    d.reasons.push(profileIssue)
    return d
  }
  for (const row of unitRows) {
    d.total++
    const status = String(row.status ?? '').toLowerCase()
    if (status !== 'ready' && status !== 'validated') { d.draft++; continue }
    const date = recordDate(row)
    if (!date) { d.noDate++; continue }
    if (Number(date.slice(0, 4)) !== year) { d.otherYear++; continue }
    if (isOutpatientWaitingIndicator(profile.room_id, profile.code)) {
      if (extractObservation(profile, row, Number(date.slice(5, 7)))) d.counted++
      else d.noValue++
      continue
    }
    const values = (row.core_data ?? {}).indicator_values ?? {}
    const response = values[String(profile.code ?? '')] ?? values[String(profile.id ?? '')]
    if (!response || typeof response !== 'object') { d.noValue++; continue }
    const hasSourceValue = ['answer','code','source_code','source_value','source_label','numerator','denominator','value','minutes','time','start','end','occurrence','other_text'].some(key => {
      const value = response[key]
      return value != null && String(value).trim() !== ''
    })
    if (!hasSourceValue) { d.noValue++; continue }
    if (!extractObservation(profile, row, Number(date.slice(5, 7)))) {
      d.notCountable++
      const r = response as Record<string, any>
      const reviewStatus = String(r.review_status ?? '').trim().toLowerCase()
      const hasUnapprovedReview = !!reviewStatus && !['classified', 'not_required'].includes(reviewStatus)
      const hasNd = finiteNumber(r.numerator) != null || finiteNumber(r.denominator) != null
      const option = findOption(profile, r)
      const mapping = String(r.mapping_status ?? '').trim()
      if (r.resolution_action === 'source_text_exclusion' && reviewStatus === 'classified' && r.eligible === false && r.denominator === false) { explicitExclusions++; continue }
      if (hasUnapprovedReview) d.needsReview++
      else if (hasNd && (kind === 'ratio')) d.invalidNumbers++
      else if (hasNd && kind !== 'ratio') d.needsProfileSetup++
      else if ((r.answer != null || r.code != null) && !option) d.optionMismatch++
      else if (r.review_required === true || (mapping && mapping !== 'mapped')) d.needsReview++
      else if (option && !direction && typeof option.numerator !== 'boolean') d.needsProfileSetup++
      else d.invalidNumbers++
      continue
    }
    d.counted++
  }
  if (explicitExclusions) d.reasons.push(`${explicitExclusions} catatan dieksklusi oleh PMKP; tidak dihitung dalam numerator maupun denominator.`)
  if (!d.total) d.reasons.push('Belum ada catatan logbook untuk unit ini pada tahun ' + year + '.')
  if (d.draft) d.reasons.push(`${d.draft} catatan masih draf (belum dikirim), jadi belum dihitung.`)
  if (d.noDate) d.reasons.push(`${d.noDate} catatan tidak punya tanggal pelayanan yang terbaca.`)
  if (d.otherYear) d.reasons.push(`${d.otherYear} catatan bertanggal di luar tahun ${year}.`)
  if (d.noValue) d.reasons.push(`${d.noValue} catatan tidak mengisi indikator ${profile.code ?? ''} (kolom indikator kosong atau kode indikator di logbook berbeda dengan kode profil).`)
  if (d.needsProfileSetup) d.reasons.push(`${d.needsProfileSetup} catatan tidak bisa dihitung karena profil indikator belum lengkap: belum ada jenis pengukuran (mis. rasio N/D) atau arah indikator (positif/negatif) dan pilihan jawabannya belum ditandai mana yang masuk numerator. Lengkapi di Profil Indikator.`)
  if (d.optionMismatch) d.reasons.push(`${d.optionMismatch} catatan memakai pilihan jawaban yang tidak ada di profil indikator (label atau kode berbeda).`)
  if (d.needsReview) d.reasons.push(`${d.needsReview} catatan hasil impor Excel masih menunggu tinjauan pemetaan, jadi belum dihitung.`)
  if (d.invalidNumbers) d.reasons.push(`${d.invalidNumbers} catatan berisi angka yang tidak valid (mis. penyebut 0 atau pembilang lebih besar dari penyebut).`)
  return d
}

// S135: project the existing result, never recompute from raw records or guess missing values.
export function indicatorResultLineage(result: IndicatorResult, month: number | null, includeReady: boolean) {
  const monthly = month === null ? null : result.monthly.find(item => item.month === month)
  if (month !== null && !monthly) return null
  const profile = result.profile
  const text = (value: unknown): string | null => typeof value === 'string' && value.trim() ? value.trim() : null
  const version = typeof profile.version === 'number' && Number.isSafeInteger(profile.version) && profile.version > 0 ? profile.version : null
  const count = monthly ? monthly.denominator : result.annualDenominator
  return {
    version, profileYear: typeof profile.profile_year === 'number' && Number.isSafeInteger(profile.profile_year) ? profile.profile_year : null,
    grain: text(profile.measurement_grain), numeratorDefinition: text(profile.numerator_definition),
    denominatorDefinition: text(profile.denominator_definition),
    kind: result.kind, continuous: result.continuous, includeReady,
    // For continuous measures the engine's numerator is a placeholder, not a target count.
    numerator: result.continuous ? null : monthly ? monthly.numerator : result.annualNumerator,
    denominator: result.continuous ? null : count,
    measurementCount: result.continuous ? count : null,
    rate: result.continuous ? null : monthly ? monthly.rate : result.annualRate,
    mean: monthly ? monthly.mean : result.annualMean,
    targetAttainment: monthly ? monthly.targetAttainment : result.annualTargetAttainment,
    assessedMetric: result.continuous ? (usesContinuousAttainmentTarget(profile) ? 'target-attainment' : 'mean') : 'ratio',
    validatedRecords: monthly ? monthly.validatedRecords : result.validatedRecords,
    readyRecords: monthly ? monthly.readyRecords : result.readyRecords,
    observations: monthly ? monthly.observations : result.observations,
    profileIssue: indicatorProfileIssue(profile)
  }
}
