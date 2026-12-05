'use client'

import { aurekaConfirm } from '@/components/ui/aurekaConfirm'
import { useLatestWorkspaceRequest } from '@/lib/ui/use-latest-workspace-request'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {readWithDeadline,ReadDeadlineError} from '@/lib/ui/read-deadline'
import AsyncStatePanel from '@/components/AsyncStatePanel'
import { toUserFacingError } from '@/lib/ui/error-feedback'
import { aurekaSupabase } from '@/lib/aureka/supabase'
import AggregateReportStudio from '@/components/workspace/AggregateReportStudio'
import SuperadminBulkValidation from '@/components/quality/SuperadminBulkValidation'
import WorkspaceTableViewport from '@/components/workspace/WorkspaceTableViewport'
import {summarizeReconciliationPreview} from '@/lib/aureka/reconciliation-preview'

type Room = { id: number; name: string }
type MasterOption = { code?: number | null; label?: string; review_required?: boolean; numerator?: boolean | null; denominator?: boolean | null }
type ResponseGroup = {
  room_id: number
  room_name: string
  profile_year: number
  indicator_id: string
  indicator_code: string
  indicator_title: string
  source_label: string
  source_code: string | null
  mapping_status: string
  affected_count: number
  auto_fixable: boolean
  suggested_target_label: string | null
  suggested_target_code: number | null
  options: MasterOption[]
}
type WarningGroup = {
  room_id: number
  room_name: string
  profile_year: number
  warning_hash: string
  warning_text: string
  affected_count: number
  pending_count: number
  needs_source_correction_count: number
  safe_derived_value: boolean
  safe_existing_data?: boolean
  verified_count?: number
  verification_total?: number
}
type AuditItem = {
  id: string
  room_id: number
  profile_year: number
  action_type: string
  source_label: string | null
  source_code: string | null
  target_label: string | null
  target_code: number | null
  decision_note: string
  affected_record?: string | null
  created_at: string
}
type QueuePayload = {
  profile_year: number
  summary?: {
    response_group_count?: number
    response_record_count?: number
    auto_fixable_group_count?: number
    auto_fixable_record_count?: number
    warning_group_count?: number
    warning_record_count?: number
  }
  response_groups?: ResponseGroup[]
  warning_groups?: WarningGroup[]
  recent_audit?: AuditItem[]
}
type ManualDraft = { open: boolean; option: string; reason: string }
type SourceChoice = '1' | '2' | '3' | 'exclude'
const parseSourceChoice = (value: string): SourceChoice | null => {
  const choice = value.startsWith('source:') ? value.slice(7) : ''
  return choice === '1' || choice === '2' || choice === '3' || choice === 'exclude' ? choice : null
}
type WarningDraft = { reason: string }

const sb = aurekaSupabase
const q = () => sb.schema('aureka_quality')
const optionValue = (option: MasterOption) => JSON.stringify({ label: String(option.label ?? ''), code: Number(option.code) })
const parseOption = (value: string): { label: string; code: number } | null => {
  try {
    const parsed = JSON.parse(value)
    return typeof parsed?.label === 'string' && Number.isInteger(parsed?.code) && parsed.code >= 1 && parsed.code <= 3
      ? { label: parsed.label, code: parsed.code }
      : null
  } catch { return null }
}
const groupKey = (item: ResponseGroup) => JSON.stringify([
  item.room_id, item.profile_year, item.indicator_id, item.source_label, item.source_code, item.mapping_status,
])
const warningKey = (item: WarningGroup) => JSON.stringify([
  item.room_id, item.profile_year, item.warning_hash,
])
const count = (value: unknown) => Number(value ?? 0).toLocaleString('id-ID')
const dateLabel = (value: string) => {
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime())
    ? 'Waktu tidak tersedia'
    : parsed.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Pontianak' })
}
const actionLabel: Record<string, string> = {
  response_auto_mapped: 'Pemetaan otomatis',
  response_manually_mapped: 'Pemetaan manual PMKP',
  response_deleted: 'Isian indikator dihapus',
  warning_accepted_derived_value: 'Nilai turunan diterima',
  warning_marked_source_correction: 'Ditandai perlu koreksi sumber',
}

export default function QualityReconciliationWorkspace({
  rooms,
  initialRoomId,
  role,
  dataFirst=false,
}: {
  rooms: Room[]
  initialRoomId: number | null
  role: string | null
  dataFirst?:boolean
}) {
  const [year, setYear] = useState(2026)
  const [roomId, setRoomId] = useState<number | null>(initialRoomId)
  const [snapshot, setSnapshot] = useState<{ scope: string; queue: QueuePayload | null; at:string } | null>(null)
  const [loading, setLoading] = useState(true)
  const [savingKey, setSavingKey] = useState('')
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [success, setSuccess] = useState('')
  const [manualDrafts, setManualDrafts] = useState<Record<string, ManualDraft>>({})
  const [warningDrafts, setWarningDrafts] = useState<Record<string, WarningDraft>>({})
  const [showAudit, setShowAudit] = useState(false)
  const [showSourceCorrections, setShowSourceCorrections] = useState(false)
  const [previewRequested,setPreviewRequested]=useState(false)

  const canManage = role === 'ADMIN' || role === 'PMKP'
  const scope = JSON.stringify([canManage, year, roomId])
  const beginLoad = useLatestWorkspaceRequest(scope)
  const readController = useRef<AbortController|null>(null)
  const queue = !loading && !loadError && snapshot?.scope === scope ? snapshot.queue : null
  const awaitingScope = !loadError && (loading || snapshot?.scope !== scope)
  const responseGroups = queue?.response_groups ?? []
  const warningGroups = queue?.warning_groups ?? []
  const recentAudit = queue?.recent_audit ?? []
  const summary = queue?.summary ?? {}
  const totalPending = Number(summary.response_record_count ?? responseGroups.reduce((n, item) => n + item.affected_count, 0))
  const totalAuto = Number(summary.auto_fixable_record_count ?? responseGroups.filter(item => item.auto_fixable).reduce((n, item) => n + item.affected_count, 0))
  const totalManual = Math.max(0, totalPending - totalAuto)
  const totalWarnings = Number(summary.warning_record_count ?? warningGroups.reduce((n, item) => n + item.affected_count, 0))
  const pendingWarnings = warningGroups.reduce((n, item) => n + Number(item.pending_count ?? 0), 0)
  const correctionWarnings = warningGroups.reduce((n, item) => n + Number(item.needs_source_correction_count ?? 0), 0)

  useEffect(() => setRoomId(initialRoomId), [initialRoomId])
  useEffect(()=>{setManualDrafts({});setWarningDrafts({});setPreviewRequested(false)},[scope])

  const load = useCallback(async () => {
    const isCurrent = beginLoad()
    if (!isCurrent) return
    readController.current?.abort()
    setLoadError('')
    if (!canManage) {
      setLoadError('Akses Validasi dan Rekonsiliasi hanya tersedia untuk Admin dan Komite PMKP.')
      setLoading(false)
      return
    }
    const controller = new AbortController()
    readController.current = controller
    setLoading(true)
    setError('')
    try {
      const { data, error: rpcError } = await readWithDeadline(signal=>q().rpc('quality_reconciliation_list_v2', {
        p_profile_year: year,
        p_room_id: roomId,
      }).abortSignal(signal),controller.signal)
      if (rpcError) throw rpcError
      if (isCurrent()) setSnapshot({ scope, queue: (data ?? null) as QueuePayload | null,at:new Date().toISOString() })
    } catch (cause) {
      if (isCurrent()&&!controller.signal.aborted) setLoadError(cause instanceof ReadDeadlineError?cause.message:toUserFacingError(cause, { fallback: 'Antrean rekonsiliasi belum dapat dimuat. Periksa koneksi dan hak akses.' }))
    } finally {
      if (readController.current===controller) readController.current=null
      if (isCurrent()) setLoading(false)
    }
  }, [beginLoad, scope, canManage, year, roomId])

  useEffect(() => { setSuccess(''); void load(); return()=>readController.current?.abort() }, [load])

  const optionsFor = useCallback((item: ResponseGroup) =>
    (item.options ?? []).filter(option => Number.isInteger(Number(option.code)) && Number(option.code) >= 1 && Number(option.code) <= 3 && String(option.label ?? '').trim()),
  [])

  const setManual = (key: string, patch: Partial<ManualDraft>) => {
    setManualDrafts(current => {
      const existing: ManualDraft = current[key] ?? { open: false, option: '', reason: '' }
      return { ...current, [key]: { ...existing, ...patch } }
    })
  }
  const setWarningReason = (key: string, reason: string) => {
    setWarningDrafts(current => ({ ...current, [key]: { reason } }))
  }

  const applyResponseGroup = async (item: ResponseGroup, action: 'auto_exact' | 'manual') => {
    if (!queue || savingKey) return
    const key = groupKey(item)
    let targetLabel = item.suggested_target_label ?? ''
    let targetCode = Number(item.suggested_target_code)
    let sourceChoice: SourceChoice | null = null
    let reason = 'Pemetaan otomatis berdasarkan kecocokan label sumber yang unik dan kode konsisten.'
    if (action === 'manual') {
      const draft = manualDrafts[key]
      sourceChoice = parseSourceChoice(draft?.option ?? '')
      const target = parseOption(draft?.option ?? '')
      if (!target && !sourceChoice) {
        setError('Pilih opsi master atau pertahankan teks sumber dengan kode 1, 2, 3, atau eksklusi.')
        return
      }
      if (sourceChoice && sourceChoice !== 'exclude' && !item.source_label.trim()) {
        setError('Teks sumber kosong hanya dapat dipilih sebagai eksklusi.')
        return
      }
      if (String(draft?.reason ?? '').trim().length < 10) {
        setError('Alasan keputusan manual minimal 10 karakter.')
        return
      }
      if (target) {
        targetLabel = target.label
        targetCode = target.code
      }
      reason = draft.reason.trim()
    } else if (!item.auto_fixable || !targetLabel || !Number.isInteger(targetCode)) {
      setError('Pemetaan otomatis tidak tersedia untuk pola sumber ini.')
      return
    }

    const actionText = sourceChoice === 'exclude' ? 'menetapkan eksklusi (tidak dihitung dalam numerator maupun denominator) untuk' : sourceChoice ? 'mempertahankan teks PIC dan menetapkan kode '+sourceChoice+' untuk' : action === 'auto_exact' ? 'memetakan otomatis' : 'menerapkan pemetaan manual'
    const confirmed = await aurekaConfirm(
      'AUREKA akan ' + actionText + ' ' + count(item.affected_count) + ' respons pada ' +
      item.indicator_code + ' · ' + item.room_name + '. Nilai sumber tetap disimpan dan seluruh perubahan diaudit.',
      { title: 'Terapkan rekonsiliasi?', confirmLabel: 'Terapkan pemetaan' },
    )
    if (!confirmed) return

    setSavingKey(key); setError(''); setSuccess('')
    try {
      const { data, error: rpcError } = sourceChoice
        ? await q().rpc('quality_reconciliation_classify_source_bulk', {
          p_room_id: item.room_id,
          p_profile_year: item.profile_year,
          p_indicator_id: item.indicator_id,
          p_source_label: item.source_label,
          p_source_code: item.source_code,
          p_mapping_status: item.mapping_status,
          p_choice: sourceChoice,
          p_reason: reason,
        })
        : await q().rpc('quality_reconciliation_apply_bulk', {
        p_room_id: item.room_id,
        p_profile_year: item.profile_year,
        p_indicator_id: item.indicator_id,
        p_source_label: item.source_label,
        p_source_code: item.source_code,
        p_target_label: targetLabel,
        p_target_code: targetCode,
        p_action: action,
        p_reason: reason,
      })
      if (rpcError) throw rpcError
      const changed = Number((data as any)?.affected_count ?? 0)
      setSuccess(changed + ' respons berhasil direkonsiliasi pada ' + item.indicator_code + ' · ' + item.room_name + '. Nilai sumber asli tetap dipertahankan.')
      setManualDrafts(current => { const next = { ...current }; delete next[key]; return next })
      await load()
    } catch (cause) {
      setError(toUserFacingError(cause, { fallback: 'Pemetaan massal gagal. Tidak ada perubahan parsial yang disimpan.' }))
    } finally {
      setSavingKey('')
    }
  }

  const deleteResponseGroup = async (item: ResponseGroup) => {
    if (!canManage || !queue || savingKey) return
    const key = groupKey(item)
    const draft = manualDrafts[key]
    const reason = String(draft?.reason ?? '').trim()
    if (draft?.option !== 'delete' || reason.length < 10 || reason.length > 2000) {
      setError('Pilih hapus isian dan masukkan alasan penghapusan 10–2000 karakter.')
      return
    }
    if (!Number.isSafeInteger(item.affected_count) || item.affected_count < 1) return
    setSavingKey(key); setError(''); setSuccess('')
    try {
      const confirmed = await aurekaConfirm(
        'Hapus ' + count(item.affected_count) + ' isian indikator ' + item.indicator_code + ' · ' + item.room_name +
        ' dengan pola sumber ini? Logbook pasien dan isian indikator lainnya tetap tersimpan. Data kosong bukan eksklusi denominator dan dapat memengaruhi kelengkapan serta capaian mutu. Nilai lama dan alasan disimpan dalam audit.',
        { title: 'Hapus isian indikator?', confirmLabel: 'Hapus ' + count(item.affected_count) + ' isian', danger: true },
      )
      if (!confirmed) return
      const { data, error: rpcError } = await q().rpc('quality_reconciliation_delete_bulk', {
        p_room_id: item.room_id,
        p_profile_year: item.profile_year,
        p_indicator_id: item.indicator_id,
        p_source_label: item.source_label,
        p_source_code: item.source_code,
        p_mapping_status: item.mapping_status,
        p_expected_count: item.affected_count,
        p_reason: reason,
      })
      if (rpcError) throw rpcError
      const changed = Number((data as { affected_count?: number } | null)?.affected_count)
      if (changed !== item.affected_count) throw new Error('Jumlah hasil tidak sesuai. Muat ulang dan periksa riwayat audit.')
      setSuccess(count(changed) + ' isian indikator dihapus pada ' + item.indicator_code + ' · ' + item.room_name + '. Logbook tetap tersimpan.')
      setManualDrafts(current => { const next = { ...current }; delete next[key]; return next })
      await load()
    } catch (cause) {
      setError(toUserFacingError(cause, { fallback: 'Penghapusan belum dapat dikonfirmasi. Muat ulang antrean dan periksa riwayat audit sebelum mencoba kembali.' }))
    } finally {
      setSavingKey('')
    }
  }

  const reviewWarningGroup = async (item: WarningGroup, action: 'accept_derived_value' | 'needs_source_correction' | 'accept_verified_existing_data') => {
    if (!queue || savingKey) return
    const key = warningKey(item)
    const reason = String(warningDrafts[key]?.reason ?? '').trim() || (action === 'accept_derived_value' ? 'Nilai turunan yang telah dihitung ulang dari tanggal sumber diterima setelah peninjauan.' : action === 'accept_verified_existing_data' ? 'Data sumber telah pulih dan verifikasi server menunjukkan bukti yang lengkap.' : 'Nilai sumber dipertahankan; koreksi memerlukan bukti tambahan dari workbook asli.')
    if (reason.length < 10) {
      setError('Alasan telaah warning minimal 10 karakter.')
      return
    }
    const title = action === 'accept_derived_value'
      ? 'Menerima nilai LOS hasil hitung ulang'
      : action === 'accept_verified_existing_data'
        ? 'Mengonfirmasi data BHP/Linen telah dipulihkan dan diverifikasi'
        : 'Menandai warning perlu koreksi dari workbook sumber'
    const confirmed = await aurekaConfirm(
      title + ' untuk ' + count(item.affected_count) + ' episode di ' + item.room_name +
      '? Catatan sumber tetap tersimpan.',
      { title: 'Simpan hasil telaah?', confirmLabel: 'Simpan telaah' },
    )
    if (!confirmed) return

    setSavingKey(key); setError(''); setSuccess('')
    try {
      const rpcName = action === 'accept_verified_existing_data'
        ? 'quality_reconciliation_accept_verified_warning'
        : 'quality_reconciliation_review_warning'
      const rpcArgs = action === 'accept_verified_existing_data'
        ? {
            p_room_id: item.room_id,
            p_profile_year: item.profile_year,
            p_warning_hash: item.warning_hash,
            p_warning_text: item.warning_text,
            p_reason: reason,
          }
        : {
            p_room_id: item.room_id,
            p_profile_year: item.profile_year,
            p_warning_hash: item.warning_hash,
            p_warning_text: item.warning_text,
            p_action: action,
            p_reason: reason,
          }
      const { data, error: rpcError } = await q().rpc(rpcName, rpcArgs)
      if (rpcError) throw rpcError
      const result = data as any
      setSuccess(
        action === 'accept_derived_value'
          ? count(result?.affected_count ?? 0) + ' warning formula/LOS diterima karena nilai turunan dihitung ulang dari tanggal sumber.'
          : action === 'accept_verified_existing_data'
            ? count(result?.affected_count ?? 0) + ' warning lama ditutup setelah server memverifikasi data indikator 14.1, header, baris Excel, dan nilai sumber. Nilai asli tidak diubah.'
            : count(result?.affected_count ?? 0) + ' warning ditandai perlu koreksi workbook. Warning tetap tampil sampai sumber diperbaiki.'
      )
      setWarningDrafts(current => { const next = { ...current }; delete next[key]; return next })
      await load()
    } catch (cause) {
      setError(toUserFacingError(cause, { fallback: 'Telaah warning gagal. Status sumber tidak diubah.' }))
    } finally {
      setSavingKey('')
    }
  }

  const sortedResponseGroups = useMemo(
    () => [...responseGroups].sort((a, b) =>
      Number(b.auto_fixable) - Number(a.auto_fixable) ||
      a.room_name.localeCompare(b.room_name) ||
      a.indicator_code.localeCompare(b.indicator_code, undefined, { numeric: true }) ||
      b.affected_count - a.affected_count
    ),
    [responseGroups],
  )
  const sortedWarningGroups = useMemo(
    () => [...warningGroups].sort((a, b) =>
      Number(b.safe_derived_value) - Number(a.safe_derived_value) ||
      a.room_name.localeCompare(b.room_name) ||
      b.affected_count - a.affected_count
    ),
    [warningGroups],
  )

  const preview=queue&&Array.isArray(queue.response_groups)&&Array.isArray(queue.warning_groups)?summarizeReconciliationPreview(responseGroups,warningGroups):null
  return <section className="qrcWorkspace" data-continuum-reconciliation={dataFirst||undefined}>
    <style>{`
      .qrcWorkspace{display:grid;gap:15px;min-width:0;color:#1d3448}
      .qrcHead{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;flex-wrap:wrap}
      .qrcEyebrow{font-size:11px;letter-spacing:.12em;text-transform:uppercase;font-weight:850;color:#56809a}
      .qrcHead h2{font-size:23px;margin:4px 0;letter-spacing:-.035em}
      .qrcHead p{margin:0;max-width:790px;font-size:12px;line-height:1.55;color:#6b7f90}
      .qrcToolbar{display:flex;align-items:end;gap:9px;flex-wrap:wrap}
      .qrcField{display:grid;gap:4px;font-size:11px;color:#6b7f90;font-weight:750}
      .qrcField select{min-width:130px;min-height:38px;border:1px solid #d8e2e9;border-radius:9px;background:#fff;color:#21384b;padding:7px 10px;font-size:12px}
      .qrcBtn{border:1px solid #d6e1e9;background:#fff;color:#24465d;border-radius:9px;padding:9px 12px;font-size:12px;font-weight:750;cursor:pointer}
      .qrcBtn:disabled{opacity:.48;cursor:not-allowed}
      .qrcBtn.primary{background:#194d71;color:#fff;border-color:#194d71}
      .qrcBtn.success{background:#e8f5ed;border-color:#c9e6d2;color:#216b43}
      .qrcBtn.warning{background:#fff5df;border-color:#efdcae;color:#805d18}
      .qrcStats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}
      .qrcStat{border:1px solid #e0e8ee;border-radius:12px;background:#fff;padding:12px 14px;min-width:0}
      .qrcStat small{display:block;color:#75899a;font-size:11px}
      .qrcStat strong{display:block;font-size:24px;letter-spacing:-.03em;margin-top:3px;font-variant-numeric:tabular-nums}
      .qrcStat span{font-size:11px;color:#75899a}
      .qrcPanel{background:#fff;border:1px solid #e0e8ee;border-radius:13px;overflow:hidden;min-width:0}
      .qrcPanelHead{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:14px 16px;border-bottom:1px solid #e8eef2}
      .qrcPanelHead h3{font-size:15px;margin:0}
      .qrcPanelHead p{font-size:11px;color:#6e8292;margin:4px 0 0}
      .qrcTableWrap{overflow:auto}
      .qrcTable{width:100%;min-width:920px;border-collapse:separate;border-spacing:0;font-size:12px}
      .qrcTable th,.qrcTable td{padding:10px 11px;border-bottom:1px solid #edf1f4;text-align:left;vertical-align:top}
      .qrcTable th{background:#f7fafc;color:#647c8f;font-size:11px;font-weight:800;position:sticky;top:0;z-index:1}
      .qrcTable tr:last-child td{border-bottom:0}
      .qrcTable strong{color:#213d51}
      .qrcMuted{display:block;color:#74889a;font-size:11px;line-height:1.45;margin-top:4px;overflow-wrap:anywhere}
      .qrcSource{max-width:410px;overflow-wrap:anywhere;line-height:1.5}
      .qrcBadge{display:inline-flex;align-items:center;gap:5px;padding:4px 7px;border-radius:7px;font-size:10px;font-weight:850;white-space:nowrap}
      .qrcBadge.good{background:#e7f5eb;color:#236b43}
      .qrcBadge.pending{background:#fff2d9;color:#805b17}
      .qrcBadge.manual{background:#fff0e8;color:#9a5326}
      .qrcActions{display:grid;gap:7px;min-width:230px}
      .qrcActions select,.qrcActions textarea{width:100%;border:1px solid #dce5ec;border-radius:8px;background:#fff;color:#234057;padding:8px;font-size:11px;min-height:35px}
      .qrcActions textarea{min-height:54px;resize:vertical}
      .qrcInline{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
      .qrcNotice{padding:11px 14px;border:1px solid #f0dfb6;border-radius:10px;background:#fff9eb;color:#795b21;font-size:12px;line-height:1.5}
      .qrcSuccess{padding:10px 13px;border:1px solid #cce8d5;background:#eef8f1;color:#216b43;border-radius:9px;font-size:12px}
      .qrcError{padding:10px 13px;border:1px solid #f1cfcf;background:#fff3f2;color:#8b332d;border-radius:9px;font-size:12px}
      .qrcAuditItem{display:grid;grid-template-columns:160px minmax(0,1fr) auto;gap:10px;padding:10px 14px;border-bottom:1px solid #edf1f4;font-size:11px;align-items:start}
      .qrcAuditItem:last-child{border-bottom:0}
      .qrcAuditItem strong{font-size:11px}
      .qrcEmpty{padding:24px;text-align:center;color:#718697;font-size:12px}
      .qrcWorkspace[data-continuum-reconciliation]{color:var(--aureka-color-foreground);gap:16px}
      [data-continuum-reconciliation] .qrcHead p,[data-continuum-reconciliation] .qrcField,[data-continuum-reconciliation] .qrcMuted,[data-continuum-reconciliation] .qrcPanelHead p,[data-continuum-reconciliation] .qrcStat :is(small,span),[data-continuum-reconciliation] .qrcEmpty{color:var(--aureka-canvas-muted)}
      [data-continuum-reconciliation] .qrcTable strong{color:var(--aureka-color-foreground)}
      [data-continuum-reconciliation] .qrcStats{gap:0;border:1px solid var(--aureka-canvas-divider);border-radius:10px;background:var(--aureka-dialog-surface)}
      [data-continuum-reconciliation] .qrcStat{background:transparent;border:0;border-inline-end:1px solid var(--aureka-canvas-divider);border-radius:0}
      [data-continuum-reconciliation] .qrcPanelHead{padding:12px 0;border-color:var(--aureka-canvas-divider)}
      [data-continuum-reconciliation] .qrcBtn{border-radius:8px}
      [data-continuum-reconciliation] .qrcBtn:not(.primary):not(.success):not(.warning){background:var(--aureka-dialog-surface);color:var(--aureka-color-foreground);border-color:var(--aureka-dialog-edge)}
      [data-continuum-reconciliation] .qrcBtn.primary{background:var(--aureka-action-bg);color:var(--aureka-action-fg);border-color:var(--aureka-action-bg)}
      [data-continuum-reconciliation] .qrcActions :is(select,textarea){background:var(--aureka-dialog-surface);color:var(--aureka-color-foreground);border-color:var(--aureka-dialog-edge)}
      [data-continuum-reconciliation] .qrcTable :is(th,td){border-color:var(--aureka-canvas-divider)}
      [data-continuum-reconciliation] .qrcAuditItem{border-color:var(--aureka-canvas-divider)}
      @media(max-width:820px){.qrcStats{grid-template-columns:repeat(2,minmax(0,1fr))}.qrcAuditItem{grid-template-columns:1fr}}
      @media(max-width:480px){.qrcStats{grid-template-columns:1fr 1fr}.qrcHead h2{font-size:20px}}
    `}</style>

    <header className="qrcHead">
      <div>

        <h2>Validasi dan Rekonsiliasi</h2>
        <p>Periksa respons indikator dan data Excel yang perlu diperbaiki. Data asli dan riwayat perubahan tetap tersimpan.</p>
      </div>
      <div className="qrcToolbar">
        <label className="qrcField">Tahun
          <select value={year} disabled={!!savingKey} onChange={event => setYear(Number(event.target.value))}>
            {[2024, 2025, 2026, 2027, 2028, 2029].map(value => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <label className="qrcField">Unit
          <select value={roomId == null ? 'all' : String(roomId)} disabled={!!savingKey} onChange={event => setRoomId(event.target.value === 'all' ? null : Number(event.target.value))}>
            <option value="all">Semua unit yang dapat diakses</option>
            {rooms.map(room => <option key={room.id} value={room.id}>{room.name}</option>)}
          </select>
        </label>
        <button type="button" className="qrcBtn" onClick={() => void load()} disabled={loading || !!savingKey}>Muat ulang</button>
      </div>
    </header>

    {role==='ADMIN'&&<SuperadminBulkValidation key={scope} year={year} roomId={roomId} disabled={!!savingKey} onBusyChange={busy=>setSavingKey(busy?'superadmin-bulk':'')} onCompleted={()=>void load()}/>}
    {loadError && <AsyncStatePanel state="error" title="Antrean rekonsiliasi belum dapat dimuat" description={loadError} onRetry={canManage ? () => void load() : undefined} compact/>}
    {error && <div className="qrcError" role="alert">{error}</div>}
    {success && <div className="qrcSuccess" role="status">{success}</div>}

    {awaitingScope ? <AsyncStatePanel state="loading" title="Memuat antrean rekonsiliasi" description="Memuat catatan yang perlu diperiksa." compact/> : null}
    {!awaitingScope && !queue && !loadError && !error ? <AsyncStatePanel state="empty" title="Belum ada antrean rekonsiliasi" description="Tidak ada data yang dapat ditampilkan." compact/> : null}

    {queue && <>
      {dataFirst&&<details className="continuumOnDemandSummary" data-reconciliation-preview><summary>Tinjauan antrean rekonsiliasi</summary><button type="button" className="qrcBtn" data-reconciliation-run disabled={!!savingKey||!preview} onClick={()=>setPreviewRequested(true)}>Susun tinjauan antrean</button>{!preview&&<p role="status">Antrean belum siap. Muat ulang halaman.</p>}{previewRequested&&preview&&snapshot&&!savingKey&&<AggregateReportStudio key={snapshot.at} report={{title:'Draf pra-rekonsiliasi data mutu',source:'Antrean rekonsiliasi pada unit yang dipilih',scope:(roomId==null?'Semua unit yang dapat diakses':rooms.find(r=>r.id===roomId)?.name||'Unit terpilih')+' · '+year,snapshot:snapshot.at,method:'Ringkasan jumlah respons berdasarkan kelompok.',limitation:'Jumlah respons dan peringatan bukan jumlah pasien.',metrics:[['Kelompok respons',preview.responseGroups],['Entri respons pada kelompok',preview.responseEntries],['Kelompok kandidat otomatis',preview.autoGroups],['Entri kandidat otomatis',preview.autoEntries],['Kelompok perlu keputusan manual',preview.manualGroups],['Kelompok warning',preview.warningGroups],['Entri warning',preview.warningEntries],['Warning menunggu telaah',preview.pendingWarnings],['Warning perlu koreksi sumber',preview.sourceCorrectionWarnings]]}}/>}</details>}
      <div className="qrcStats">
        <div className="qrcStat"><small>Respons menunggu peninjauan</small><strong>{count(totalPending)}</strong><span>{count(summary.response_group_count)} pola sumber</span></div>
        <div className="qrcStat"><small>Dapat dipetakan otomatis</small><strong>{count(totalAuto)}</strong><span>{count(summary.auto_fixable_group_count)} pola dengan label/kode unik</span></div>
        <div className="qrcStat"><small>Perlu keputusan manual</small><strong>{count(totalManual)}</strong><span>Konflik, ketidakjelasan, atau profil indikator belum lengkap</span></div>
        <div className="qrcStat"><small>Warning belum ditelaah</small><strong>{count(pendingWarnings)}</strong><span>{count(correctionWarnings)} telah ditelaah, memerlukan bukti sumber</span></div>
      </div>

      <section className="qrcPanel">
        <div className="qrcPanelHead">
          <div><h3>Rekonsiliasi respons indikator</h3><p>Setiap baris mewakili respons yang sama pada satu indikator, bukan satu pasien. Tindakan berlaku pada seluruh catatan dengan pola serupa.</p></div>
          <span className="qrcBadge pending">{count(totalPending)} perlu ditinjau</span>
        </div>
        {sortedResponseGroups.length === 0 ? <div className="qrcEmpty">Tidak ada respons indikator berstatus pending pada cakupan ini.</div> :
          <WorkspaceTableViewport label="Antrean rekonsiliasi respons indikator" dataFirst={dataFirst} className="qrcTableWrap"><table className="qrcTable" data-ak-cards="off">
            <thead><tr><th scope="col">Unit / indikator</th><th>Respons sumber Excel</th><th>Status pemetaan</th><th>Jumlah catatan</th><th>Tindakan</th></tr></thead>
            <tbody>
              {sortedResponseGroups.map(item => {
                const key = groupKey(item)
                const draft = manualDrafts[key] ?? { open: false, option: item.auto_fixable ? optionValue({ label: item.suggested_target_label ?? '', code: item.suggested_target_code }) : '', reason: '' }
                const validOptions = optionsFor(item)
                const saving = savingKey === key
                return <tr key={key}>
                  <td><strong>{item.room_name}</strong><span className="qrcMuted">{item.indicator_code} · {item.indicator_title}</span></td>
                  <td><div className="qrcSource">{item.source_label}</div><span className="qrcMuted">Kode sumber: {item.source_code ?? 'tidak tersedia'}</span></td>
                  <td><span className={'qrcBadge ' + (item.auto_fixable ? 'good' : 'manual')}>{item.mapping_status}</span>
                    {item.auto_fixable && <span className="qrcMuted">Cocok unik: {item.suggested_target_label} · kode {item.suggested_target_code}</span>}
                    {!item.auto_fixable && <span className="qrcMuted">Perlu konfirmasi sebelum respons dapat dipetakan.</span>}
                  </td>
                  <td><strong>{count(item.affected_count)}</strong><span className="qrcMuted">respons pending</span></td>
                  <td>
                    <div className="qrcActions">
                      {item.auto_fixable && <button type="button" className="qrcBtn success" disabled={!!savingKey} onClick={() => void applyResponseGroup(item, 'auto_exact')}>
                        {saving ? 'Memproses…' : 'Perbaiki otomatis · ' + count(item.affected_count)}
                      </button>}
                      {!draft.open && <button type="button" className="qrcBtn" disabled={!!savingKey} onClick={() => setManual(key, { open: true })}>Tinjau / pilih master</button>}
                      {draft.open && <>
                        <span className="qrcMuted">Teks asli PIC / Excel:</span>
                        <div className="qrcSource" style={{overflowWrap:'anywhere',whiteSpace:'normal'}}>{item.source_label || '(kosong)'}</div>
                        <select aria-label={"Opsi master untuk "+item.indicator_title} disabled={!!savingKey} value={draft.option} onChange={event => {
                          const option=event.target.value
                          const choice=parseSourceChoice(option)
                          setManual(key, { option, ...(option === 'delete' || draft.option === 'delete' ? { reason: '' } : choice && !draft.reason.trim() ? { reason: choice==='exclude' ? 'Eksklusi berdasarkan peninjauan teks sumber PIC dan definisi denominator.' : 'Pertahankan teks sumber PIC dengan klasifikasi kode '+choice+' sesuai peninjauan PMKP.' } : {}) })
                        }}>
                          <option value="">Pilih tindakan rekonsiliasi…</option>
                          <optgroup label="Pertahankan teks asli PIC">
                            <option value="source:1" disabled={!item.source_label.trim()}>Teks PIC · Kode 1</option>
                            <option value="source:2" disabled={!item.source_label.trim()}>Teks PIC · Kode 2</option>
                            <option value="source:3" disabled={!item.source_label.trim()}>Teks PIC · Kode 3</option>
                            <option value="source:exclude">Teks PIC · Eksklusi (N dan D = 0)</option>
                          </optgroup>
                          {validOptions.length > 0 && <optgroup label="Opsi master indikator">{validOptions.map((option, index) => <option key={index} value={optionValue(option)}>{option.label} · kode {option.code}</option>)}</optgroup>}
                          <optgroup label="Hapus isian bermasalah"><option value="delete">Hapus isian indikator dari logbook</option></optgroup>
                        </select>
                        {draft.option === 'delete' && <span className="qrcNotice">Mengosongkan {count(item.affected_count)} isian dengan pola sumber ini. Logbook tetap ada; nilai sebelumnya diaudit. Bukan eksklusi denominator.</span>}
                        {parseSourceChoice(draft.option) === 'exclude' && <span className="qrcNotice">Eksklusi: tidak dihitung sebagai pembilang maupun penyebut. Teks asli tetap tersimpan.</span>}
                        {parseSourceChoice(draft.option) && parseSourceChoice(draft.option) !== 'exclude' && <span className="qrcMuted">Teks asli tetap tersimpan. Pembilang mengikuti profil indikator; penyebut = 1.</span>}
                        <textarea aria-label={"Alasan keputusan untuk "+item.indicator_title} disabled={!!savingKey} value={draft.reason} onChange={event => setManual(key, { reason: event.target.value })} maxLength={2000} placeholder={draft.option === 'delete' ? "Alasan penghapusan (minimal 10 karakter)" : "Alasan keputusan PMKP (minimal 10 karakter)"}/>
                        <div className="qrcInline">
                          {draft.option === 'delete' ? <button type="button" className="akBtn akBtnDanger" disabled={!!savingKey || draft.reason.trim().length < 10 || draft.reason.trim().length > 2000} onClick={() => void deleteResponseGroup(item)}>
                            {saving ? 'Memproses…' : 'Hapus ' + count(item.affected_count) + ' isian'}
                          </button> : <button type="button" className="qrcBtn primary" disabled={!!savingKey || (!parseOption(draft.option) && !parseSourceChoice(draft.option)) || draft.reason.trim().length < 10} onClick={() => void applyResponseGroup(item, 'manual')}>
                            {saving ? 'Menerapkan…' : 'Terapkan massal'}
                          </button>}
                          <button type="button" className="qrcBtn" disabled={!!savingKey} onClick={() => setManual(key, { open: false })}>Batal</button>
                        </div>
                        {validOptions.length === 0 && draft.option !== 'delete' && <span className="qrcNotice">Belum ada pilihan master berkode. Gunakan klasifikasi teks PIC jika aturan numerator profil sudah jelas, atau eksklusi sesuai definisi indikator.</span>}
                      </>}
                    </div>
                  </td>
                </tr>
              })}
            </tbody>
          </table></WorkspaceTableViewport>}
      </section>

      <section className="qrcPanel">
        <div className="qrcPanelHead">
          <div><h3>Telaah sumber workbook</h3><p>Hanya warning baru memerlukan keputusan. Catatan yang telah ditelaah dan membutuhkan bukti tambahan disimpan terpisah.</p></div>
          <span className="qrcBadge pending">{count(pendingWarnings)} belum ditelaah</span>
        </div>
        {pendingWarnings === 0 ? <div className="qrcEmpty">Tidak ada warning sumber yang menunggu telaah baru.</div> :
          <WorkspaceTableViewport label="Antrean warning sumber workbook" dataFirst={dataFirst} className="qrcTableWrap"><table className="qrcTable" data-ak-cards="off">
            <thead><tr><th scope="col">Unit</th><th>Warning sumber</th><th>Jumlah catatan</th><th>Status telaah</th><th>Tindakan</th></tr></thead>
            <tbody>{sortedWarningGroups.filter(item => item.pending_count > 0).map(item => {
              const key = warningKey(item)
              const draft = warningDrafts[key]?.reason ?? ''
              const saving = savingKey === key
              const needsCorrection = item.pending_count === 0 && item.needs_source_correction_count > 0
              return <tr key={key}>
                <td><strong>{item.room_name}</strong><span className="qrcMuted">{item.profile_year}</span></td>
                <td><div className="qrcSource">{item.warning_text}</div></td>
                <td><strong>{count(item.affected_count)}</strong><span className="qrcMuted">{count(item.pending_count)} belum ditelaah · {count(item.needs_source_correction_count)} perlu koreksi sumber</span></td>
                <td><span className={'qrcBadge ' + (item.safe_derived_value ? 'good' : needsCorrection ? 'manual' : 'pending')}>
                  {item.safe_derived_value ? 'Nilai turunan dapat diverifikasi' : needsCorrection ? 'Perlu koreksi dari sumber' : 'Belum ditelaah'}
                </span></td>
                <td><div className="qrcActions">
                  {item.safe_existing_data
                    ? <span className="qrcMuted">Data sumber sudah pulih. Server memverifikasi seluruh {count(item.verified_count)} dari {count(item.verification_total)} episode memiliki nilai 14.1, form field, header, dan baris Excel.</span>
                    : item.safe_derived_value
                      ? <span className="qrcMuted">Nilai turunan dihitung ulang dari tanggal sumber. Dapat diterima setelah verifikasi.</span>
                      : <span className="qrcMuted">Tidak ada koreksi otomatis yang aman. Catatan sumber tetap harus diperbaiki atau diverifikasi.</span>}
                  <textarea aria-label={"Catatan telaah warning unit "+item.room_name} disabled={!!savingKey} value={draft} onChange={event => setWarningReason(key, event.target.value)} placeholder="Catatan tambahan (opsional; alasan standar otomatis)"/>
                  <div className="qrcInline">
                    {item.safe_existing_data && <button type="button" className="qrcBtn success" disabled={!!savingKey || (draft.trim().length > 0 && draft.trim().length < 10)} onClick={() => void reviewWarningGroup(item, 'accept_verified_existing_data')}>
                      {saving ? 'Memproses…' : 'Konfirmasi data sumber telah pulih'}
                    </button>}
                    {!item.safe_existing_data && item.safe_derived_value && <button type="button" className="qrcBtn success" disabled={!!savingKey || (draft.trim().length > 0 && draft.trim().length < 10)} onClick={() => void reviewWarningGroup(item, 'accept_derived_value')}>
                      {saving ? 'Memproses…' : 'Terima hasil hitung ulang'}
                    </button>}
                    {!needsCorrection && !item.safe_existing_data && <button type="button" className="qrcBtn warning" disabled={!!savingKey || (draft.trim().length > 0 && draft.trim().length < 10)} onClick={() => void reviewWarningGroup(item, 'needs_source_correction')}>
                      Tandai perlu koreksi sumber
                    </button>}
                  </div>
                </div></td>
              </tr>
            })}</tbody>
          </table></WorkspaceTableViewport>}
        {correctionWarnings > 0 && <>
          <button type="button" className="qrcBtn" style={{margin:"12px 0"}} aria-expanded={showSourceCorrections} onClick={() => setShowSourceCorrections(v => !v)}>{showSourceCorrections ? "Tutup catatan sumber" : "Lihat "+count(correctionWarnings)+" warning yang telah ditelaah"}</button>
          {showSourceCorrections && <div style={{display:"grid",gap:8}}><p className="qrcMuted">Catatan ini tidak memerlukan penulisan alasan ulang. Perubahan data hanya dapat dilakukan bila tersedia bukti sumber; angka tidak diimputasi.</p>{sortedWarningGroups.filter(item => item.needs_source_correction_count > 0).map(item => <div key={warningKey(item)} className="qrcAuditItem" style={{overflowWrap:"anywhere"}}><div><strong>{item.room_name}</strong><span className="qrcMuted">{count(item.needs_source_correction_count)} catatan</span></div><div>{item.warning_text}</div><span className="qrcBadge manual">Bukti sumber diperlukan</span></div>)}</div>}
        </>}
      </section>

      <section className="qrcPanel">
        <button type="button" className="qrcPanelHead" style={{ width: '100%', textAlign: 'left', border: 0, background: 'var(--aureka-dialog-surface)', color:'var(--aureka-color-foreground)', cursor: 'pointer' }} onClick={() => setShowAudit(value => !value)} aria-expanded={showAudit}>
          <div><h3>Riwayat rekonsiliasi</h3><p>Keputusan massal terakhir, sumber, target pemetaan, alasan, dan waktu tindakan.</p></div>
          <span className="qrcBadge">{showAudit ? 'Tutup' : 'Lihat ' + count(recentAudit.length) + ' tindakan'}</span>
        </button>
        {showAudit && (recentAudit.length === 0 ? <div className="qrcEmpty">Belum ada tindakan rekonsiliasi pada cakupan ini.</div> :
          <div>{recentAudit.map(item => <div className="qrcAuditItem" key={item.id}>
            <div><strong>{item.room_id} · {item.profile_year}</strong><span className="qrcMuted">{dateLabel(item.created_at)}</span></div>
            <div><strong>{actionLabel[item.action_type] ?? item.action_type}</strong><span className="qrcMuted">{item.source_label ?? 'Warning sumber'} {item.source_code ? '· kode sumber ' + item.source_code : ''}</span>
              {item.target_label && <span className="qrcMuted">→ {item.target_label} · {item.target_code == null ? 'Eksklusi' : 'kode '+item.target_code}</span>}
              <span className="qrcMuted">Alasan: {item.decision_note}</span>
            </div>
            <span className="qrcBadge">{item.affected_record ? 'Record #' + item.affected_record.slice(0, 8) : 'Riwayat tindakan'}</span>
          </div>)}</div>)}
      </section>
    </>}
  </section>
}
