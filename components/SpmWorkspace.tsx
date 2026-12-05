'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAccessibleDialog } from '@/components/layout/useAccessibleDialog'
import {readWithDeadline,ReadDeadlineError} from '@/lib/ui/read-deadline'
import AsyncStatePanel from '@/components/AsyncStatePanel'
import ContinuumSummary from '@/components/workspace/ContinuumSummary'
import ContinuumReadGrid from '@/components/workspace/ContinuumReadGrid'
import ContinuumReadTable,{type ReadTableColumn} from '@/components/workspace/ContinuumReadTable'
import type {ReadGridColumn} from '@/lib/aureka/read-grid'
import WorkspaceTableViewport from '@/components/workspace/WorkspaceTableViewport'
import SpmExcelImportDialog from '@/components/SpmExcelImportDialog'
import SpmReportingMonitor from '@/components/SpmReportingMonitor'
import {reportingMonths,reportingFrequency,centralInpatient,reportingRoomApplicable,SPM_REPORTING_PRESETS} from '@/lib/aureka/spm-schedule'
import {latestClosedReportingPeriod,SPM_INPATIENT_ROOMS} from '@/lib/aureka/spm-reporting'
import { aurekaSupabase } from '@/lib/aureka/supabase'
import { readAllPages } from '@/lib/aureka/pagination'
import {parseSpmSharedSource,type SpmSharedSource} from '@/lib/aureka/spm-source-contract'
import { useLatestWorkspaceRequest } from '@/lib/ui/use-latest-workspace-request'
import { toUserFacingError } from '@/lib/ui/error-feedback'
import {
  aggregateSpmMonths,
  calculateSpmMonthly,
  type SpmIndicator,
} from '@/lib/aureka/spm-engine'

type Indicator = SpmIndicator & {
  id: string
  code: string
  profile_year: number
  group_name: string
  group_order: number
  indicator_order: number
  title: string
  target_text: string | null
  target_operator: string
  numerator_definition: string | null
  denominator_definition: string | null
  unit_of_measure: string | null
  owner_room_id: number | null
  source_mode: 'standalone' | 'quality_linked' | 'quality_denominator_linked'
  calculation_config: Record<string, any>
}
type Measurement = {
  id: string
  indicator_id: string
  profile_year: number
  period_month: number
  input_json: Record<string, unknown>
  status: 'draft' | 'submitted' | 'validated'
  notes: string | null
  updated_at: string
  room_id: number | null
}
type Room = { id: number; name: string; code: string }
type Tab = 'overview' | 'entry' | 'config' | 'monitor'

const q = () => aurekaSupabase.schema('aureka_quality')
const MONTHS = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember']
const METHODS = [
  { value: 'ratio', label: 'Rasio numerator / denominator' },
  { value: 'time_average', label: 'Rerata waktu atau durasi' },
  { value: 'score_to_percent', label: 'Skor rerata menjadi persentase' },
  { value: 'manual_value', label: 'Nilai tunggal / manual' },
  { value: 'no_event_rate', label: 'Proporsi tanpa kejadian (numerator / denominator)' },
] as const

function methodLabel(value: unknown) {
  return METHODS.find(item => item.value === value)?.label ?? 'Rasio numerator / denominator'
}
function asNumber(value: unknown): number | null {
  if (value == null || String(value).trim() === '') return null
  const n = Number(String(value).replace(',', '.'))
  return Number.isFinite(n) ? n : null
}
function fmtNumber(value: number | null | undefined, digits = 2) {
  if (value == null || !Number.isFinite(value)) return 'Belum ada data'
  return value.toLocaleString('id-ID', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}
function resultUnit(indicator: Indicator) {
  return String(indicator.calculation_config?.result_unit ?? indicator.unit_of_measure ?? '').toLowerCase()
}
function formatResult(indicator: Indicator, value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return 'Belum ada data'
  const unit = resultUnit(indicator)
  if (unit === 'persen' || unit === 'percentage') return fmtNumber(value) + '%'
  if (unit === 'proporsi' || unit === 'proportion') return fmtNumber(value * 100) + '%'
  const label = indicator.calculation_config?.result_unit || indicator.unit_of_measure
  return fmtNumber(value) + (label && !['nilai','proporsi'].includes(String(label).toLowerCase()) ? ' ' + label : '')
}
function formatTarget(indicator: Indicator) {
  const value = asNumber(indicator.target_value)
  const op = indicator.target_operator || '='
  if (value == null) return indicator.target_text || 'Target belum ditetapkan'
  const rawTarget = String(indicator.target_text ?? '').trim()
  if (rawTarget && /[A-Za-z()/]/.test(rawTarget)) return op + ' ' + rawTarget
  const unit = resultUnit(indicator)
  let shown = fmtNumber(value)
  if (unit === 'proporsi' || unit === 'proportion') shown = fmtNumber(value * 100) + '%'
  else if (unit === 'persen' || unit === 'percentage') shown += '%'
  else if (indicator.unit_of_measure && !['nilai','proporsi','persen'].includes(indicator.unit_of_measure.toLowerCase())) shown += ' ' + indicator.unit_of_measure
  return op + ' ' + shown
}
function statusText(status: string) {
  if (status === 'not_due') return 'Tidak terjadwal'
  if (status === 'not_applicable') return 'Tidak berlaku untuk unit'
  if (status === 'schedule_pending') return 'Jadwal perlu konfirmasi'
  if (status === 'provisional') return 'Hasil sementara'
  if (status === 'met') return 'Memenuhi'
  if (status === 'not_met') return 'Belum memenuhi'
  if (status === 'unassessed') return 'Target belum ditetapkan'
  if (status === 'invalid') return 'Perlu koreksi'
  return 'Belum ada data'
}
function sourceText(indicator: Indicator) {
  if (indicator.source_mode === 'quality_linked') return 'Indikator Mutu · baca-saja'
  if (indicator.source_mode === 'quality_denominator_linked') return 'Denominator Indikator Mutu · numerator SPM'
  return 'Logbook SPM mandiri'
}
function inputKeys(indicator: Indicator) {
  const method = indicator.calculation_config?.method ?? 'ratio'
  if (indicator.source_mode === 'quality_linked') return []
  if (indicator.source_mode === 'quality_denominator_linked') return ['numerator']
  if (method === 'no_event_rate') return ['numerator','denominator']
  if (method === 'score_to_percent') return ['score_mean', 'respondents']
  if (method === 'manual_value') return ['value']
  return ['numerator', 'denominator']
}

export default function SpmWorkspace({ role, currentRoomId, dataFirst=false }: { role: string | null; currentRoomId: number | null; dataFirst?:boolean }) {
  const initialYear = new Date().getFullYear()
  const [year, setYear] = useState(initialYear)
  const [yearDraft, setYearDraft] = useState(String(initialYear))
  const [month, setMonth] = useState(new Date().getMonth() + 1)
  const [importOpen, setImportOpen] = useState(false)
  const [openImportAfterYearLoad, setOpenImportAfterYearLoad] = useState(false)
  const [tab, setTab] = useState<Tab>('overview')
  const [groupFilter, setGroupFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [monitorOpened,setMonitorOpened] = useState(false)
  const [indicators, setIndicators] = useState<Indicator[]>([])
  const [measurements, setMeasurements] = useState<Measurement[]>([])
  const [rooms, setRooms] = useState<Room[]>([])
  const [selectedRoomId, setSelectedRoomId] = useState<number | null>(currentRoomId != null && [22,23,24,25,26,27].includes(Number(currentRoomId)) ? Number(currentRoomId) : null)
  const [annualDrafts, setAnnualDrafts] = useState<Record<string, string>>({})
  const [sourceSummary, setSourceSummary] = useState<SpmSharedSource | null>(null)
  const [reading, setLoading] = useState(true)
  const scope = JSON.stringify([year, role, currentRoomId])
  const beginLoad = useLatestWorkspaceRequest(scope)
  const readController = useRef<AbortController|null>(null)
  const [finishedScope, setFinishedScope] = useState('')
  const loading = reading || finishedScope !== scope
  const [saving, setSaving] = useState(false)
  const saveInFlight = useRef(false)
  const [error, setError] = useState('')
  const [sourceWarning, setSourceWarning] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState<Indicator | null>(null)
  const [editValues, setEditValues] = useState<Record<string, string>>({})
  const [editNotes, setEditNotes] = useState('')
  const [configuring, setConfiguring] = useState<Indicator | null>(null)
  const [configForm, setConfigForm] = useState<Record<string, string>>({})
  const editDialogRef = useAccessibleDialog<HTMLFormElement>({open:Boolean(editing),onClose:()=>{if(!saving&&!saveInFlight.current)setEditing(null)},closeOnEscape:!saving,lockScroll:true})
  const configDialogRef = useAccessibleDialog<HTMLFormElement>({open:Boolean(configuring),onClose:()=>{if(!saving&&!saveInFlight.current)setConfiguring(null)},closeOnEscape:!saving,lockScroll:true})

  const isManager = ['ADMIN','PMKP','MANAGEMENT','KABID','DIREKTUR'].includes(role || '')
  const fullMonitorScope = isManager || role === 'DEWAN_PENGAWAS'
  const canConfigure = role === 'ADMIN' || role === 'PMKP'
  const canImport = role === 'ADMIN' || role === 'PMKP'
  const canEdit = (indicator: Indicator) => {
    if (indicator.source_mode === 'quality_linked' || linkedOutsideScope(indicator)) return false
    if (indicator.group_name==='Instalasi Rawat Inap'&&activeRoomId!=null&&!reportingRoomApplicable(indicator,activeRoomId))return false
    const accessRoomId = indicator.group_name === 'Instalasi Rawat Inap' ? activeRoomId : indicator.owner_room_id
    if (indicator.group_name === 'Instalasi Rawat Inap' && accessRoomId == null) return isManager && (indicator.source_mode === 'quality_denominator_linked'||centralInpatient(indicator))
    return isManager || (role === 'PIC' && accessRoomId != null && rooms.some(room => Number(room.id) === Number(accessRoomId)))
  }

  const load = useCallback(async (quiet = false) => {
    const isCurrent = beginLoad()
    if (!isCurrent) return
    readController.current?.abort()
    const controller = new AbortController()
    readController.current = controller
    if (!quiet) setLoading(true)
    setError('')
    try {
      const { error: profileSetupError } = await q().rpc('ensure_spm_profile', { p_year: year })
      if (profileSetupError) throw profileSetupError
      if (!isCurrent()) return

      const [nextIndicators, nextMeasurements, sourceResult, roomResult] = await readWithDeadline(signal=>Promise.all([
        readAllPages<Indicator>((from, to) => q().from('spm_indicators').select('*').eq('profile_year', year).eq('is_active', true)
          .order('group_order').order('indicator_order').order('id').range(from, to).abortSignal(signal)),
        readAllPages<Measurement>((from, to) => q().from('spm_monthly_measurements')
          .select('id,indicator_id,profile_year,period_month,room_id,input_json,status,notes,updated_at').eq('profile_year', year)
          .order('id').range(from, to).abortSignal(signal)),
        readWithDeadline(()=>aurekaSupabase.functions.invoke('aureka-spm-source', {body:{year}}),signal,30_000).catch(error=>({data:null,error})),
        aurekaSupabase.from('master_rooms').select('id,name,code').eq('is_active', true).order('sort_order').abortSignal(signal),
      ]),controller.signal)
      if (!isCurrent()) return
      if (roomResult.error) throw roomResult.error
      let availableRooms = (roomResult.data ?? []) as Room[]
      if (!['ADMIN','PMKP','MANAGEMENT','KABID','DIREKTUR','DEWAN_PENGAWAS'].includes(role || '')) {
        const { data: authData, error: authError } = await readWithDeadline(()=>aurekaSupabase.auth.getUser(),controller.signal)
        if (authError) throw authError
        const userId=authData.user?.id
        if (!userId) throw new Error('Sesi login tidak tersedia. Silakan masuk kembali.')
        const { data: assignments, error: assignmentError } = await readWithDeadline(signal=>aurekaSupabase.schema('aureka_system').from('user_room_assignments')
          .select('room_id').eq('user_id', userId).eq('is_active', true).abortSignal(signal),controller.signal)
        if (assignmentError) throw assignmentError
        const allowed = new Set((assignments ?? []).map(item => Number(item.room_id)))
        if (currentRoomId != null) allowed.add(Number(currentRoomId))
        availableRooms = availableRooms.filter(room => allowed.has(Number(room.id)))
      }
      if (!isCurrent()) return
      setIndicators(nextIndicators)
      setMeasurements(nextMeasurements)
      setRooms(availableRooms)
      try{
        if(sourceResult.error)throw sourceResult.error
        setSourceSummary(parseSpmSharedSource(sourceResult.data,year))
        setSourceWarning('')
      }catch{
        setSourceSummary(null)
        setSourceWarning('Sumber Indikator Mutu belum tersedia atau definisinya belum konsisten. Pengukuran SPM mandiri tetap tersedia.')
      }
    } catch (cause) {
      if (!isCurrent()||controller.signal.aborted) return
      setError(cause instanceof ReadDeadlineError?cause.message:toUserFacingError(cause, { fallback: 'Data SPM belum dapat dimuat. Periksa koneksi dan hak akses.' }))
    } finally {
      if(readController.current===controller)readController.current=null
      if (isCurrent()) { setFinishedScope(scope); setLoading(false) }
    }
  }, [beginLoad, scope, year, role, currentRoomId])

  useEffect(() => { void load(); return()=>readController.current?.abort() }, [load])
  useEffect(() => { setYearDraft(String(year)) }, [year])
  useEffect(() => {
    if (!openImportAfterYearLoad || loading) return
    if (error) {
      setOpenImportAfterYearLoad(false)
      return
    }
    if (indicators.length > 0 && indicators.every(item => Number(item.profile_year) === year)) {
      setOpenImportAfterYearLoad(false)
      setImportOpen(true)
    }
  }, [openImportAfterYearLoad, loading, error, indicators, year])

  const commitYear = () => {
    if (saving || editing || configuring || importOpen) return false
    const nextYear = Number(yearDraft.trim())
    if (!Number.isInteger(nextYear) || nextYear < 1900 || nextYear > 2200) {
      setYearDraft(String(year))
      setNotice('Tahun SPM harus berupa bilangan bulat antara 1900 dan 2200.')
      return false
    }
    setYearDraft(String(nextYear))
    setNotice('')
    if (nextYear !== year) setYear(nextYear)
    return true
  }

  const openXlsxImport = () => {
    if (saving || loading || editing || configuring) return
    const nextYear = Number(yearDraft.trim())
    if (!Number.isInteger(nextYear) || nextYear < 1900 || nextYear > 2200) {
      setYearDraft(String(year))
      setNotice('Tahun SPM harus berupa bilangan bulat antara 1900 dan 2200.')
      return
    }
    setYearDraft(String(nextYear))
    if (nextYear !== year) {
      setOpenImportAfterYearLoad(true)
      setYear(nextYear)
      return
    }
    if (loading || indicators.length === 0 || indicators.some(item => Number(item.profile_year) !== nextYear)) {
      setOpenImportAfterYearLoad(true)
      void load()
      return
    }
    setImportOpen(true)
  }

  const measurementMap = useMemo(() => {
    const map = new Map<string, Measurement>()
    measurements.forEach(item => map.set(item.indicator_id + ':' + item.period_month + ':' + (item.room_id ?? 'all'), item))
    return map
  }, [measurements])

  const groups = useMemo(() => {
    const seen = new Map<string, number>()
    indicators.forEach(item => seen.set(item.group_name, item.group_order))
    return Array.from(seen.entries()).sort((a,b) => a[1] - b[1]).map(([name]) => name)
  }, [indicators])

  const inpatientRoomIds: readonly number[] = SPM_INPATIENT_ROOMS
  const activeRoomId = selectedRoomId
  const linkedOutsideScope = (indicator: Indicator) => indicator.group_name === 'Instalasi Rawat Inap' && activeRoomId != null && (indicator.source_mode !== 'standalone'||!reportingRoomApplicable(indicator,activeRoomId))
  const scheduled=(indicator:Indicator,m:number)=>reportingMonths(indicator)?.includes(m)??true
  const measurementKey = (indicator: Indicator, monthNumber: number) => indicator.id + ':' + monthNumber + ':' + ((indicator.group_name === 'Instalasi Rawat Inap' ? activeRoomId : null) ?? 'all')
  const measurementFor = (indicator: Indicator, monthNumber: number): Measurement | undefined => {
    if (indicator.group_name === 'Instalasi Rawat Inap' && activeRoomId == null) {
      if(centralInpatient(indicator))return isManager?measurementMap.get(indicator.id+':'+monthNumber+':all'):undefined
      const unitRows = inpatientRoomIds.filter(id=>reportingRoomApplicable(indicator,id)&&rooms.some(room=>Number(room.id)===id)).map(roomId => measurementMap.get(indicator.id + ':' + monthNumber + ':' + roomId)).filter(Boolean) as Measurement[]
      if (indicator.source_mode !== 'standalone' || !unitRows.length) return isManager ? measurementMap.get(indicator.id + ':' + monthNumber + ':all') : undefined
      const usable = unitRows.filter(row => calculateSpmMonthly(indicator,row.input_json,null,monthNumber).value != null)
      if (!usable.length || indicator.calculation_config?.method === 'manual_value') return undefined
      const input: Record<string, number> = {}
      const keys = inputKeys(indicator)
      for (const key of keys) {
        if (key === 'score_mean') {
          const respondents = usable.reduce((sum,row) => sum + Number(row.input_json.respondents ?? 0), 0)
          input.score_mean = respondents > 0 ? usable.reduce((sum,row) => sum + Number(row.input_json.score_mean ?? 0) * Number(row.input_json.respondents ?? 0), 0) / respondents : 0
          input.respondents = respondents
        } else if (key !== 'respondents' || !keys.includes('score_mean')) input[key] = usable.reduce((sum,row) => sum + Number(row.input_json[key] ?? 0), 0)
      }
      return { ...usable[0], input_json: input, room_id: null, status: usable.length === inpatientRoomIds.filter(id=>reportingRoomApplicable(indicator,id)).length && usable.every(row => row.status === 'validated') ? 'validated' : 'submitted' }
    }
    return measurementMap.get(measurementKey(indicator, monthNumber))
  }

  useEffect(() => {
    if (selectedRoomId != null && inpatientRoomIds.includes(Number(selectedRoomId)) && rooms.some(room => Number(room.id) === Number(selectedRoomId))) return
    if (selectedRoomId == null && isManager) return
    const preferred = currentRoomId != null && inpatientRoomIds.includes(Number(currentRoomId)) && rooms.some(room => Number(room.id) === Number(currentRoomId))
      ? Number(currentRoomId)
      : rooms.find(room => inpatientRoomIds.includes(Number(room.id)))?.id ?? null
    setSelectedRoomId(preferred == null ? null : Number(preferred))
  }, [rooms, selectedRoomId, currentRoomId, isManager])

  const annualDraftKey = (indicator: Indicator, monthNumber: number, key: string) =>
    year + ':' + measurementKey(indicator, monthNumber) + ':' + key

  const calculations = useMemo(() => {
    const monthly = new Map<string, ReturnType<typeof calculateSpmMonthly>>()
    const annual = new Map<string, ReturnType<typeof aggregateSpmMonths>>()
    for (const indicator of indicators) {
      const months = Array.from({ length: 12 }, (_, index) => {
        const m = index + 1
        const saved = measurementFor(indicator, m)
        const input = saved?.input_json ?? {}
        const applicable = !linkedOutsideScope(indicator) && scheduled(indicator,m)
        const monthResult = calculateSpmMonthly(indicator, applicable ? input : {}, applicable ? sourceSummary : null, m)
        monthly.set(indicator.id + ':' + m, monthResult)
        return monthResult
      })
      annual.set(indicator.id, aggregateSpmMonths(indicator, months.filter(row=>scheduled(indicator,row.month))))
    }
    return { monthly, annual }
  }, [indicators, measurementMap, sourceSummary, selectedRoomId, rooms, isManager])

  const scopedIndicators = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('id-ID')
    return indicators.filter(item =>
      (groupFilter === 'all' || item.group_name === groupFilter) &&
      (!term || item.title.toLocaleLowerCase('id-ID').includes(term) || item.code.toLowerCase().includes(term) || item.group_name.toLocaleLowerCase('id-ID').includes(term)),
    )
  }, [indicators, groupFilter, search])

  const displayStatus = (indicator: Indicator, annual = false) => {
    if (linkedOutsideScope(indicator)) return 'not_applicable'
    if(reportingMonths(indicator)===null)return 'schedule_pending'
    if(!annual&&!scheduled(indicator,month)||annual&&reportingMonths(indicator)?.length===0)return 'not_due'
    const result = annual ? calculations.annual.get(indicator.id) : calculations.monthly.get(indicator.id + ':' + month)
    if (result?.status === 'invalid') return 'invalid'
    if (result?.value != null && indicator.source_mode !== 'standalone') return 'provisional'
    if (result?.value != null && indicator.group_name==='Instalasi Rawat Inap' && activeRoomId==null && !centralInpatient(indicator)) {
      const periods=annual?Array.from({length:12},(_,i)=>i+1).filter(m=>calculations.monthly.get(indicator.id+':'+m)?.value!=null):[month]
      if(periods.some(m=>inpatientRoomIds.filter(id=>reportingRoomApplicable(indicator,id)).some(id=>{const row=measurementMap.get(indicator.id+':'+m+':'+id);return !row||calculateSpmMonthly(indicator,row.input_json,null,m).value==null}))) return 'provisional'
    }
    return result?.status ?? 'no_data'
  }
  const visibleIndicators = tab === 'overview' && statusFilter !== 'all' ? scopedIndicators.filter(item => displayStatus(item) === statusFilter) : scopedIndicators
  const currentStats = useMemo(() => {
    const values = scopedIndicators.map(item => displayStatus(item))
    return {
      total: values.filter(v=>!['not_due','not_applicable','schedule_pending'].includes(v)).length,
      excluded: values.filter(v=>['not_due','not_applicable','schedule_pending'].includes(v)).length,
      provisional: values.filter(value => value === 'provisional').length,
      met: values.filter(value => value === 'met').length,
      notMet: values.filter(value => value === 'not_met').length,
      noData: values.filter(value => value === 'no_data').length,
      invalid: values.filter(value => value === 'invalid').length,
      unassessed: values.filter(value => value === 'unassessed').length,
    }
  }, [scopedIndicators, calculations, month, selectedRoomId])

  const annualStats = useMemo(() => {
    const values = scopedIndicators.map(item => displayStatus(item,true))
    return { total: values.filter(v=>!['not_due','not_applicable','schedule_pending'].includes(v)).length, excluded: values.filter(v=>['not_due','not_applicable','schedule_pending'].includes(v)).length, provisional: values.filter(value => value === 'provisional').length, met: values.filter(value => value === 'met').length, notMet: values.filter(value => value === 'not_met').length, noData: values.filter(value => value === 'no_data').length, invalid: values.filter(value => value === 'invalid').length, unassessed: values.filter(value => value === 'unassessed').length }
  }, [scopedIndicators, calculations, selectedRoomId, month])
  const displayStats = tab === 'entry' ? annualStats : currentStats

  const openEdit = (indicator: Indicator) => {
    const saved = measurementMap.get(measurementKey(indicator, month))
    const initial = saved?.input_json ?? {}
    const values: Record<string, string> = {}
    inputKeys(indicator).forEach(key => { values[key] = initial[key] == null ? '' : String(initial[key]) })
    setEditValues(values)
    setEditNotes(saved?.notes ?? '')
    if (!canEdit(indicator)) return
    setEditing(indicator)
    setNotice('')
  }

  const validateMeasurement = (indicator: Indicator, input: Record<string, number>, periodMonth: number) => {
    const method = indicator.calculation_config?.method ?? 'ratio'
    if (indicator.source_mode === 'quality_denominator_linked') {
      const denominator = sourceSummary?.falls?.find(item => Number(item.month) === periodMonth)?.denominator
      return denominator != null && denominator > 0 && input.numerator > denominator
        ? 'Numerator tidak boleh melebihi denominator dari Indikator Mutu.' : ''
    }
    if (['ratio', 'time_average', 'no_event_rate'].includes(method) && !(input.denominator > 0)) return 'Denominator harus lebih besar dari nol.'
    if (calculateSpmMonthly(indicator,input,sourceSummary,periodMonth).status === 'invalid') return 'Nilai pengukuran tidak sesuai dengan formula atau satuan indikator.'
    if (method === 'score_to_percent') {
      if (!(input.respondents > 0)) return 'Jumlah responden harus lebih besar dari nol.'
      const scale = Number(indicator.calculation_config?.scale_max ?? 4)
      if (input.score_mean > scale) return 'Skor melebihi skala maksimum pengukuran.'
    }
    return ''
  }

  const saveMeasurement = async () => {
    if (!editing || saving || saveInFlight.current || loading || error || !canEdit(editing)||!scheduled(editing,month)) return
    const next: Record<string, number> = {}
    for (const key of inputKeys(editing)) {
      const value = asNumber(editValues[key])
      if (value == null || value < 0) {
        setNotice('Lengkapi seluruh angka dengan nilai numerik yang valid dan tidak negatif.')
        return
      }
      next[key] = value
    }
    const issue = validateMeasurement(editing, next, month)
    if (issue) { setNotice(issue); return }
    saveInFlight.current = true; setSaving(true)
    setNotice('')
    try {
      const { data: authData, error: authError } = await aurekaSupabase.auth.getUser()
      if (authError) throw authError
      if (!authData.user) throw new Error('Sesi login tidak tersedia. Silakan masuk kembali.')
      const { error: saveError } = await q().from('spm_monthly_measurements').upsert({
        indicator_id: editing.id,
        profile_year: year,
        period_month: month,
        room_id: editing.group_name === 'Instalasi Rawat Inap' ? activeRoomId : null,
        input_json: next,
        status: 'submitted',
        notes: editNotes.trim() || null,
        entered_by: authData.user.id,
        updated_by: authData.user.id,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'indicator_id,profile_year,period_month,room_id' })
      if (saveError) throw saveError
      setEditing(null)
      setNotice('Pengukuran SPM berhasil disimpan.')
      await load(true)
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String((cause as any)?.message || cause)
      setNotice(/row-level security|permission|not allowed/i.test(message)
        ? 'Akun tidak memiliki kewenangan untuk mengubah indikator SPM pada kelompok ini.'
        : 'Pengukuran belum berhasil disimpan. Periksa koneksi dan migrasi SPM.')
    } finally {
      saveInFlight.current = false; setSaving(false)
    }
  }

  const saveAnnualMeasurements = async () => {
    if (saving || saveInFlight.current || loading || error) return
    const payload: Array<Record<string, unknown>> = []
    const savedDraftKeys: string[] = []
    for (const indicator of indicators) {
      if (!canEdit(indicator) || indicator.source_mode === 'quality_linked') continue
      const isInpatient = indicator.group_name === 'Instalasi Rawat Inap'
      const roomId = isInpatient ? activeRoomId : null
      if (isInpatient && (roomId == null) !== (indicator.source_mode === 'quality_denominator_linked'||centralInpatient(indicator))) continue
      for (let m = 1; m <= 12; m++) {
        if(!scheduled(indicator,m))continue
        const keys = inputKeys(indicator)
        const draftKeys = keys.map(key => annualDraftKey(indicator, m, key))
        if (!draftKeys.some(key => key in annualDrafts)) continue
        const existing = measurementMap.get(measurementKey(indicator, m))
        const input: Record<string, number> = {}
        const label = indicator.code + ' bulan ' + MONTHS[m - 1] + '. '
        for (const key of keys) {
          const value = asNumber(annualDrafts[annualDraftKey(indicator, m, key)] ?? existing?.input_json?.[key])
          if (value == null || value < 0) { setNotice(label + 'Lengkapi seluruh parameter dengan angka yang valid dan tidak negatif.'); return }
          input[key] = value
        }
        const issue = validateMeasurement(indicator, input, m)
        if (issue) { setNotice(label + issue); return }
        savedDraftKeys.push(...draftKeys)
        if (existing && keys.every(key => asNumber(existing.input_json[key]) === input[key])) continue
        payload.push({ indicator_id: indicator.id, profile_year: year, period_month: m, room_id: roomId, input_json: input, status: 'submitted', notes: existing?.notes ?? null })
      }
    }
    if (!payload.length) { setNotice('Tidak ada perubahan nilai tahunan yang perlu disimpan.'); return }
    saveInFlight.current = true; setSaving(true); setNotice('')
    try {
      const { data: authData, error: authError } = await aurekaSupabase.auth.getUser()
      if (authError) throw authError
      const userId = authData.user?.id
      if (!userId) throw new Error('Sesi login tidak tersedia. Silakan masuk kembali.')
      const updatedAt = new Date().toISOString()
      const { error: saveError } = await q().from('spm_monthly_measurements').upsert(
        payload.map(row => ({ ...row, entered_by: userId, updated_by: userId, updated_at: updatedAt })),
        { onConflict: 'indicator_id,profile_year,period_month,room_id' },
      )
      if (saveError) throw saveError
      setAnnualDrafts(current => {
        const next = { ...current }
        for (const key of savedDraftKeys) delete next[key]
        return next
      })
      setNotice(payload.length + ' pengukuran bulanan berhasil disimpan. Status: Menunggu Verifikasi.')
      await load(true)
    } catch (cause) {
      setNotice(toUserFacingError(cause, { fallback: 'Penyimpanan tahunan gagal. Periksa koneksi dan hak akses.' }))
    } finally { saveInFlight.current = false; setSaving(false) }
  }

  const openConfig = (indicator: Indicator) => {
    if (!canConfigure) return
    const cfg = indicator.calculation_config ?? {}
    setConfigForm({
      owner_room_id: String(indicator.owner_room_id ?? ''),
      reporting_months: reportingMonths(indicator)?.join(',') ?? 'unknown',
      method: String(cfg.method ?? 'ratio'),
      multiplier: String(cfg.multiplier ?? 1),
      scale_max: String(cfg.scale_max ?? 4),
      aggregation: String(cfg.aggregation ?? 'weighted_ratio'),
      result_unit: String(cfg.result_unit ?? indicator.unit_of_measure ?? 'proporsi'),
      target_operator: String(indicator.target_operator ?? '='),
      target_value: indicator.target_value == null ? '' : String(indicator.target_value),
      target_text: String(indicator.target_text ?? ''),
      unit_of_measure: String(indicator.unit_of_measure ?? ''),
      numerator_definition: String(indicator.numerator_definition ?? ''),
      denominator_definition: String(indicator.denominator_definition ?? ''),
    })
    setConfiguring(indicator)
    setNotice('')
  }

  const saveConfig = async () => {
    if (!configuring || !canConfigure || saving || saveInFlight.current) return
    const multiplier = asNumber(configForm.multiplier)
    const targetValue = configForm.target_value.trim() === '' ? null : asNumber(configForm.target_value)
    if (multiplier == null || multiplier <= 0 || (configForm.target_value.trim() !== '' && targetValue == null)) {
      setNotice('Pengali dan target harus berupa angka yang valid.')
      return
    }
    const method = configuring.source_mode === 'quality_linked'
      ? 'ratio'
      : configuring.source_mode === 'quality_denominator_linked'
        ? 'no_event_rate'
        : configForm.method
    const calculationConfig = {
      ...(configuring.calculation_config ?? {}),
      method,
      reporting_months:configForm.reporting_months==='unknown'?null:configForm.reporting_months===''?[]:configForm.reporting_months.split(',').map(Number),
      multiplier,
      scale_max: asNumber(configForm.scale_max) ?? 4,
      aggregation: configForm.aggregation,
      result_unit: configForm.result_unit.trim() || configForm.unit_of_measure.trim() || 'nilai',
    }
    saveInFlight.current = true; setSaving(true)
    setNotice('')
    try {
      const { error: configError } = await q().from('spm_indicators').update({
        ...(configuring.group_name !== 'Instalasi Rawat Inap' ? {owner_room_id: configForm.owner_room_id ? Number(configForm.owner_room_id) : null} : {}),
        calculation_config: calculationConfig,
        target_operator: configForm.target_operator,
        target_value: targetValue,
        target_text: configForm.target_text.trim() || null,
        unit_of_measure: configForm.unit_of_measure.trim() || null,
        numerator_definition: configForm.numerator_definition.trim() || null,
        denominator_definition: configForm.denominator_definition.trim() || null,
        updated_by: (await aurekaSupabase.auth.getUser()).data.user?.id ?? null,
        updated_at: new Date().toISOString(),
      }).eq('id', configuring.id)
      if (configError) throw configError
      setConfiguring(null)
      setNotice('Konfigurasi perhitungan berhasil diperbarui.')
      await load(true)
    } catch {
      setNotice('Konfigurasi belum dapat disimpan. Pastikan akun Admin/PMKP dan migrasi SPM aktif.')
    } finally {
      saveInFlight.current = false; setSaving(false)
    }
  }

  if (loading) return <AsyncStatePanel state="loading" title="Memuat Standar Pelayanan Minimal" description="Mengambil master indikator, pengukuran, dan sumber data mutu." compact />
  if (error) return <AsyncStatePanel state="error" title="Modul SPM belum siap" description={error} retrying={loading} onRetry={() => void load()} compact />

  const monthlyStatus=(indicator:Indicator)=>{
    return statusText(displayStatus(indicator))
  }
  // Do not compare unlike numerical units (percentage, duration, count) in a single sort.
  const monthlyColumns:readonly ReadGridColumn<Indicator>[]=[
    {id:'code',label:'Kode',value:r=>r.code},{id:'title',label:'Indikator',value:r=>r.title},
    {id:'group',label:'Kelompok',value:r=>r.group_name},{id:'status',label:'Status',value:monthlyStatus},
    {id:'source',label:'Sumber',value:sourceText}
  ]
  const monthlyDisplay:readonly ReadTableColumn<Indicator>[]=[
    {id:'code',label:'Kode',required:true,cell:r=><code>{r.code}</code>},
    {id:'title',label:'Indikator / kelompok',required:true,cell:r=><><strong>{r.title}</strong><small>{r.group_name} · {reportingFrequency(r)}</small></>},
    {id:'achievement',label:'Capaian',required:true,cell:indicator=>{const linkedUnsupported=indicator.source_mode!=='standalone'&&indicator.group_name==='Instalasi Rawat Inap'&&activeRoomId!=null;return linkedUnsupported?'Sumber per unit belum dipetakan':linkedOutsideScope(indicator)?'Tidak berlaku untuk unit ini':!scheduled(indicator,month)?'Tidak terjadwal':formatResult(indicator,calculations.monthly.get(indicator.id+':'+month)?.value)}},
    {id:'target',label:'Target',required:true,cell:formatTarget},
    {id:'status',label:'Status',required:true,cell:monthlyStatus},
    {id:'source',label:'Sumber',cell:sourceText},
    {id:'verification',label:'Verifikasi',required:true,cell:r=>{if(r.source_mode!=='standalone')return 'Sumber terhubung'; const saved=measurementFor(r,month);return saved?.status==='validated'?'Tervalidasi':saved?.status==='submitted'?'Menunggu verifikasi':saved?.status==='draft'?'Draf':'-'}},
    {id:'action',label:'Aksi',required:true,cell:r=>canEdit(r)&&scheduled(r,month)?<button className="spmAction" type="button" onClick={()=>openEdit(r)}>{measurementFor(r,month)?'Ubah data':'Isi data'}</button>:<span className="spmLocked">Baca-saja</span>}
  ]
  return (
    <section className="spmWorkspace">
      <header className="spmHero">
        <div>

          <h1>{tab === 'entry' ? 'Logbook Standar Pelayanan Minimal' : 'Standar Pelayanan Minimal'}</h1>
          <p>Pantau pemenuhan standar pelayanan rumah sakit.</p>
        </div>
        <div className="spmHeroFilters">
          <label>Tahun
            <input
              type="number"
              inputMode="numeric"
              min={1900}
              max={2200}
              step={1}
              value={yearDraft}
              disabled={saving || !!editing || !!configuring || importOpen}
              onChange={event => setYearDraft(event.target.value)}
              onBlur={commitYear}
              onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); commitYear() } }}
              aria-label="Tahun pengukuran SPM"
            />
          </label>
          {(tab === 'overview' || tab === 'monitor') && <label>Bulan
            <select value={month} disabled={saving || !!editing} onChange={event => setMonth(Number(event.target.value))}>
              {MONTHS.map((name,index) => <option key={name} value={index+1}>{name}</option>)}
            </select>
          </label>}
          {canImport && <button type="button" className="spmPrimary spmUploadButton" onClick={openXlsxImport}>Unggah XLSX</button>}
        </div>
      </header>

      {sourceWarning && <div className="spmNotice warning">{sourceWarning}</div>}
      {!loading&&sourceSummary&&<div className="spmNotice" role="status"><strong>Data sementara:</strong> capaian visite merupakan gabungan lintas unit; penyebut pasien jatuh masih dihitung per catatan rawat inap, bukan per pasien berbeda. <details className="workspaceUserHelp"><summary>Rincian sumber perhitungan</summary><p>Visite memakai 11 profil indikator mutu. {sourceSummary.visite.reduce((n,m)=>n+m.ready_records,0).toLocaleString('id-ID')} catatan siap ditinjau dan {sourceSummary.visite.reduce((n,m)=>n+m.validated_records,0).toLocaleString('id-ID')} catatan tervalidasi masuk perhitungan. Rekap ini bukan capaian per unit.</p></details></div>}
      {notice && <div className="spmNotice" role="status">{notice}</div>}

      {tab!=='monitor' && <ContinuumSummary enabled={dataFirst} label="Ringkasan capaian SPM"><div className="spmKpis">
        <article><span>Indikator terjadwal dalam cakupan</span><strong>{displayStats.total}</strong><small>{displayStats.excluded} tidak terjadwal, tidak berlaku atau perlu konfirmasi</small></article>
        <article className="positive"><span>Memenuhi target (numerik)</span><strong>{displayStats.met}</strong><small>{tab === 'entry' ? 'Agregat Januari–Desember' : MONTHS[month-1]}</small></article>
        <article className="negative"><span>Belum memenuhi target</span><strong>{displayStats.notMet}</strong><small>Perlu tindak lanjut</small></article>
        <article><span>Belum ada data</span><strong>{displayStats.noData}</strong><small>{displayStats.invalid} perlu koreksi · {displayStats.unassessed} tanpa target · {displayStats.provisional} hasil sementara</small></article>
      </div></ContinuumSummary>}

      <nav className="spmTabs" aria-label="Navigasi Standar Pelayanan Minimal">
        {([
          ['overview','Capaian bulanan'],
          ['monitor','Monitoring pelaporan'],
          ['entry','Rekap & input tahunan'],
          ['config','Master indikator'],
        ] as Array<[Tab,string]>).map(([id,label]) =>
          <button type="button" key={id} className={tab===id?'active':''} aria-current={tab===id?'page':undefined} disabled={saving} onClick={() => {if(id==='monitor'&&!monitorOpened){const latest=latestClosedReportingPeriod();if(year===initialYear&&latest.year===year)setMonth(latest.month);setMonitorOpened(true)}setTab(id)}}>{label}</button>
        )}
      </nav>

      {tab!=='monitor' && <div className="spmFilters">
        <label>Kelompok pelayanan
          <select value={groupFilter} disabled={saving || !!editing} onChange={event => setGroupFilter(event.target.value)}>
            <option value="all">Seluruh kelompok pelayanan</option>
            {groups.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        {(groupFilter === 'Instalasi Rawat Inap' || groupFilter === 'all') && rooms.some(room=>inpatientRoomIds.includes(Number(room.id))) && <label>Cakupan rawat inap
          <select value={selectedRoomId ?? 'all'} disabled={saving || !!editing} onChange={event => setSelectedRoomId(event.target.value === 'all' ? null : Number(event.target.value))}>
            {(isManager || rooms.filter(room => inpatientRoomIds.includes(Number(room.id))).length > 1) && <option value="all">Rekap unit yang dapat diakses</option>}
            <option value="" disabled>Pilih unit rawat inap</option>
            {rooms.filter(room => inpatientRoomIds.includes(Number(room.id))).map(room => <option key={room.id} value={room.id}>{room.name}</option>)}
          </select>
        </label>}
        <label className="spmSearch">Cari indikator
          <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Nama atau kode indikator..." />
        </label>
        {tab==='overview' && <label>Status capaian<select value={statusFilter} onChange={event=>setStatusFilter(event.target.value)}>{[['all','Semua status'],['met','Memenuhi target'],['not_met','Belum memenuhi'],['no_data','Belum ada data'],['invalid','Perlu koreksi'],['unassessed','Tanpa target'],['provisional','Hasil sementara'],['not_due','Tidak terjadwal'],['not_applicable','Tidak berlaku'],['schedule_pending','Jadwal perlu konfirmasi']].map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>}
        <span className="spmCount">{visibleIndicators.length} dari {indicators.length} indikator</span>
      </div>}

      {tab==='monitor' && <SpmReportingMonitor key={year+":"+month} year={year} month={month} indicators={indicators} measurements={measurements} rooms={rooms} canConfigure={canConfigure} fullScope={fullMonitorScope} onRefresh={()=>void load()} onOpenIndicator={(i,roomId)=>{setGroupFilter(i.group_name);setSearch(i.code);setStatusFilter('all');if(i.group_name==='Instalasi Rawat Inap')setSelectedRoomId(roomId||null);setTab('overview')}} onConfigure={i=>{const item=indicators.find(row=>row.id===i.id);if(item)openConfig(item)}}/>}

      {tab === 'overview' && (
        <div className="spmOverview">
          <div className="spmOverviewIntro">
            <div><strong>Capaian {MONTHS[month-1]} {year}</strong><span>Status target numerik berbeda dari status verifikasi. Data kosong tidak dianggap 0%. Rekap rawat inap hanya mencakup unit yang dapat diakses.</span></div>

          </div>
          <div className="spmOverviewActions" style={{display:'flex',gap:8,flexWrap:'wrap'}}>
            <button type="button" className="spmPrimary" onClick={() => {setGroupFilter('all');setTab('entry')}}>Lihat Rekapan SPM</button>
            {canConfigure && <button type="button" className="spmSecondary" onClick={() => setTab('config')}>Lihat Konfigurasi Perhitungan</button>}
          </div>
          {<ContinuumReadGrid key={JSON.stringify([year,month,activeRoomId,groupFilter,statusFilter,search])} rows={visibleIndicators} columns={monthlyColumns} display={monthlyDisplay} label="Kontrol capaian SPM" showSearch={false}>{(page,_filtered,keys)=><WorkspaceTableViewport dataFirst label="Capaian SPM bulanan" className="spmTableScroll"><ContinuumReadTable rows={page} columns={monthlyDisplay} keys={keys} rowKey={r=>r.id} marker disableDomSort empty="Tidak ada indikator sesuai filter."/></WorkspaceTableViewport>}</ContinuumReadGrid>}
          <ContinuumSummary enabled={dataFirst} label="Ringkasan kelompok pelayanan"><div className="spmGroupGrid">
            {groups.filter(name => groupFilter==='all' || name===groupFilter).map(name => {
              const items = scopedIndicators.filter(item => item.group_name === name && !['not_due','not_applicable','schedule_pending'].includes(displayStatus(item)))
              const met = items.filter(item => displayStatus(item)==='met').length
              const missing = items.filter(item => displayStatus(item)==='no_data').length
              return <button type="button" key={name} className="spmGroupCard" onClick={() => {setGroupFilter(name);setStatusFilter('all')}}>
                <span>{name}</span><strong>{met} / {items.length}</strong><small>{missing} belum ada data</small>
                <span className="spmMiniTrack"><i style={{width:(items.length ? met/items.length*100 : 0)+'%'}} /></span>
              </button>
            })}
          </div></ContinuumSummary>
        </div>
      )}

      {(tab === 'entry' || tab === 'config') && (
        <div className="spmTablePanel">
          <div className="spmTableHead">
            <div><strong>{tab==='entry'?'Lembar kerja tahunan':'Master dan aturan perhitungan'}</strong><span>{tab==='entry'?'Januari–Desember ditampilkan sekaligus. Perubahan dapat disimpan dalam satu kali proses.':'Metode awal dapat disesuaikan oleh Admin/PMKP.'}</span></div>
            {tab==='entry' && <button type="button" className="spmPrimary" disabled={saving || (groupFilter==='Instalasi Rawat Inap' && activeRoomId==null && !isManager)} onClick={() => void saveAnnualMeasurements()}>{saving?'Menyimpan…':'Simpan perubahan tahunan'}</button>}
            {tab==='config' && !canConfigure && <span className="spmInfoTag">Baca-saja · Admin/PMKP dapat mengubah</span>}
          </div>
          <div className="spmTableScroll">
            <table>
              <thead><tr>
                <th>Kode</th><th>Indikator / kelompok</th>
                {tab==='entry' ? <>{MONTHS.map(name => <th key={name}>{name.slice(0,3)}</th>)}<th>Capaian tahunan</th><th>Target</th><th>Sumber</th></> : <><th>Target</th><th>Metode aktif</th><th>Definisi N / D</th><th>Penanggung jawab</th><th>Sumber</th><th>Aksi</th></>}
              </tr></thead>
              <tbody>
                {visibleIndicators.map(indicator => {
                  const canChange = canEdit(indicator)
                  return <tr key={indicator.id}>
                    <td><code>{indicator.code}</code></td>
                    <td><strong>{indicator.title}</strong><small>{indicator.group_name}</small></td>
                    {tab==='entry' ? <>
                      {MONTHS.map((name,index) => {
                        const monthNumber = index + 1
                        const rowMeasurement = measurementFor(indicator, monthNumber)
                        const keys = inputKeys(indicator)
                        const roomMissing = indicator.group_name === 'Instalasi Rawat Inap' && activeRoomId == null && indicator.source_mode !== 'quality_denominator_linked'&&!centralInpatient(indicator)
                        const linkedRoomUnsupported = linkedOutsideScope(indicator)
                        return <td className="spmAnnualCell" key={name}>
                          {!scheduled(indicator,monthNumber)?<span className="spmLocked">Tidak terjadwal</span>:keys.length === 0 ? <span className="spmLocked">Otomatis</span> : linkedRoomUnsupported ? <span className="spmLocked" title="Denominator per unit belum tersedia">Sumber per unit belum dipetakan</span> : keys.map(key => <input key={key} aria-label={indicator.code + ' ' + name + ' ' + key} type="number" min="0" step="any" placeholder={key==='numerator'?'N':key==='denominator'?'D':key==='score_mean'?'Skor':key==='respondents'?'n':'Nilai'} disabled={saving || !canChange || roomMissing} value={annualDrafts[annualDraftKey(indicator, monthNumber, key)] ?? String(rowMeasurement?.input_json?.[key] ?? '')} onChange={event => setAnnualDrafts(current => ({...current,[annualDraftKey(indicator, monthNumber, key)]:event.target.value}))} />)}
                          {!linkedRoomUnsupported && scheduled(indicator,monthNumber) && (() => { const result = calculateSpmMonthly(indicator,Object.fromEntries(keys.map(key=>[key,annualDrafts[annualDraftKey(indicator,monthNumber,key)] ?? rowMeasurement?.input_json?.[key]])),sourceSummary,monthNumber); return result ? <small className="spmAnnualResult">{formatResult(indicator,result.value)} · {indicator.source_mode!=='standalone' && result.value!=null?'Hasil sementara':statusText(result.status)}</small> : null })()}
                          {rowMeasurement?.status === 'validated' && <small className="spmValidatedMark">Tervalidasi</small>}
                        </td>
                      })}
                      <td><strong>{formatResult(indicator,calculations.annual.get(indicator.id)?.value)}</strong><small>{(reportingMonths(indicator)??Array.from({length:12},(_,i)=>i+1)).map(m=>calculations.monthly.get(indicator.id+':'+m)?.value).filter(v=>v!=null).length}/{reportingMonths(indicator)?.length??12} periode tersedia · {statusText(displayStatus(indicator,true))}</small></td><td>{formatTarget(indicator)}</td><td><span className="spmSource">{sourceText(indicator)}</span></td>
                    </> : <>
                      <td>{formatTarget(indicator)}</td>
                      <td>{methodLabel(indicator.calculation_config?.method)}<small>{reportingFrequency(indicator)}</small></td>
                      <td className="spmDefinition"><span>N: {indicator.numerator_definition || '-'}</span><span>D: {indicator.denominator_definition || '-'}</span></td>
                      <td>{indicator.group_name==='Instalasi Rawat Inap'?'Cakupan unit rawat inap':rooms.find(room=>Number(room.id)===Number(indicator.owner_room_id))?.name ?? 'Belum ditetapkan'}</td>
                      <td><span className="spmSource">{sourceText(indicator)}</span></td>
                      <td>{canConfigure ? <button type="button" className="spmAction" onClick={() => openConfig(indicator)}>Atur formula</button> : <span className="spmLocked">Baca-saja</span>}</td>
                    </>}
                  </tr>
                })}
                {!visibleIndicators.length && <tr><td colSpan={tab==='entry'?17:8} className="spmEmpty">Tidak ada indikator yang cocok dengan filter.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {editing && typeof document !== 'undefined' && createPortal(
        <div className="spmPortal" style={{display:'contents'}}><div className="spmWorkspace" style={{display:'contents'}}><div className="spmOverlay" role="presentation" onMouseDown={event => {if(event.target===event.currentTarget&&!saving&&!saveInFlight.current)setEditing(null)}}>
          <form ref={editDialogRef} role="dialog" aria-busy={saving} aria-modal="true" aria-label="Input pengukuran SPM" tabIndex={-1} className="spmDialog" onSubmit={event => {event.preventDefault();void saveMeasurement()}}>
            <header><div><span>Input pengukuran · {MONTHS[month-1]} {year}</span><h2>{editing.title}</h2><small>{editing.code} · {editing.group_name}</small></div><button type="button" disabled={saving} onClick={() => {if(!saveInFlight.current)setEditing(null)}} aria-label="Tutup">×</button></header>
            {editing.source_mode==='quality_denominator_linked' ? <>
              <div className="spmLinkedBox">
                <span>Denominator otomatis dari Indikator Mutu</span>
                <strong>{fmtNumber(sourceSummary?.falls?.find(item => Number(item.month)===month)?.denominator,0)} record</strong>
                <small>Jumlah catatan rawat inap siap ditinjau atau tervalidasi, bukan jumlah pasien berbeda.</small>
              </div>
              <label className="spmField">Jumlah pasien yang tidak mengalami kejadian jatuh yang berakibat kecacatan atau kematian (numerator)
                <input disabled={saving} type="number" min="0" step="1" value={editValues.numerator ?? ''} onChange={event => setEditValues(current => ({...current,numerator:event.target.value}))} required />
              </label>
              <p className="spmHelp">Isi pembilang secara manual. Penyebut sementara berasal dari catatan rawat inap pada Indikator Mutu dan perlu diperiksa terhadap jumlah pasien berbeda. Pembilang tidak boleh melebihi penyebut.</p>
            </> : <>
              {inputKeys(editing).map(key => {
                const label = key==='numerator' ? editing.numerator_definition || 'Numerator (N)'
                  : key==='denominator' ? editing.denominator_definition || 'Denominator (D)'
                  : key==='score_mean' ? editing.numerator_definition || 'Rerata skor kepuasan'
                  : key==='respondents' ? editing.denominator_definition || 'Jumlah responden'
                  : editing.numerator_definition || 'Nilai capaian'
                return <label key={key} className="spmField">{label}
                  <input disabled={saving} type="number" min="0" step="any" value={editValues[key] ?? ''} onChange={event => setEditValues(current => ({...current,[key]:event.target.value}))} required />
                </label>
              })}
              {editing.calculation_config?.method==='score_to_percent'&&<p className="spmHelp">Skor rerata dikonversi menjadi persentase berdasarkan skala maksimum {editing.calculation_config?.scale_max ?? 4}. Jumlah responden digunakan untuk agregasi berbobot.</p>}
            </>}
            <label className="spmField">Catatan / bukti pengukuran
              <textarea disabled={saving} value={editNotes} rows={3} onChange={event => setEditNotes(event.target.value)} placeholder="Catatan sumber data, penjelasan, atau referensi dokumen..." />
            </label>
            {saving&&<p role="status">Menyimpan perubahan. Jangan tutup formulir.</p>}
            {notice && <p className="spmDialogNotice" role="alert">{notice}</p>}
            <footer><button type="button" className="spmSecondary" disabled={saving} onClick={() => {if(!saveInFlight.current)setEditing(null)}}>Batal</button><button type="submit" className="spmPrimary" disabled={saving}>{saving?'Menyimpan...':'Simpan pengukuran'}</button></footer>
          </form>
        </div></div></div>,document.body
      )}

      {configuring && typeof document !== 'undefined' && createPortal(
        <div className="spmPortal" style={{display:'contents'}}><div className="spmWorkspace" style={{display:'contents'}}><div className="spmOverlay" role="presentation" onMouseDown={event => {if(event.target===event.currentTarget&&!saving&&!saveInFlight.current)setConfiguring(null)}}>
          <form ref={configDialogRef} role="dialog" aria-busy={saving} aria-modal="true" aria-label="Konfigurasi indikator SPM" tabIndex={-1} className="spmDialog spmConfigDialog" onSubmit={event => {event.preventDefault();void saveConfig()}}>
            <header><div><span>Konfigurasi perhitungan</span><h2>{configuring.title}</h2><small>{configuring.code} · perubahan dicatat dalam audit log</small></div><button type="button" disabled={saving} onClick={() => {if(!saveInFlight.current)setConfiguring(null)}} aria-label="Tutup">×</button></header>
            {configuring.source_mode!=='standalone' && <div className="spmLockedBox">Sumber data indikator ini dikunci sesuai integrasi mutu yang telah ditetapkan. Target dan pengali tetap dapat disesuaikan oleh Admin/PMKP.</div>}
            <div className="spmConfigGrid">
              <label className="spmField">Frekuensi pelaporan<select disabled={saving} value={configForm.reporting_months} onChange={event=>setConfigForm(current=>({...current,reporting_months:event.target.value}))}><option value="unknown">Perlu konfirmasi</option><option value="">Tidak wajib</option>{SPM_REPORTING_PRESETS.map(p=><option key={p.label} value={p.months.join(',')}>{p.label}</option>)}{configForm.reporting_months!=='unknown'&&configForm.reporting_months!==''&&!SPM_REPORTING_PRESETS.some(p=>p.months.join(',')===configForm.reporting_months)&&<option value={configForm.reporting_months}>Jadwal khusus ({configForm.reporting_months})</option>}</select></label>
              {configuring.group_name!=='Instalasi Rawat Inap' && <label className="spmField">Unit penanggung jawab<select disabled={saving} value={configForm.owner_room_id} onChange={event=>setConfigForm(current=>({...current,owner_room_id:event.target.value}))}><option value="">Belum ditetapkan</option>{rooms.map(room=><option key={room.id} value={room.id}>{room.name}</option>)}</select></label>}
              <label className="spmField">Metode perhitungan
                <select value={configForm.method} disabled={configuring.source_mode!=='standalone'} onChange={event => setConfigForm(current => ({...current,method:event.target.value}))}>
                  {METHODS.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
              </label>
              <label className="spmField">Operator target
                <select disabled={saving} value={configForm.target_operator} onChange={event => setConfigForm(current => ({...current,target_operator:event.target.value}))}>
                  {['=','≥','>','≤','<'].map(op => <option key={op} value={op}>{op}</option>)}
                </select>
              </label>
              <label className="spmField">Nilai target
                <input disabled={saving} type="number" step="any" value={configForm.target_value} onChange={event => setConfigForm(current => ({...current,target_value:event.target.value}))} />
              </label>
              <label className="spmField">Pengali hasil
                <input disabled={saving} type="number" min="0.000001" step="any" value={configForm.multiplier} onChange={event => setConfigForm(current => ({...current,multiplier:event.target.value}))} />
              </label>
              <label className="spmField">Skala maksimum (skor)
                <input disabled={saving} type="number" min="0.000001" step="any" value={configForm.scale_max} onChange={event => setConfigForm(current => ({...current,scale_max:event.target.value}))} />
              </label>
              <label className="spmField">Satuan hasil
                <input disabled={saving} value={configForm.result_unit} onChange={event => setConfigForm(current => ({...current,result_unit:event.target.value}))} />
              </label>
              <label className="spmField">Satuan indikator
                <input disabled={saving} value={configForm.unit_of_measure} onChange={event => setConfigForm(current => ({...current,unit_of_measure:event.target.value}))} />
              </label>
              <label className="spmField">Agregasi tahunan
                <select disabled={saving} value={configForm.aggregation} onChange={event => setConfigForm(current => ({...current,aggregation:event.target.value}))}>
                  <option value="weighted_ratio">Rasio berbobot (ΣN / ΣD)</option>
                  <option value="weighted_mean">Rerata berbobot responden</option>
                  <option value="monthly_average">Rerata capaian bulanan</option>
                  <option value="derived_ratio">Rasio hasil turunan</option>
                </select>
              </label>
            </div>
            <label className="spmField">Tampilan target
              <input disabled={saving} value={configForm.target_text} onChange={event => setConfigForm(current => ({...current,target_text:event.target.value}))} placeholder="Contoh: ≥ 80%" />
            </label>
            <label className="spmField">Definisi numerator
              <textarea disabled={saving} rows={2} value={configForm.numerator_definition} onChange={event => setConfigForm(current => ({...current,numerator_definition:event.target.value}))} />
            </label>
            <label className="spmField">Definisi denominator
              <textarea disabled={saving} rows={2} value={configForm.denominator_definition} onChange={event => setConfigForm(current => ({...current,denominator_definition:event.target.value}))} />
            </label>
            <p className="spmHelp">Formula dijalankan oleh mesin perhitungan AUREKA dengan metode terstruktur. Kode ekspresi bebas tidak dieksekusi untuk mencegah formula yang tidak aman atau tidak dapat direproduksi.</p>
            {saving&&<p role="status">Menyimpan perubahan. Jangan tutup formulir.</p>}
            {notice && <p className="spmDialogNotice" role="alert">{notice}</p>}
            <footer><button type="button" className="spmSecondary" disabled={saving} onClick={() => {if(!saveInFlight.current)setConfiguring(null)}}>Batal</button><button type="submit" className="spmPrimary" disabled={saving}>{saving?'Menyimpan...':'Simpan konfigurasi'}</button></footer>
          </form>
        </div></div></div>,document.body
      )}

      <SpmExcelImportDialog
        open={importOpen && canImport}
        year={year}
        indicators={indicators}
        measurements={measurements}
        sourceSummary={sourceSummary}
        onClose={() => setImportOpen(false)}
        onImported={() => load(true)}
      />
    </section>
  )
}
