'use client'
import SourceLinkedActionsPanel from '@/components/governance/SourceLinkedActionsPanel'
import WorkspaceTableViewport from '@/components/workspace/WorkspaceTableViewport'
import { toUserFacingError } from '@/lib/ui/error-feedback'

import AsyncStatePanel from '@/components/AsyncStatePanel'
import WorkspaceModuleHeader from '@/components/workspace/WorkspaceModuleHeader'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAccessibleDialog } from '@/components/layout/useAccessibleDialog'
import { paginateGrid } from '@/lib/aureka/grid-pagination'
import { aurekaSupabase } from '@/lib/aureka/supabase'

type Room = { id: number; name: string }
type StaffOption = { id: string; employee_code: string; display_name: string; profession_group: string; position_title: string; room_id: number; room_name: string }
type AuditType = 'clinical' | 'death'
type Phase = { id: string; label: string; hint: string; optional?: boolean }
type PhaseReview = { score: number | null; comment: string; notApplicable: boolean }
type ReviewDraft = {
  background: string
  phases: Record<string, PhaseReview>
  overallScore: number | null
  careIssue: '' | 'yes' | 'no' | 'uncertain'
  contribution: '' | 'yes' | 'no' | 'uncertain' | 'not_applicable'
  avoidabilityScore: number | null
  learningPoints: string
  actions: string
}
type Episode = {
  id: string
  sourceKey: string
  sourceRecordId: string | null
  source: 'database' | 'local'
  roomId: number | null
  unit: string
  name: string
  rm: string
  sex: string
  age: string
  admit: string
  discharge: string
  caseDate: string
  diagnosis: string
  dpjp: string
  outcome: string
  isDeath: boolean
  updatedAt: string
}
type AuditRow = {
  id: string
  room_id: number
  source_record_id: string | null
  source_subject_key: string
  audit_type: AuditType
  review_period: string
  episode_snapshot: Record<string, any>
  criteria_snapshot: Record<string, any>
  review_json: Record<string, any>
  overall_care_score: number | null
  care_issue_identified: string | null
  contribution_to_outcome: string | null
  avoidability_score: number | null
  status: string
  created_at: string
  updated_at: string
}
type Props = { initialRoomId: number | null; rooms: Room[]; isAdmin: boolean; isValidator?: boolean; dataFirst?: boolean; lockRoomScope?: boolean; initialAuditType?: AuditType; onAskNara?: (prompt: string, pageContext: string) => void }

const sb = aurekaSupabase
const q = () => sb.schema('aureka_quality')
const PHASES: Phase[] = [
  { id: 'admission', label: 'Admisi dan perawatan awal', hint: 'Fokus 24 jam pertama sejak masuk rumah sakit.' },
  { id: 'ongoing', label: 'Perawatan lanjutan', hint: 'Pemantauan, respons terapi, eskalasi dan koordinasi selama perawatan.' },
  { id: 'procedure', label: 'Perawatan selama prosedur', hint: 'Isi jika pasien menjalani tindakan atau prosedur.', optional: true },
  { id: 'perioperative', label: 'Perioperatif / perawatan prosedural', hint: 'Isi bila perawatan pra-, intra- atau pascaprosedur relevan.', optional: true },
  { id: 'end_of_life', label: 'Akhir hayat / pemulangan', hint: 'Pada kasus kematian, nilai pengenalan kondisi terminal, keputusan, kenyamanan dan komunikasi.' },
]
const CARE_SCORES = [
  { value: 1, label: '1, Sangat buruk' },
  { value: 2, label: '2, Buruk' },
  { value: 3, label: '3, Adekuat' },
  { value: 4, label: '4, Baik' },
  { value: 5, label: '5, Sangat baik' },
]
const AVOIDABILITY = [
  { value: 1, label: '1, Pasti dapat dicegah' },
  { value: 2, label: '2, Sangat mungkin dapat dicegah' },
  { value: 3, label: '3, Kemungkinan dapat dicegah >50%' },
  { value: 4, label: '4, Kemungkinan dapat dicegah <50%' },
  { value: 5, label: '5, Ada sedikit bukti dapat dicegah' },
  { value: 6, label: '6, Pasti tidak dapat dicegah' },
]
const CSS = ".acd{display:grid;gap:14px}.acdPanel{position:relative;overflow:hidden;background:linear-gradient(135deg,rgba(255,255,255,.56),rgba(255,255,255,.28));border:1px solid rgba(255,255,255,.72);border-radius:24px;box-shadow:var(--shadow),inset 0 1px 0 rgba(255,255,255,.72);backdrop-filter:blur(22px) saturate(155%);-webkit-backdrop-filter:blur(22px) saturate(155%)}.acdHero{padding:20px 22px;display:flex;justify-content:space-between;align-items:flex-start;gap:18px}.acdHero h3{margin:4px 0;font-size:25px;letter-spacing:-.045em}.acdHero p{max-width:800px;margin:0;color:var(--muted);font-size:12px;line-height:1.6}.acdEyebrow{font-size:12px;font-weight:900;letter-spacing:.12em;color:var(--accent)}.acdActions{display:flex;gap:7px;flex-wrap:wrap}.acdBtn{min-height:40px;border:1px solid rgba(255,255,255,.82);background:rgba(255,255,255,.55);color:var(--accent2);border-radius:12px;padding:9px 13px;font-size:12px;font-weight:850;cursor:pointer}.acdBtn.primary{background:linear-gradient(135deg,var(--accent),var(--accent2));border-color:transparent;color:#fff}.acdBtn:disabled{opacity:.5;cursor:not-allowed}.acdMode{display:flex;gap:8px;flex-wrap:wrap;padding:7px}.acdMode button{flex:1;min-width:180px;border:1px solid rgba(255,255,255,.7);border-radius:15px;background:rgba(255,255,255,.34);padding:12px 14px;text-align:left;color:var(--ink);font-weight:850;font-size:12px;cursor:pointer}.acdMode button span{display:block;margin-top:4px;color:var(--muted);font-size:12px;font-weight:500;line-height:1.45}.acdMode button.active{background:linear-gradient(135deg,rgba(255,255,255,.82),rgba(var(--accent-rgb),.13));border-color:rgba(var(--accent-rgb),.28);color:var(--accent2)}.acdFilters{padding:16px 18px}.acdFilterGrid{display:grid;grid-template-columns:1.1fr .65fr 1.7fr 1.5fr;gap:10px}.acdField label{display:block;margin:0 0 6px 2px;color:var(--muted);font-size:12px;font-weight:850}.acdField input,.acdField select{width:100%;min-height:42px;border:1px solid rgba(35,63,50,.14);border-radius:12px;background:rgba(255,255,255,.66);padding:10px 12px;color:var(--ink);font:inherit;font-size:12px;outline:none}.acdKpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.acdKpi{padding:14px 16px}.acdKpi span{color:var(--muted);font-size:12px;font-weight:850}.acdKpi strong{display:block;margin:5px 0 2px;font-size:25px;letter-spacing:-.04em}.acdKpi small{color:var(--muted);font-size:12px}.acdInfo{padding:11px 14px;border-radius:13px;background:rgba(255,255,255,.52);border:1px solid var(--line);color:var(--muted);font-size:12px;line-height:1.55}.acdInfo.warn{background:#fff7e5;color:#805c20;border-color:#f2e2ba}.acdInfo.error{background:#fff0ed;color:#9a4033;border-color:#f4d2cc}.acdTableWrap{overflow:auto;max-height:calc(100vh - 455px);border-radius:0 0 22px 22px}table.acdTable{width:100%;min-width:900px;border-collapse:separate;border-spacing:0;font-size:12px}table.acdTable th,table.acdTable td{padding:11px 12px;border-bottom:1px solid var(--line);vertical-align:top;text-align:left}table.acdTable th{position:sticky;top:0;background:rgba(248,251,249,.96);font-size:12px;color:var(--muted);z-index:2}table.acdTable td{white-space:normal}table.acdTable tbody tr:hover{background:rgba(255,255,255,.45)}.acdName{font-weight:900;color:var(--accent2)}.acdSmall{margin-top:4px;color:var(--muted);font-size:12px}.acdPill{display:inline-flex;align-items:center;padding:5px 8px;border-radius:999px;background:rgba(255,255,255,.6);border:1px solid var(--line);font-size:12px;font-weight:850;white-space:nowrap}.acdPill.green{background:var(--accent-soft);border-color:transparent;color:var(--accent2)}.acdPill.amber{background:#fff2d7;border-color:#f2dfb4;color:#7d5a1d}.acdPill.red{background:#ffebe7;border-color:#f1d2cc;color:#923e34}.acdEmpty{display:grid;place-items:center;min-height:145px;padding:22px;text-align:center;color:var(--muted);font-size:12px;line-height:1.6}.acdDrawerBack{position:fixed;inset:0;z-index:var(--aureka-z-dialog,2147483500);background:rgba(9,24,17,.3);backdrop-filter:blur(5px);display:flex;justify-content:flex-end}.acdDrawer{width:min(1000px,97vw);height:100%;display:flex;flex-direction:column;background:rgba(248,251,249,.985);box-shadow:-25px 0 70px rgba(0,0,0,.2)}.acdDrawerHead{display:flex;justify-content:space-between;gap:18px;padding:19px 22px;border-bottom:1px solid var(--line)}.acdDrawerHead h4{margin:4px 0;font-size:22px;letter-spacing:-.035em}.acdDrawerHead p{margin:0;color:var(--muted);font-size:12px;line-height:1.5}.acdClose{width:44px;height:44px;border:0;border-radius:12px;background:#e9eeeb;font-size:22px;color:var(--ink);cursor:pointer}.acdDrawerBody{flex:1;min-height:0;overflow:auto;padding:18px 22px}.acdEpisodeSummary{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}.acdMetaBox{padding:10px 12px;border:1px solid var(--line);background:rgba(255,255,255,.6);border-radius:13px;min-width:0}.acdMetaBox span{display:block;color:var(--muted);font-size:12px;font-weight:800}.acdMetaBox strong{display:block;margin-top:4px;font-size:12px;overflow-wrap:anywhere}.acdSectionTitle{margin:19px 0 8px;display:flex;justify-content:space-between;align-items:flex-end;gap:12px}.acdSectionTitle h5{margin:0;font-size:15px}.acdSectionTitle p{margin:3px 0 0;color:var(--muted);font-size:12px;line-height:1.5}.acdPhase{border:1px solid var(--line);background:rgba(255,255,255,.62);border-radius:15px;padding:13px 14px;margin:9px 0}.acdPhaseHead{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}.acdPhaseHead strong{font-size:12px}.acdPhaseHead p{margin:4px 0 0;color:var(--muted);font-size:12px;line-height:1.5}.acdPhaseFields{display:grid;grid-template-columns:210px minmax(0,1fr);gap:10px;margin-top:11px}.acdPhaseFields label,.acdEditorField label{display:block;margin-bottom:5px;font-size:12px;font-weight:850;color:var(--muted)}.acdPhaseFields select,.acdPhaseFields textarea,.acdEditorField select,.acdEditorField textarea{width:100%;min-height:39px;border:1px solid rgba(35,63,50,.14);border-radius:11px;background:#fff;padding:9px 10px;font:inherit;font-size:12px;color:var(--ink)}.acdPhaseFields textarea,.acdEditorField textarea{min-height:72px;resize:vertical;line-height:1.5}.acdPhaseFields .acdComment{min-width:0}.acdCheck{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--muted);white-space:nowrap}.acdCheck input{accent-color:var(--accent)}.acdEditorGrid{display:grid;grid-template-columns:1fr 1fr;gap:11px}.acdEditorField{min-width:0}.acdDrawerFoot{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:13px 22px;border-top:1px solid var(--line);background:rgba(255,255,255,.87)}.acdFootNote{font-size:12px;color:var(--muted);line-height:1.45}.acdSource{display:inline-flex;margin-left:6px;font-size:12px;color:var(--muted)}@media(max-width:1100px){.acdFilterGrid{grid-template-columns:1fr 1fr}.acdFilterGrid .acdField:last-child{grid-column:1/-1}.acdEpisodeSummary{grid-template-columns:1fr 1fr}.acdPhaseFields{grid-template-columns:180px minmax(0,1fr)}}@media(max-width:760px){.acdHero{display:block}.acdActions{margin-top:10px}.acdKpis{grid-template-columns:1fr}.acdFilterGrid{grid-template-columns:1fr}.acdFilterGrid .acdField:last-child{grid-column:auto}.acdDrawer{width:100%}.acdEpisodeSummary{grid-template-columns:1fr 1fr}.acdPhaseFields{grid-template-columns:1fr}.acdEditorGrid{grid-template-columns:1fr}.acdDrawerFoot{align-items:flex-start;flex-direction:column}.acdTableWrap{max-height:calc(100vh - 560px)}}@media(max-width:480px){.acdEpisodeSummary{grid-template-columns:1fr}.acdMode button{min-width:0}}"

function objectValue(value: any): Record<string, any> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, any> : {}
}
function textValue(...values: any[]): string {
  for (const value of values) {
    if (value != null && String(value).trim() !== '') return String(value).trim()
  }
  return ''
}
function norm(value: unknown): string {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}
function labelValue(record: Record<string, any>, labels: string[]): string {
  const keys = Object.keys(record)
  for (const label of labels) {
    const found = keys.find((key) => norm(key) === norm(label))
    if (found && record[found] != null && String(record[found]).trim() !== '') return String(record[found]).trim()
  }
  return ''
}
function isDeathOutcome(value: string): boolean {
  return /meninggal|death|deceased|died|expired|dead on arrival|\bdoa\b/.test(norm(value))
}
function makeDraft(source?: any): ReviewDraft {
  const input = objectValue(source)
  const incomingPhases = objectValue(input.phases)
  const phases: Record<string, PhaseReview> = {}
  PHASES.forEach((phase) => {
    const item = objectValue(incomingPhases[phase.id])
    const rawScore = item.score == null || item.score === '' ? null : Number(item.score)
    phases[phase.id] = {
      score: rawScore != null && Number.isFinite(rawScore) && rawScore >= 1 && rawScore <= 5 ? rawScore : null,
      comment: String(item.comment ?? ''),
      notApplicable: Boolean(item.notApplicable),
    }
  })
  const score = input.overall_score == null || input.overall_score === '' ? null : Number(input.overall_score)
  const issue = ['yes', 'no', 'uncertain'].includes(String(input.care_issue_identified)) ? input.care_issue_identified : ''
  const contribution = ['yes', 'no', 'uncertain', 'not_applicable'].includes(String(input.contribution_to_death)) ? input.contribution_to_death : ''
  const avoidability = input.avoidability_score == null || input.avoidability_score === '' ? null : Number(input.avoidability_score)
  return {
    background: String(input.background ?? ''),
    phases,
    overallScore: score != null && Number.isFinite(score) && score >= 1 && score <= 5 ? score : null,
    careIssue: issue,
    contribution,
    avoidabilityScore: avoidability != null && Number.isFinite(avoidability) && avoidability >= 1 && avoidability <= 6 ? avoidability : null,
    learningPoints: String(input.learning_points ?? ''),
    actions: String(input.recommended_actions ?? ''),
  }
}
function buildEpisode(row: any, roomMap: Map<number, string>): Episode {
  const core = objectValue(row.core_data ?? row.subject_json)
  const form = objectValue(core.form_fields ?? core.form_data)
  const roomId = Number(row.room_id ?? core.room_id) || null
  const admit = textValue(core.admission_at, core.admit, labelValue(form, ['Tanggal Masuk', 'Tanggal Masuk Rawat', 'Tanggal Admisi']), row.record_date)
  const discharge = textValue(core.discharge_at, core.discharge, labelValue(form, ['Tanggal Keluar', 'Tanggal Pulang', 'Tanggal Keluar Rawat']))
  const outcome = textValue(
    labelValue(form, ['Status Akhir', 'Status Pasien', 'Status Pulang', 'Kondisi Pulang', 'Cara Keluar', 'Keadaan Keluar', 'Outcome', 'Status Keluar', 'Hasil Akhir']),
    core.discharge_disposition, core.discharge_status, core.final_outcome, core.patient_outcome, core.outcome,
  )
  return {
    id: String(row.id),
    sourceKey: 'db:' + String(row.id),
    sourceRecordId: String(row.id),
    source: 'database',
    roomId,
    unit: textValue(core.unit_name, roomMap.get(Number(roomId)), 'Unit tidak diketahui'),
    name: textValue(core.patient_name, labelValue(form, ['Nama Pasien']), 'Nama belum tersedia'),
    rm: textValue(core.medical_record_no, core.rm, labelValue(form, ['No. Rekam Medis', 'No. RM'])),
    sex: textValue(core.sex, labelValue(form, ['Jenis Kelamin'])),
    age: textValue(core.age, labelValue(form, ['Umur', 'Usia'])),
    admit,
    discharge,
    caseDate: discharge || admit || String(row.record_date ?? ''),
    diagnosis: textValue(core.diagnosis, core.dx, labelValue(form, ['Diagnosa Tegak', 'Diagnosa', 'Diagnosis Medis', 'Diagnosa Pasien', 'Diagnosa IGD', 'Diagnosa Operasi'])),
    dpjp: textValue(core.dpjp, labelValue(form, ['DPJP', 'Dokter Penanggung Jawab Pelayanan'])),
    outcome,
    isDeath: isDeathOutcome(outcome),
    updatedAt: textValue(row.updated_at, row.created_at),
  }
}
function buildLocalEpisode(row: any, roomMap: Map<number, string>): Episode {
  const form = objectValue(row.formData ?? row.form_data)
  const roomId = Number(row.roomId ?? row.room_id) || null
  const admit = textValue(row.admit, row.admission_at, labelValue(form, ['Tanggal Masuk', 'Tanggal Masuk Rawat']), row.recordDate)
  const discharge = textValue(row.discharge, row.discharge_at, labelValue(form, ['Tanggal Keluar', 'Tanggal Pulang']))
  const outcome = textValue(
    row.outcome, row.dischargeDisposition, labelValue(form, ['Status Akhir', 'Status Pasien', 'Status Pulang', 'Kondisi Pulang', 'Cara Keluar', 'Keadaan Keluar', 'Outcome', 'Status Keluar', 'Hasil Akhir']),
  )
  const localId = String(row.id ?? row.recordId ?? [roomId, admit, row.rm].join(':'))
  return {
    id: localId,
    sourceKey: 'local:' + localId,
    sourceRecordId: null,
    source: 'local',
    roomId,
    unit: textValue(row.unit, roomMap.get(Number(roomId)), 'Unit tidak diketahui'),
    name: textValue(row.name, row.patient_name, labelValue(form, ['Nama Pasien']), 'Nama belum tersedia'),
    rm: textValue(row.rm, row.medical_record_no, labelValue(form, ['No. Rekam Medis', 'No. RM'])),
    sex: textValue(row.sex, labelValue(form, ['Jenis Kelamin'])),
    age: textValue(row.age, labelValue(form, ['Umur', 'Usia'])),
    admit,
    discharge,
    caseDate: discharge || admit || String(row.recordDate ?? ''),
    diagnosis: textValue(row.diagnosis, labelValue(form, ['Diagnosa Tegak', 'Diagnosa', 'Diagnosis Medis', 'Diagnosa Pasien', 'Diagnosa IGD', 'Diagnosa Operasi'])),
    dpjp: textValue(row.dpjp, labelValue(form, ['DPJP', 'Dokter Penanggung Jawab Pelayanan'])),
    outcome,
    isDeath: isDeathOutcome(outcome),
    updatedAt: textValue(row.updatedAt, row.updated_at),
  }
}
function phaseStatus(audit: AuditRow | undefined): string {
  if (!audit) return 'Belum ditelaah'
  if (audit.status === 'validated') return 'Tervalidasi'
  if (audit.status === 'submitted') return 'Menunggu telaah'
  if (audit.status === 'reopened') return 'Perlu perbaikan'
  if (audit.status === 'archived') return 'Diarsipkan'
  return 'Draf'
}
function reviewPeriod(episode: Episode): string {
  const value = episode.caseDate.slice(0, 4)
  return /^\d{4}$/.test(value) ? value : String(new Date().getFullYear())
}

export default function ClinicalDeathAuditWorkspace({ initialRoomId, rooms, isAdmin, isValidator = false, dataFirst = false, lockRoomScope = false, initialAuditType = 'clinical', onAskNara }: Props) {
  const auditType = initialAuditType
  const [showList, setShowList] = useState(false)
  const [roomFilter, setRoomFilter] = useState<number | null>(lockRoomScope ? initialRoomId : isAdmin ? null : initialRoomId ?? rooms[0]?.id ?? null)
  useEffect(() => { if (lockRoomScope && initialRoomId != null && roomFilter !== initialRoomId) setRoomFilter(initialRoomId) }, [lockRoomScope, initialRoomId, roomFilter])
  const [yearFilter, setYearFilter] = useState<number>(new Date().getFullYear())
  const [keyword, setKeyword] = useState('')
  const [search, setSearch] = useState('')
  useEffect(() => { const receive = (event: Event) => { const detail = (event as CustomEvent<{ query?: string }>).detail; setSearch(String(detail?.query ?? '')); setKeyword('') }; window.addEventListener('aureka:workspace-search', receive); return () => window.removeEventListener('aureka:workspace-search', receive) }, [])
  const [episodes, setEpisodes] = useState<Episode[]>([])
  const [audits, setAudits] = useState<AuditRow[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [loadWarning, setLoadWarning] = useState('')
  useEffect(() => {
    const text = message || loadWarning
    if (!text || typeof window === 'undefined') return
    const type = /gagal|belum|tidak dapat|periksa|wajib|kesalahan|warning/i.test(text) ? 'error' : /berhasil|tersimpan|dikirim|dihapus|diperbarui/i.test(text) ? 'success' : 'info'
    window.dispatchEvent(new CustomEvent('aureka:notification', { detail: { message: text, type, module: 'Audit Klinis dan Kematian' } }))
  }, [message, loadWarning])
  const [editorOpen, setEditorOpen] = useState(false)
  const [activeEpisode, setActiveEpisode] = useState<Episode | null>(null)
  const [activeAudit, setActiveAudit] = useState<AuditRow | null>(null)
  const [draft, setDraft] = useState<ReviewDraft>(() => makeDraft())
  const [teamStaff, setTeamStaff] = useState<StaffOption[]>([])
  const [auditStaffIds, setAuditStaffIds] = useState<Record<string, string>>({})
  const [dpjpStaffId, setDpjpStaffId] = useState('')
  const [savedDpjpStaffId, setSavedDpjpStaffId] = useState('')

  const roomMap = useMemo(() => new Map<number, string>(rooms.map((room) => [Number(room.id), room.name] as [number, string])), [rooms])
  const loadTeamStaff = useCallback(async () => {
    try {
      const { data: assignmentRows, error: assignmentError } = await q().from('staff_team_assignments')
        .select('staff_id,room_id').eq('assignment_status', 'active').eq('is_locked', true)
      if (assignmentError) throw assignmentError
      const roomByStaff = new Map<string, number>(((assignmentRows || []) as Array<{staff_id:string;room_id:number}>).map((row) => [String(row.staff_id), Number(row.room_id)]))
      const ids = Array.from(roomByStaff.keys())
      const next: StaffOption[] = []
      for (let offset = 0; offset < ids.length; offset += 100) {
        const { data, error } = await q().from('staff_directory').select('id,employee_code,display_name,profession_group,position_title,directory_status').eq('directory_status', 'available').in('id', ids.slice(offset, offset + 100)).order('display_name')
        if (error) throw error
        next.push(...(data || []).map((row: any) => {
          const roomId = Number(roomByStaff.get(String(row.id)))
          return { ...row, id: String(row.id), room_id: roomId, room_name: roomMap.get(roomId) || '' }
        }).filter((staff: StaffOption) => staff.room_name))
      }
      setTeamStaff(next)
    } catch {
      setTeamStaff([])
    }
  }, [roomMap])

  useEffect(() => { void loadTeamStaff() }, [loadTeamStaff])
  const readController = useRef<AbortController | null>(null)
  const load = useCallback(async () => {
    readController.current?.abort()
    const controller = new AbortController()
    readController.current = controller
    const isCurrent = () => readController.current === controller
    const timer = window.setTimeout(() => controller.abort(), 45000)
    setLoading(true)
    setMessage('')
    setLoadWarning('')
    try {
    // Remove the legacy shared-browser PHI cache; never read or restore its contents.
    if (typeof window !== 'undefined') { try { window.localStorage.removeItem('aureka-quality-episode-cache-v3') } catch {} }
    const readEpisodes = async () => {
      const rows: any[] = []
      let from = 0
      while (true) {
        if (controller.signal.aborted) throw new Error('Request timed out')
        const { data, error } = await q().from('quality_records')
          .select('id,room_id,profile_year,measurement_grain,record_date,subject_key,subject_json,core_data,status,created_at,updated_at')
          .eq('measurement_grain', 'patient_episode')
          .neq('status', 'archived')
          .order('created_at', { ascending: false }).order('id', { ascending: false })
          .range(from, from + 499).abortSignal(controller.signal)
        if (error) return { data: null, error }
        rows.push(...(data ?? []))
        if ((data ?? []).length < 500) break
        from += 500
      }
      return { data: rows, error: null }
    }
    const readAudits = async () => {
      const rows: any[] = []
      let from = 0
      while (true) {
        if (controller.signal.aborted) throw new Error('Request timed out')
        const { data, error } = await q().from('clinical_death_audits')
          .select('*')
          .order('updated_at', { ascending: false }).order('id', { ascending: false })
          .range(from, from + 499).abortSignal(controller.signal)
        if (error) return { data: null, error }
        rows.push(...(data ?? []))
        if ((data ?? []).length < 500) break
        from += 500
      }
      return { data: rows, error: null }
    }
    const [episodeResult, auditResult] = await Promise.all([readEpisodes(), readAudits()])
    if (!isCurrent()) return
    if (controller.signal.aborted) throw new Error('Request timed out')
    if (episodeResult.error || auditResult.error) throw episodeResult.error || auditResult.error
    const databaseEpisodes = (episodeResult.data ?? []).map((row: any) => buildEpisode(row, roomMap))
    const nextAudits = (auditResult.data ?? []) as AuditRow[]
    const nextLinks: Record<string, string> = {}
    const auditIds = nextAudits.map((row) => String(row.id)).filter(Boolean)
    for (let offset = 0; offset < auditIds.length; offset += 100) {
      if (controller.signal.aborted) throw new Error('Request timed out')
      const { data: linkRows, error: linkError } = await q().from('staff_entity_attributions')
        .select('entity_id,staff_id,field_key').eq('entity_type', 'clinical_death_audit').eq('field_key', 'dpjp').in('entity_id', auditIds.slice(offset, offset + 100)).abortSignal(controller.signal)
      if (linkError) throw linkError
      ;(linkRows || []).forEach((link: any) => { nextLinks[String(link.entity_id)] = String(link.staff_id) })
    }
    if (!isCurrent()) return
    if (controller.signal.aborted) throw new Error('Request timed out')
    setAudits(nextAudits)
    setAuditStaffIds(nextLinks)
    setEpisodes(databaseEpisodes)
    } catch (cause) {
      if (isCurrent()) {
        setEpisodes([])
        setAudits([])
        setAuditStaffIds({})
        setLoadWarning(controller.signal.aborted
          ? 'Pemuatan data melebihi batas waktu. Silakan coba lagi.'
          : toUserFacingError(cause, { fallback: 'Data audit belum dapat dimuat. Periksa koneksi dan coba lagi.' }))
      }
    } finally {
      window.clearTimeout(timer)
      if (isCurrent()) setLoading(false)
    }
  }, [roomMap])

  useEffect(() => {
    void load()
    return () => {
      const controller = readController.current
      readController.current = null
      controller?.abort()
    }
  }, [load])

  const filteredEpisodes = useMemo(() => {
    return episodes.filter((episode) => {
      if (roomFilter != null && Number(episode.roomId) !== Number(roomFilter)) return false
      if (yearFilter && episode.caseDate && episode.caseDate.slice(0, 4) && Number(episode.caseDate.slice(0, 4)) !== yearFilter) return false
      if (auditType === 'death' && !episode.isDeath) return false
      const dxTerm = norm(keyword)
      if (dxTerm && !norm(episode.diagnosis).includes(dxTerm)) return false
      const searchTerm = norm(search)
      if (searchTerm && !norm([episode.name, episode.rm, episode.diagnosis, episode.dpjp, episode.unit, episode.outcome].join(' ')).includes(searchTerm)) return false
      return true
    }).sort((a, b) => String(b.caseDate).localeCompare(String(a.caseDate)))
  }, [episodes, roomFilter, yearFilter, auditType, keyword, search])

  const [page, setPage] = useState(1)
  useEffect(() => setPage(1), [roomFilter, yearFilter, auditType, keyword, search])
  const candidatePage = paginateGrid(filteredEpisodes, page, 25)

  const existingFor = (episode: Episode): AuditRow | undefined => {
    return audits.find((audit) => audit.source_subject_key === episode.sourceKey &&
      audit.audit_type === auditType && audit.review_period === reviewPeriod(episode) && audit.status !== 'archived')
  }
  const startedCount = filteredEpisodes.filter((episode) => !!existingFor(episode)).length
  const pendingCount = filteredEpisodes.filter((episode) => {
    const audit = existingFor(episode)
    return !audit || ['draft', 'reopened'].includes(String(audit.status))
  }).length

  const openReview = (episode: Episode, audit?: AuditRow) => {
    const linkedStaffId = audit?.id ? (auditStaffIds[audit.id] || '') : ''
    setActiveEpisode(episode)
    setActiveAudit(audit ?? null)
    setDraft(makeDraft(audit?.review_json))
    setDpjpStaffId(linkedStaffId)
    setSavedDpjpStaffId(linkedStaffId)
    setMessage('')
    setEditorOpen(true)
  }
  const updatePhase = (phaseId: string, patch: Partial<PhaseReview>) => {
    setDraft((current) => ({
      ...current,
      phases: { ...current.phases, [phaseId]: { ...current.phases[phaseId], ...patch } },
    }))
  }

  const saveReview = async (nextStatus: 'draft' | 'submitted') => {
    if (isValidator) {
      setMessage('Mode baca saja: akun Validator dapat meninjau hasil, tetapi tidak mengubah penilaian klinis.')
      return
    }
    if (!activeEpisode || saving) return
    if (activeEpisode.roomId == null) {
      setMessage('Episode belum terpetakan ke unit yang valid. Telaah tidak dapat disimpan.')
      return
    }
    if (nextStatus === 'submitted' && activeEpisode.dpjp.trim() && !dpjpStaffId && !savedDpjpStaffId) {
      setMessage('Pilih identitas DPJP dari roster terkunci unit untuk menautkan nama sumber ke direktori AUREKA sebelum mengajukan telaah.')
      return
    }
    if (dpjpStaffId && dpjpStaffId !== savedDpjpStaffId && !teamStaff.some((staff) => staff.id === dpjpStaffId && Number(staff.room_id) === Number(activeEpisode.roomId))) {
      setMessage('Identitas DPJP baru harus berasal dari roster terkunci pada unit episode ini.')
      return
    }
    if (nextStatus === 'submitted') {
      if (draft.overallScore == null) {
        setMessage('Isi skor mutu pelayanan keseluruhan sebelum mengajukan telaah.')
        return
      }
      const rated = PHASES.filter((phase) => !draft.phases[phase.id]?.notApplicable && draft.phases[phase.id]?.score != null)
      if (!rated.length) {
        setMessage('Nilai setidaknya satu fase perawatan sebelum mengajukan telaah.')
        return
      }
      if (rated.some((phase) => String(draft.phases[phase.id]?.comment ?? '').trim().length < 10)) {
        setMessage('Setiap fase yang diberi skor wajib disertai alasan klinis singkat (minimal 10 karakter).')
        return
      }
      if (draft.careIssue === '') {
        setMessage('Tentukan apakah ditemukan masalah mutu pelayanan.')
        return
      }
      if (auditType === 'death' && draft.careIssue === 'yes' && draft.contribution === '') {
        setMessage('Pada audit kematian, tentukan apakah masalah pelayanan mungkin berkontribusi terhadap kematian.')
        return
      }
      if (draft.careIssue === 'yes' && String(draft.actions).trim().length < 10) {
        setMessage('Temuan masalah mutu harus disertai rencana tindak lanjut yang dapat dilaksanakan.')
        return
      }
    }
    setSaving(true)
    setMessage('')
    try {
      const { data: userData, error: userError } = await sb.auth.getUser()
      if (userError || !userData.user) throw new Error('Sesi login tidak ditemukan. Silakan masuk kembali.')
      const period = reviewPeriod(activeEpisode)
      const reviewJson = {
        background: draft.background,
        phases: draft.phases,
        overall_score: draft.overallScore,
        care_issue_identified: draft.careIssue,
        contribution_to_death: auditType === 'death' ? draft.contribution : 'not_applicable',
        avoidability_score: auditType === 'death' ? draft.avoidabilityScore : null,
        learning_points: draft.learningPoints,
        recommended_actions: draft.actions,
      }
      const payload: Record<string, any> = {
        room_id: activeEpisode.roomId,
        source_record_id: activeEpisode.sourceRecordId,
        source_subject_key: activeEpisode.sourceKey,
        audit_type: auditType,
        review_period: period,
        episode_snapshot: {
          source: activeEpisode.source,
          source_episode_id: activeEpisode.id,
          patient_name: activeEpisode.name,
          medical_record_no: activeEpisode.rm,
          sex: activeEpisode.sex,
          age: activeEpisode.age,
          admission_date: activeEpisode.admit,
          discharge_date: activeEpisode.discharge,
          diagnosis: activeEpisode.diagnosis,
          dpjp: activeEpisode.dpjp,
          unit_name: activeEpisode.unit,
          outcome: activeEpisode.outcome,
        },
        criteria_snapshot: {
          audit_type: auditType,
          review_period: period,
          room_id: roomFilter,
          unit_name: roomFilter == null ? 'Semua unit' : roomMap.get(Number(roomFilter)) ?? activeEpisode.unit,
          diagnosis_keyword: keyword.trim(),
          search_filter: search.trim(),
          selection_rule: auditType === 'death' ? 'Outcome episode secara eksplisit menunjukkan kematian' : 'Episode pasien sesuai filter audit klinis',
        },
        review_json: reviewJson,
        overall_care_score: draft.overallScore,
        care_issue_identified: draft.careIssue || null,
        contribution_to_outcome: auditType === 'death' ? draft.contribution || null : 'not_applicable',
        avoidability_score: auditType === 'death' ? draft.avoidabilityScore : null,
        status: nextStatus,
      }
      const { error } = await sb.rpc('aureka_save_clinical_audit', {
        p_kind: 'death',
        p_id: activeAudit?.id ?? null,
        p_expected_updated_at: activeAudit?.updated_at ?? null,
        p_payload: payload,
        p_staff_changes: dpjpStaffId === savedDpjpStaffId ? {} : { dpjp: dpjpStaffId || null },
      })
      if (error?.code === '23505') {
        setMessage('Telaah untuk episode dan periode ini sudah ada. Muat ulang daftar untuk membukanya.')
        return
      }
      if (error?.code === 'P0001') {
        setMessage('Telaah tidak dapat diubah atau sudah diperbarui. Buka ulang telaah sebelum menyimpan.')
        return
      }
      if (error) throw error
      await load()
      setEditorOpen(false)
      setActiveEpisode(null)
      setActiveAudit(null)
      setMessage(nextStatus === 'submitted' ? 'Telaah diajukan dan tersimpan. Identitas DPJP tertaut pada direktori AUREKA.' : 'Draf telaah tersimpan.')
      setDpjpStaffId('')
      setSavedDpjpStaffId('')
    } catch (error) {
      const detail = toUserFacingError(error, { fallback: 'Periksa koneksi atau buka ulang telaah sebelum mencoba kembali.' })
      setMessage('Gagal menyimpan telaah: ' + detail)
    } finally {
      setSaving(false)
    }
  }

  const reviewAudit = async (audit: AuditRow, nextStatus: 'validated' | 'reopened') => {
    if ((!isValidator && !isAdmin) || saving) return
    setSaving(true)
    setMessage('')
    try {
      const { data: userData, error: userError } = await sb.auth.getUser()
      if (userError || !userData.user) throw new Error('Sesi login tidak ditemukan. Silakan masuk kembali.')
      const now = new Date().toISOString()
      const { data: changed, error } = await q().from('clinical_death_audits').update({
        status: nextStatus,
        validated_by: nextStatus === 'validated' ? userData.user.id : null,
        validated_at: nextStatus === 'validated' ? now : null,
      }).eq('id', audit.id).eq('status', 'submitted').select('id').maybeSingle()
      if (error) throw error
      if (!changed) throw new Error('Status telaah sudah berubah. Muat ulang daftar sebelum melanjutkan.')
      await load()
      setEditorOpen(false)
      setActiveEpisode(null)
      setActiveAudit(null)
      setMessage(nextStatus === 'validated' ? 'Telaah berhasil divalidasi.' : 'Telaah dikembalikan untuk perbaikan.')
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Kesalahan yang tidak diketahui.'
      setMessage('Gagal memperbarui status telaah: ' + detail)
    } finally {
      setSaving(false)
    }
  }

  const clinicalAuditDialogRef = useAccessibleDialog<HTMLElement>({open:editorOpen&&Boolean(activeEpisode),onClose:()=>{if(!saving)setEditorOpen(false)},closeOnEscape:!saving,lockScroll:true})
  const supportPanels=<>
{(() => {
        const stages = [
          { key: 'todo', label: 'Belum ditelaah', hint: 'Siap dimulai', tone: 'idle' },
          { key: 'draft', label: 'Draf / perlu perbaikan', hint: 'Sedang dikerjakan reviewer', tone: 'amber' },
          { key: 'submitted', label: 'Menunggu validasi', hint: 'Sudah diajukan', tone: 'blue' },
          { key: 'validated', label: 'Tervalidasi', hint: 'Selesai', tone: 'green' },
        ].map((stage, index) => ({ ...stage, count: filteredEpisodes.filter((episode) => { const audit = existingFor(episode); if (index === 0) return !audit; if (index === 1) return !!audit && ['draft', 'reopened'].includes(String(audit.status)); if (index === 2) return !!audit && audit.status === 'submitted'; return !!audit && audit.status === 'validated' }).length }))
        const total = filteredEpisodes.length
        return <section className="acdPipeline" aria-label="Status telaah">
          <div className="acdPipeHead">
            <div><span className="acdPipeEyebrow">{auditType === 'death' ? 'Audit kematian' : 'Audit klinis'} · {yearFilter || 'semua tahun'}</span><strong>{total.toLocaleString('id-ID')} <small>kasus kandidat</small></strong></div>
            <p>{startedCount.toLocaleString('id-ID')} sudah ditelaah · {pendingCount.toLocaleString('id-ID')} belum diajukan atau perlu perbaikan</p>
          </div>
          <div className="acdPipeBar" aria-hidden="true">{stages.map((stage) => <i key={stage.key} className={stage.tone} style={{ flexGrow: total ? stage.count : 0 }} />)}{!total && <i className="empty" />}</div>
          <ol className="acdStages">{stages.map((stage) => <li key={stage.key} className={stage.tone}><span className="acdStageDot" aria-hidden="true" /><div><b>{stage.count.toLocaleString('id-ID')}</b><span>{stage.label}</span><small>{stage.hint}</small></div></li>)}</ol>
        </section>
      })()}

      <details className="acdAbout">
        <summary>Tentang data dan cara penilaian</summary>
        <ul>
          <li>Kasus dipilih otomatis berdasarkan filter. Reviewer tetap wajib memeriksa kebenaran data episode dan catatan klinis sebelum menilai.</li>
          <li>Hanya pasien yang tercatat di logbook Aureka. SIMRS belum terhubung.</li>
          <li>Status telaah tidak menyatakan ketercegahan atau mutu klinis.</li>
        </ul>
      </details>
  </>
  return (
    <div className="acd">
      <style>{CSS}</style>
      <WorkspaceModuleHeader
        className="acdHero"
        title={auditType === 'death' ? 'Audit Kematian' : 'Audit Klinis'}
        metrics={showList ? [
          { label: 'Kandidat dalam cakupan', value: loading || loadWarning ? '-' : filteredEpisodes.length },
          { label: 'Sudah ditelaah', value: loading || loadWarning ? '-' : startedCount },
        ] : undefined}
        loading={loading}
        actions={<button type="button" className="acdBtn" disabled={loading || saving} onClick={() => void load()}>{loading ? 'Memuat…' : '↻ Muat ulang'}</button>}
      />
      <p className="workspaceClinicalDisclaimer" role="note">Penilaian bukan penetapan kesalahan individu atau kesimpulan otomatis bahwa kematian dapat dicegah.</p>

      {loadWarning && !loading && <AsyncStatePanel state="error" title="Data audit belum dapat dimuat" description={loadWarning} onRetry={() => void load()} />}
      {!showList ? <section className="acdVisualOverview" aria-label="Ringkasan audit klinis dan kematian">
        <div className="acdKpis">
          <article className="acdKpi"><span>Kandidat {auditType === 'death' ? 'audit kematian' : 'audit klinis'}</span><strong>{loading || loadWarning ? '-' : filteredEpisodes.length.toLocaleString('id-ID')}</strong><small>Episode sesuai cakupan dan tahun aktif</small></article>
          <article className="acdKpi"><span>Sudah ditelaah</span><strong>{loading || loadWarning ? '-' : startedCount.toLocaleString('id-ID')}</strong><small>Memiliki rekam telaah pada periode</small></article>
          <article className="acdKpi"><span>Belum diajukan / perlu perbaikan</span><strong>{loading || loadWarning ? '-' : pendingCount.toLocaleString('id-ID')}</strong><small>Perlu tindakan reviewer</small></article>
        </div>
        <section className="acdPanel">
          <div className="acdSectionTitle"><div><h5>Perkembangan telaah</h5><p>Ringkasan telaah tanpa identitas pasien.</p></div></div>
          <div className="acdActions">
            <button type="button" className="acdBtn primary" disabled={loading || !!loadWarning} onClick={() => setShowList(true)}>{auditType === 'death' ? 'Lihat Daftar Pasien Meninggal' : 'Lihat Daftar Pasien dengan Audit Klinis'}</button>
            {onAskNara && <button type="button" className="acdBtn" onClick={() => onAskNara('Analisis agregat Audit ' + (auditType === 'death' ? 'Kematian' : 'Klinis') + ' pada cakupan dan periode yang sedang dipilih. Jelaskan jumlah kandidat, status telaah, kelengkapan data dan prioritas perbaikan. Jangan menampilkan nama atau nomor rekam medis dan jangan mengubah data.', 'Peningkatan Kinerja Klinis · Visual Intelligence · ' + (auditType === 'death' ? 'Audit Kematian' : 'Audit Klinis'))}>Analisis dengan NARA AI</button>}
            <button type="button" className="acdBtn" disabled={loading || saving} onClick={() => void load()}>{loading ? 'Memuat…' : 'Muat ulang data'}</button>
          </div>
        </section>
        <div className="acdInfo">Sumber data: episode pada Logbook AUREKA. Audit kematian hanya memasukkan episode dengan status hasil akhir meninggal yang tercatat eksplisit. Validasi sumber klinis tetap dilakukan oleh reviewer.</div>
      </section> : <>
        <div className="acdActions"><button type="button" className="acdBtn" onClick={() => setShowList(false)}>Kembali ke ringkasan</button></div>


      <section className="acdToolbar" aria-label="Jenis audit dan filter">
        <div className="acdToolbarFields">
          <label className="acdTField"><span>Unit</span><select id="acd-room" value={roomFilter ?? ''} disabled={!isAdmin || lockRoomScope} onChange={(event) => setRoomFilter(event.target.value ? Number(event.target.value) : null)}>{isAdmin && !lockRoomScope && <option value="">Semua unit</option>}{rooms.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}</select></label>
          <label className="acdTField acdTYear"><span>Tahun</span><select id="acd-year" value={yearFilter} onChange={(event) => setYearFilter(Number(event.target.value))}><option value={0}>Semua tahun</option>{[2024,2025,2026,2027,2028,2029,2030].map((year) => <option key={year} value={year}>{year}</option>)}</select></label>
          <label className="acdTField acdTTopic"><span>Topik / diagnosis</span><input id="acd-keyword" value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="mis. stroke, STEMI, sepsis" /></label>
        </div>
        <div className="acdField acdLocalSearch"><label htmlFor="acd-search">Cari pasien, No. RM, DPJP atau unit</label><input id="acd-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Kata kunci pencarian…" /></div>
      </section>

      {!dataFirst&&supportPanels}
      {message && !editorOpen && <div className="acdInfo" role="status">{message}</div>}

      <section className="acdPanel">
        <div className="acdListHead">
          <div><h3>Daftar kandidat audit</h3><p>{auditType === 'death' ? 'Episode dengan status akhir meninggal yang tercatat eksplisit.' : 'Episode pasien yang tersedia dan memenuhi filter.'}</p></div>
          <span className="acdCount">{loading || loadWarning ? '-' : filteredEpisodes.length.toLocaleString('id-ID')} kasus</span>
        </div>
        <WorkspaceTableViewport label="Daftar episode telaah klinis dan kematian" className="acdTableWrap" dataFirst={dataFirst}><table className="acdTable">
          <thead><tr><th>No.</th><th>Pasien / No. RM</th><th>Diagnosis / DPJP</th><th>Unit</th><th>Admisi – keluar</th><th>Hasil akhir</th><th>Status audit</th><th>Tindakan</th></tr></thead>
          <tbody>
            {(!loading && !loadWarning ? candidatePage.rows : []).map((episode, index) => {
              const previous = existingFor(episode)
              return <tr key={episode.sourceKey}>
                <td>{candidatePage.start + index}</td>
                <td><div className="acdName">{episode.name}</div><div className="acdSmall">{episode.rm ? 'No. RM ' + episode.rm : 'No. RM belum tersedia'}</div></td>
                <td>{episode.diagnosis || 'Diagnosis belum tersedia'}<div className="acdSmall">DPJP: {episode.dpjp || 'Belum dipetakan'}</div></td>
                <td>{episode.unit}</td>
                <td>{episode.admit ? episode.admit.slice(0, 10) : '-'}<div className="acdSmall">Keluar: {episode.discharge ? episode.discharge.slice(0, 10) : 'Belum tercatat'}</div></td>
                <td>{episode.outcome || 'Belum dinyatakan'}{episode.isDeath && <div className="acdSmall"><span className="acdPill red">Kematian tercatat</span></div>}</td>
                <td><span className={'acdPill ' + (previous?.status === 'submitted' || previous?.status === 'validated' ? 'green' : previous?.status === 'reopened' ? 'amber' : '')}>{phaseStatus(previous)}</span></td>
                <td><button type="button" className="acdBtn primary" disabled={episode.roomId == null || (isValidator && (!previous || previous.status !== 'submitted'))} onClick={() => openReview(episode, previous)}>{previous ? 'Buka telaah' : 'Mulai telaah'}</button><span className="acdSource">{episode.source === 'local' ? 'Data tersimpan di perangkat' : 'Database'}</span></td>
              </tr>
            })}
            {(loading || !!loadWarning || !filteredEpisodes.length) && <tr><td colSpan={8}><div className="acdEmpty acdEmptyRich">
              <span className="acdEmptyIco" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="5" y="4" width="14" height="17" rx="2.5"/><path d="M9 4.5h6v2.5H9zM9 12h6M9 16h4"/></svg></span>
              <b>{loading ? 'Memuat episode pasien…' : loadWarning ? 'Data kandidat belum dapat dipastikan' : auditType === 'death' ? 'Belum ada kasus kematian untuk ditelaah' : 'Belum ada kasus untuk ditelaah'}</b>
              {!loading && !loadWarning && <p>{auditType === 'death' ? 'Kasus muncul bila status akhir episode tercatat meninggal. Diagnosis atau status logbook tidak dipakai sebagai pengganti.' : 'Kasus muncul setelah logbook episode pasien diisi di Register Pasien, atau setelah SIMRS terhubung. Coba ganti unit, tahun, atau topik.'}</p>}
            </div></td></tr>}
          </tbody>
        </table></WorkspaceTableViewport>
        {!loading && !loadWarning && candidatePage.pages > 1 && <div className="acdActions" role="group" aria-label="Halaman daftar kandidat">
          <button type="button" className="acdBtn" disabled={candidatePage.current === 1} onClick={() => setPage(candidatePage.current - 1)}>Sebelumnya</button>
          <span role="status">{candidatePage.start}–{candidatePage.end} dari {filteredEpisodes.length.toLocaleString('id-ID')} kasus · Halaman {candidatePage.current}/{candidatePage.pages}</span>
          <button type="button" className="acdBtn" disabled={candidatePage.current === candidatePage.pages} onClick={() => setPage(candidatePage.current + 1)}>Berikutnya</button>
        </div>}
      </section>
      {dataFirst&&<details className="continuumOnDemandSummary"><summary>Ringkasan status telaah dan metodologi</summary><div>{supportPanels}</div></details>}
      </>}

      {editorOpen && activeEpisode && typeof document !== 'undefined' && createPortal(<div className="acd" style={{display:'contents'}}><div className="acdDrawerBack" onClick={(event) => { if (event.target === event.currentTarget && !saving) setEditorOpen(false) }}>
        <section ref={clinicalAuditDialogRef} tabIndex={-1} className="acdDrawer" role="dialog" aria-modal="true" aria-label={'Telaah kasus ' + activeEpisode.name}>
          <div className="acdDrawerHead"><div><div className="acdEyebrow">{auditType === 'death' ? 'STRUCTURED MORTALITY REVIEW' : 'STRUCTURED CLINICAL AUDIT'}</div><h4>{auditType === 'death' ? 'Telaah Kematian' : 'Telaah Klinis'}</h4><p>{activeEpisode.name} · {activeEpisode.rm ? 'No. RM ' + activeEpisode.rm + ' · ' : ''}{activeEpisode.unit} · Periode {reviewPeriod(activeEpisode)}</p></div><button type="button" className="acdClose" aria-label="Tutup telaah" disabled={saving} onClick={() => setEditorOpen(false)}>×</button></div>
          <div className="acdDrawerBody">
            <div className="acdEpisodeSummary">
              <div className="acdMetaBox"><span>Diagnosis</span><strong>{activeEpisode.diagnosis || 'Belum tersedia'}</strong></div>
              <div className="acdMetaBox"><span>DPJP</span><strong>{activeEpisode.dpjp || 'Belum dipetakan'}</strong></div>
              <div className="acdMetaBox"><span>Admisi</span><strong>{activeEpisode.admit || 'Belum tersedia'}</strong></div>
              <div className="acdMetaBox"><span>Keluar / hasil akhir</span><strong>{activeEpisode.discharge || activeEpisode.outcome || 'Belum tersedia'}</strong></div>
            </div>
            <div className="acdEditorField">
              <label htmlFor="acd-dpjp-staff">DPJP · Identitas direktori AUREKA</label>
              <select id="acd-dpjp-staff" value={dpjpStaffId} disabled={isValidator || saving} onChange={(event) => setDpjpStaffId(event.target.value)}>
                <option value="">Pilih DPJP dari daftar dokter unit…</option>
                {teamStaff.filter((staff) => Number(staff.room_id) === Number(activeEpisode.roomId) && (/dokter/i.test(staff.profession_group) || /dokter/i.test(staff.position_title))).map((staff) => <option key={staff.id} value={staff.id}>{staff.display_name}, {staff.employee_code}</option>)}
              </select>
              <div className="acdSmall">DPJP pada catatan asli: {activeEpisode.dpjp || 'Belum ditemukan'}. Pilih dokter yang sesuai; nama asli tetap tersimpan.</div>
              
            </div>
            {isAdmin&&activeAudit?.id&&<SourceLinkedActionsPanel key={activeAudit.id} sourceKind="clinical_audit" sourceId={activeAudit.id}/>}
            <div className="acdSectionTitle"><div><h5>Ringkasan klinis</h5><p>Tulis ringkasan faktual dan relevan dari rekam medis; jangan menyalin seluruh catatan.</p></div></div>
            <div className="acdEditorField"><label htmlFor="acd-background">Riwayat singkat, perjalanan klinis dan konteks kasus</label><textarea id="acd-background" disabled={isValidator} value={draft.background} onChange={(event) => setDraft((current) => ({...current, background: event.target.value}))} placeholder="Keluhan awal, komorbiditas relevan, perubahan kondisi, intervensi penting, dan hasil akhir…" /></div>

            <div className="acdSectionTitle"><div><h5>Penilaian mutu per fase perawatan</h5><p>Skala penilaian internal AUREKA (1–5), bukan skor SJR resmi: 1 sangat buruk, 2 buruk, 3 adekuat, 4 baik, 5 sangat baik. Setiap skor harus disertai alasan klinis.</p></div></div>
            {PHASES.map((phase) => {
              const entry = draft.phases[phase.id] ?? {score:null,comment:'',notApplicable:false}
              return <article className="acdPhase" key={phase.id}>
                <div className="acdPhaseHead"><div><strong>{phase.label}</strong><p>{phase.hint}</p></div><label className="acdCheck"><input type="checkbox" disabled={isValidator} checked={entry.notApplicable} onChange={(event) => updatePhase(phase.id, {notApplicable:event.target.checked,score:event.target.checked ? null : entry.score})} /> Tidak relevan</label></div>
                {!entry.notApplicable && <div className="acdPhaseFields">
                  <div><label htmlFor={'acd-score-' + phase.id}>Skor mutu pelayanan</label><select id={'acd-score-' + phase.id} disabled={isValidator} value={entry.score ?? ''} onChange={(event) => updatePhase(phase.id, {score:event.target.value ? Number(event.target.value) : null})}><option value="">Belum dinilai</option>{CARE_SCORES.map((score) => <option key={score.value} value={score.value}>{score.label}</option>)}</select></div>
                  <div className="acdComment"><label htmlFor={'acd-comment-' + phase.id}>Komentar penilaian / bukti dari rekam medis</label><textarea id={'acd-comment-' + phase.id} disabled={isValidator} value={entry.comment} onChange={(event) => updatePhase(phase.id, {comment:event.target.value})} placeholder="Jelaskan apa yang berjalan baik, kesenjangan yang ditemukan, dan dasar pertimbangannya…" /></div>
                </div>}
              </article>
            })}

            <div className="acdSectionTitle"><div><h5>Kesimpulan reviewer</h5><p>Skor keseluruhan adalah penilaian profesional yang harus konsisten dengan komentar pada fase perawatan.</p></div></div>
            <div className="acdEditorGrid">
              <div className="acdEditorField"><label htmlFor="acd-overall">Skor mutu pelayanan keseluruhan</label><select id="acd-overall" disabled={isValidator} value={draft.overallScore ?? ''} onChange={(event) => setDraft((current) => ({...current, overallScore:event.target.value ? Number(event.target.value) : null}))}><option value="">Belum dinilai</option>{CARE_SCORES.map((score) => <option key={score.value} value={score.value}>{score.label}</option>)}</select></div>
              <div className="acdEditorField"><label htmlFor="acd-issue">Ditemukan masalah mutu pelayanan?</label><select id="acd-issue" disabled={isValidator} value={draft.careIssue} onChange={(event) => setDraft((current) => ({...current,careIssue:event.target.value as ReviewDraft['careIssue']}))}><option value="">Pilih kesimpulan</option><option value="yes">Ya, perlu ditindaklanjuti</option><option value="no">Tidak ditemukan masalah</option><option value="uncertain">Belum dapat disimpulkan</option></select></div>
              {auditType === 'death' && <>
                <div className="acdEditorField"><label htmlFor="acd-contribution">Kemungkinan kontribusi masalah terhadap kematian</label><select id="acd-contribution" disabled={isValidator} value={draft.contribution} onChange={(event) => setDraft((current) => ({...current,contribution:event.target.value as ReviewDraft['contribution']}))}><option value="">Belum dinilai</option><option value="yes">Ada indikasi kontribusi</option><option value="no">Tidak teridentifikasi kontribusi</option><option value="uncertain">Belum dapat dipastikan</option><option value="not_applicable">Tidak dapat dinilai / tidak relevan</option></select></div>
                <div className="acdEditorField"><label htmlFor="acd-avoidability">Penilaian keterhindaran kematian (opsional)</label><select id="acd-avoidability" disabled={isValidator} value={draft.avoidabilityScore ?? ''} onChange={(event) => setDraft((current) => ({...current,avoidabilityScore:event.target.value ? Number(event.target.value) : null}))}><option value="">Belum dinilai</option>{AVOIDABILITY.map((score) => <option key={score.value} value={score.value}>{score.label}</option>)}</select></div>
              </>}
              <div className="acdEditorField"><label htmlFor="acd-learning">Pelajaran / peluang perbaikan</label><textarea id="acd-learning" disabled={isValidator} value={draft.learningPoints} onChange={(event) => setDraft((current) => ({...current,learningPoints:event.target.value}))} placeholder="Apa yang perlu dipertahankan atau diperbaiki oleh tim / sistem?" /></div>
              <div className="acdEditorField"><label htmlFor="acd-actions">Rekomendasi atau rencana tindak lanjut</label><textarea id="acd-actions" disabled={isValidator} value={draft.actions} onChange={(event) => setDraft((current) => ({...current,actions:event.target.value}))} placeholder="Tindakan konkret, penanggung jawab, tenggat, serta ukuran keberhasilan bila tersedia." /></div>
            </div>
            {message && <div className="acdInfo error" role="alert" style={{marginTop:12}}>{message}</div>}
            <div className="acdInfo" style={{marginTop:12}}>Jika ditemukan masalah kompleks atau serius, telaah ini dapat diteruskan ke analisis sistem / RCA sesuai kriteria eskalasi rumah sakit. Formulir ini tidak otomatis menjalankan RCA dan tidak menyimpulkan keterhindaran kematian.</div>
          </div>
          <div className="acdDrawerFoot"><span className="acdFootNote">{isValidator ? 'Mode baca saja, periksa telaah yang diajukan sebelum memvalidasi atau mengembalikannya.' : 'Simpan sebagai draf untuk dilanjutkan, atau ajukan setelah penilaian dan bukti memadai.'}</span><div className="acdActions"><button type="button" className="acdBtn" disabled={saving} onClick={() => setEditorOpen(false)}>Tutup</button>{(isValidator || isAdmin) && activeAudit?.status === 'submitted' && <><button type="button" className="acdBtn" disabled={saving} onClick={() => void reviewAudit(activeAudit, 'reopened')}>Kembalikan</button><button type="button" className="acdBtn primary" disabled={saving} onClick={() => void reviewAudit(activeAudit, 'validated')}>Validasi telaah</button></>}{!isValidator && <><button type="button" className="acdBtn" disabled={saving} onClick={() => void saveReview('draft')}>{saving ? 'Menyimpan…' : 'Simpan draf'}</button><button type="button" className="acdBtn primary" disabled={saving} onClick={() => void saveReview('submitted')}>{saving ? 'Menyimpan…' : 'Ajukan telaah'}</button></>}</div></div>
        </section>
      </div></div>,document.body)}
    </div>
  )
}
