'use client'
import RiskControlEffectivenessPanel from '@/components/governance/RiskControlEffectivenessPanel'
import SourceLinkedActionsPanel from '@/components/governance/SourceLinkedActionsPanel'

import { GRID_PAGE_SIZES, normalizeGridPageSize, paginateGrid } from '@/lib/aureka/grid-pagination'
import AurekaModal from '@/components/ui/AurekaModal'
import RiskReviewSkill from '@/components/workspace/RiskReviewSkill'
import ContinuumInspector from '@/components/workspace/ContinuumInspector'
import { resolveVisibleRiskRelations } from '@/lib/aureka/visible-risk-relations'
import {resolveRiskStatusHistory} from '@/lib/aureka/risk-status-history'
import WorkspaceTableViewport from '@/components/workspace/WorkspaceTableViewport'

import WorkspaceModuleHeader from '@/components/workspace/WorkspaceModuleHeader'

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { RiskFocus } from '@/lib/aureka/focus'
import type { SupabaseClient } from '@supabase/supabase-js'
import { LiquidGlass, LiquidGlassButton } from '@/components/LiquidGlass'
import { useAccessibleDialog } from '@/components/layout/useAccessibleDialog'
import { toUserFacingError } from '@/lib/ui/error-feedback'
import { buildCsvTable, downloadCsv } from '@/lib/aureka/csv-export'

type Room = { id: number; name: string }
type RiskLevel = 'Sangat Rendah' | 'Rendah' | 'Sedang' | 'Tinggi' | 'Sangat Tinggi'
type RiskStatus = 'Open' | 'In Progress' | 'Controlled' | 'Accepted'
type RiskRow = {
  id: string; risk_code: string; unit_id: number | null; unit_name: string; category: string
  objective: string; risk_event: string; causes: string; impacts: string; existing_controls: string
  likelihood: number; impact: number; risk_score: number; risk_level: RiskLevel
  residual_likelihood: number | null; residual_impact: number | null; residual_score: number | null
  residual_level: RiskLevel | null; owner_name: string; due_date: string | null; status: RiskStatus
  created_by: string; created_at: string; updated_at: string
  source_sheet?: string | null; source_row_number?: number | null; source_record_no?: string | null
  source_risk_code?: string | null; source_risk_score?: number | null; source_risk_level?: string | null
  source_category_missing?: boolean; is_priority?: boolean; priority_rank?: number | null
}
type RiskForm = {
  risk_code: string; unit_id: string; category: string; objective: string; risk_event: string
  causes: string; impacts: string; existing_controls: string; likelihood: string; impact: string
  residual_likelihood: string; residual_impact: string; owner_name: string; due_date: string; status: RiskStatus
}
type FmeaRow = {
  id: string; risk_register_id: string | null; fmea_code: string; unit_name: string; process_name: string
  failure_mode: string; failure_effect: string; causes: string; existing_controls: string
  severity: number; occurrence: number; detection: number; rpn: number
  priority: 'Rendah' | 'Sedang' | 'Tinggi'; action_plan: string; owner_name: string
  target_date: string | null; status: string; created_by: string
}
type PlanRow = {
  id: string; plan_code: string; title: string; objective: string; action_plan: string
  expected_output: string; owner_name: string; owner_room_id: number | null; target_date: string | null
  target_likelihood: number | null; target_impact: number | null; status: string
  created_by: string; created_at: string; updated_at: string
}
type PlanRiskRow = { id: string; plan_id: string; risk_id: string; target_likelihood: number | null; target_impact: number | null }
type LinkRow = {
  id: string; source_risk_id: string; target_risk_id: string; relationship_type: string
  description: string; created_by: string; created_at: string
}
type WorkflowEvent = { id: string; plan_id: string; from_status: string; to_status: string; action: string; note: string; actor_name: string; created_at: string }

const MATRIX: Record<number, Record<number, number>> = {
  5: { 1: 8, 2: 14, 3: 17, 4: 23, 5: 25 },
  4: { 1: 5, 2: 10, 3: 16, 4: 19, 5: 24 },
  3: { 1: 4, 2: 9, 3: 13, 4: 18, 5: 22 },
  2: { 1: 2, 2: 7, 3: 11, 4: 15, 5: 21 },
  1: { 1: 1, 2: 3, 3: 6, 4: 12, 5: 20 },
}
const IMPACT_LABELS = ['Tidak signifikan', 'Kecil', 'Sedang', 'Besar', 'Katastropik']
const LIKELIHOOD_LABELS = ['Jarang', 'Kemungkinan kecil', 'Kemungkinan sedang', 'Kemungkinan besar', 'Hampir pasti terjadi']
const CATEGORIES = ['Klinis', 'Non-Klinis', 'Operasional', 'Finansial', 'K3RS', 'Keselamatan Pasien', 'Kepatuhan Regulasi', 'Fasilitas Rumah Sakit', 'Infeksius', 'Legalitas Hukum', 'Kerugian Keuangan', 'Reputasi', 'Fraud/Kecurangan', 'Lainnya']
const LEVELS: RiskLevel[] = ['Sangat Rendah', 'Rendah', 'Sedang', 'Tinggi', 'Sangat Tinggi']
const RELATION_TYPES = [
  { value: 'shared_cause', label: 'Penyebab bersama' },
  { value: 'shared_control', label: 'Pengendalian bersama' },
  { value: 'upstream_dependency', label: 'Risiko hulu / prasyarat' },
  { value: 'downstream_effect', label: 'Risiko hilir / dampak lanjutan' },
  { value: 'reinforcing', label: 'Saling memperkuat' },
  { value: 'duplicate', label: 'Potensi duplikasi' },
]
const PLAN_STATUS: Record<string, string> = {
  draft: 'Draft unit', pending_kabid: 'Menunggu Kabid', pending_director: 'Menunggu Direktur',
  pending_board: 'Menunggu Dewan Pengawas', approved: 'Disetujui', in_progress: 'Dalam pelaksanaan',
  evaluated: 'Menunggu penutupan', closed: 'Selesai', returned_unit: 'Revisi unit',
  returned_kabid: 'Revisi setelah Kabid', returned_director: 'Revisi setelah Direktur',
}
const emptyRiskForm = (roomId: number | null): RiskForm => ({
  risk_code: '', unit_id: roomId == null ? '' : String(roomId), category: 'Operasional',
  objective: '', risk_event: '', causes: '', impacts: '', existing_controls: '',
  likelihood: '3', impact: '3', residual_likelihood: '', residual_impact: '',
  owner_name: '', due_date: '', status: 'Open',
})
const emptyFmea = (roomName: string): Partial<FmeaRow> => ({
  risk_register_id: null, unit_name: roomName, process_name: '', failure_mode: '',
  failure_effect: '', causes: '', existing_controls: '', severity: 3, occurrence: 3,
  detection: 3, action_plan: '', owner_name: '', target_date: '', status: 'Open',
})
const levelFor = (score: number): RiskLevel => score >= 20 ? 'Sangat Tinggi' : score >= 15 ? 'Tinggi' : score >= 10 ? 'Sedang' : score >= 5 ? 'Rendah' : 'Sangat Rendah'
const riskScore = (likelihood: number, impact: number) => MATRIX[likelihood]?.[impact] ?? 1
const scoreBand = (level: string) => level === 'Sangat Tinggi' ? 'very-high' : level === 'Tinggi' ? 'high' : level === 'Sedang' ? 'moderate' : level === 'Rendah' ? 'low' : 'very-low'
const fmeaPriority = (severity: number, rpn: number) => severity >= 4 || rpn >= 30 ? 'Tinggi' : rpn >= 15 ? 'Sedang' : 'Rendah'
const fmtDate = (value?: string | null) => value ? new Date(value + (value.length === 10 ? 'T12:00:00' : '')).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '-'
const sourceUnitLabel = (risk: Pick<RiskRow, 'unit_name'>) => risk.unit_name?.trim() || '[Tanpa nama unit]'
const CONNECTOR_STOP_WORDS = new Set(['adalah', 'agar', 'akan', 'atau', 'bahwa', 'belum', 'bisa', 'dalam', 'dan', 'dapat', 'dari', 'dengan', 'dilakukan', 'diperlukan', 'guna', 'hingga', 'hanya', 'harus', 'jika', 'juga', 'karena', 'kedua', 'ketika', 'kondisi', 'kurang', 'lebih', 'melalui', 'menjadi', 'menyebabkan', 'meningkat', 'mungkin', 'pada', 'paling', 'para', 'perlu', 'saat', 'salah', 'sama', 'sebagai', 'sehingga', 'selama', 'sering', 'setiap', 'sudah', 'tanpa', 'terhadap', 'terjadi', 'terkait', 'terlalu', 'tidak', 'untuk', 'yang', 'unit', 'rumah', 'sakit', 'pelayanan', 'risiko', 'resiko', 'pasien', 'petugas', 'pegawai', 'tenaga'])
const riskTokens = (value: unknown) => new Set(String(value ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(token => token.length >= 4 && !CONNECTOR_STOP_WORDS.has(token)))
const fetchAllPages = async (buildQuery: (from: number, to: number) => any) => {
  // Halaman pertama dulu; bila penuh, halaman berikutnya diambil paralel (4 sekaligus)
  // supaya register besar tidak menunggu satu per satu.
  const batchSize = 1000
  const first = await buildQuery(0, batchSize - 1)
  if (first.error) return { data: null, error: first.error }
  const allRows: any[] = [...((first.data || []) as any[])]
  if (allRows.length < batchSize) return { data: allRows, error: null }
  let page = 1
  while (true) {
    const wave = await Promise.all([0, 1, 2, 3].map(i => buildQuery((page + i) * batchSize, (page + i + 1) * batchSize - 1)))
    for (const result of wave) if (result.error) return { data: null, error: result.error }
    let done = false
    for (const result of wave) {
      const batch = (result.data || []) as any[]
      allRows.push(...batch)
      if (batch.length < batchSize) { done = true; break }
    }
    if (done) break
    page += 4
  }
  return { data: allRows, error: null }
}
// Cache di memori: saat modul dibuka lagi, data terakhir langsung tampil sambil diperbarui di latar.
const rmQueryCache = new Map<string, { data: any[] | null; error: any }[]>()
// Form ditampilkan sebagai jendela di atas halaman agar tidak perlu scroll ke bawah tabel.
// Sengaja tidak menutup saat klik di luar / tombol Esc supaya isian tidak hilang tanpa sengaja.
function RmModal({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  const modalRef = useAccessibleDialog<HTMLElement>({ open: true, closeOnEscape: false })
  const content = (
    <div className="rmModalBackdrop" role="presentation">
      <section ref={modalRef} className="rmModalSheet" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
        {error && <div className="rmNotice error" role="alert"><span>Perlu perhatian</span><p>{error}</p></div>}
        {children}
      </section>
    </div>
  )
  // Dirender di lapisan teratas (di atas sidebar & bar atas) agar jendela tampil utuh di tengah layar.
  // Wrapper memakai kelas moduleEnter + rmWorkspace supaya gaya formulir modul tetap berlaku.
  if (typeof document === 'undefined') return content
  const host = document.querySelector('.workspaceRoot') || document.body
  return createPortal(<div className="moduleEnter rmWorkspace aurModalLayer">{content}</div>, host)
}

function RiskNetworkGraph({ links, risks }: { links: LinkRow[]; risks: RiskRow[] }) {
  const nodes = Array.from(new Set(links.flatMap(link => [link.source_risk_id, link.target_risk_id])))
    .map(id => risks.find(risk => risk.id === id))
    .filter((risk): risk is RiskRow => Boolean(risk))
  if (!links.length || nodes.length < 2) return null
  const width = 760
  const height = Math.max(220, Math.ceil(nodes.length / 3) * 132 + 44)
  const positions = new Map(nodes.map((node, index) => [node.id, {
    x: 126 + (index % 3) * 254,
    y: 64 + Math.floor(index / 3) * 132,
  }]))
  const colors: Record<RiskLevel, string> = {
    'Sangat Rendah': '#4b9b78', Rendah: '#78a96c', Sedang: '#d1a33b',
    Tinggi: '#d47a37', 'Sangat Tinggi': '#c94b4b',
  }
  return <section className="rmNetworkPanel" aria-label="Grafik jaringan konektor risiko">
    <div className="rmSectionHead compactHead">
      <div><span className="rmEyebrow">Peta relasi tervalidasi</span><h4>Jaringan keterkaitan risiko</h4>
        <p>Garis menunjukkan relasi yang telah dicatat dan diaktifkan; kandidat otomatis tidak ditampilkan sebagai hubungan faktual.</p></div>
      <span className="rmNetworkCount">{nodes.length} risiko · {links.length} relasi</span>
    </div>
    <div className="rmNetworkViewport">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Jaringan ${nodes.length} risiko dan ${links.length} relasi tervalidasi`}>
        <defs><marker id="rm-network-arrow" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6" fill="none" stroke="#7790a8" strokeWidth="1.2"/></marker></defs>
        {links.map(link => {
          const a = positions.get(link.source_risk_id), b = positions.get(link.target_risk_id)
          if (!a || !b) return null
          return <g key={link.id}>
            <path d={`M ${a.x} ${a.y} L ${b.x} ${b.y}`} fill="none" stroke="#7790a8" strokeWidth="2" strokeOpacity=".8" markerEnd="url(#rm-network-arrow)"/>
            <text x={(a.x+b.x)/2} y={(a.y+b.y)/2-7} textAnchor="middle" className="rmNetworkEdgeLabel">{RELATION_TYPES.find(type => type.value === link.relationship_type)?.label || link.relationship_type}</text>
          </g>
        })}
        {nodes.map(node => {
          const p = positions.get(node.id)!
          const label = node.risk_event.length > 34 ? node.risk_event.slice(0, 31) + '…' : node.risk_event
          return <g key={node.id}>
            <rect x={p.x-108} y={p.y-29} width="216" height="58" rx="11" fill="var(--surface,#fff)" stroke={colors[node.risk_level]} strokeWidth="2"/>
            <circle cx={p.x-94} cy={p.y-14} r="5" fill={colors[node.risk_level]}/>
            <text x={p.x-82} y={p.y-10} className="rmNetworkLevel">{node.risk_level}</text>
            <text x={p.x-94} y={p.y+10} className="rmNetworkLabel">{label}</text>
            <text x={p.x-94} y={p.y+22} className="rmNetworkUnit">{node.unit_name || 'Unit tidak tercatat'}</text>
          </g>
        })}
      </svg>
    </div>
    <p className="rmTiny">Interpretasi: relasi adalah hubungan yang dicatat pengguna, bukan bukti kausalitas. Verifikasi dasar dan arah relasi tetap diperlukan.</p>
  </section>
}

const roleLabel = (role: string | null) => ({
  ADMIN: 'Super Admin', PIC: 'PIC Unit', PMKP: 'Komite PMKP', MANAGEMENT: 'Manajemen',
  KABID: 'Kepala Bidang', DIREKTUR: 'Direktur', DEWAN_PENGAWAS: 'Dewan Pengawas',
}[role || ''] || role || 'Pengguna')

type RiskTab = 'overview' | 'register' | 'mitigation' | 'connections' | 'fmea' | 'profile' | 'evaluation' | 'fmea-overview'

export default function RiskManagementWorkspace({
  supabase, rooms, initialRoomId, role, userId, userName, focus, initialTab = 'overview', activeTab, showTabs = true, onTabChange, lockRoomScope = false, onAskNara, dataFirst = false,
}: {
  supabase: SupabaseClient
  rooms: Room[]
  initialRoomId: number | null
  lockRoomScope?: boolean
  role: string | null
  userId: string
  userName: string
  focus?: RiskFocus | null
  initialTab?: RiskTab
  activeTab?: RiskTab
  showTabs?: boolean
  dataFirst?: boolean
  onTabChange?: (tab: RiskTab) => void
  onAskNara?: (prompt: string, pageContext: string) => void
}) {
  const db = useMemo(() => (supabase as any).schema('aureka_risk'), [supabase])
  const [localTab, setLocalTab] = useState<RiskTab>(initialTab)
  const tab = activeTab ?? localTab
  const setTab = (next: RiskTab) => {
    if (activeTab === undefined) setLocalTab(next)
    onTabChange?.(next)
  }
  useEffect(() => { setLocalTab(initialTab) }, [initialTab])
  const [risks, setRisks] = useState<RiskRow[]>([])
  const [plans, setPlans] = useState<PlanRow[]>([])
  const [planRisks, setPlanRisks] = useState<PlanRiskRow[]>([])
  const [links, setLinks] = useState<LinkRow[]>([])
  const [fmeas, setFmeas] = useState<FmeaRow[]>([])
  const [events, setEvents] = useState<WorkflowEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [reviewSnapshot,setReviewSnapshot]=useState<{scope:string;at:string}|null>(null)
  const loadSequence=useRef(0)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    const text = error || message
    if (!text || typeof window === 'undefined') return
    const type = error || /gagal|belum|tidak dapat|periksa|wajib|kesalahan/i.test(text) ? 'error' : /berhasil|tersimpan|dikirim|dihapus|diperbarui/i.test(text) ? 'success' : 'info'
    window.dispatchEvent(new CustomEvent('aureka:notification', { detail: { message: text, type, module: 'Manajemen Risiko' } }))
  }, [message, error])
  const [search, setSearch] = useState('')
  useEffect(() => { const receive = (event: Event) => { const detail = (event as CustomEvent<{ query?: string }>).detail; setSearch(String(detail?.query ?? '')); setPage(0) }; window.addEventListener('aureka:workspace-search', receive); return () => window.removeEventListener('aureka:workspace-search', receive) }, [])
  const [unitFilter, setUnitFilter] = useState('all')
  const [registerListOpen, setRegisterListOpen] = useState(tab === 'register')
  const [registerMapOpen, setRegisterMapOpen] = useState(false)
  useEffect(() => { setRegisterMapOpen(false) }, [tab, dataFirst])
  useEffect(() => { if (tab === 'register') setRegisterListOpen(true) }, [tab])
  useEffect(() => { if (tab !== 'register') setRegisterListOpen(false) }, [tab])
  const [levelFilter, setLevelFilter] = useState('all')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [matrixFilter, setMatrixFilter] = useState<{ likelihood: number; impact: number } | null>(null)
  const [page, setPage] = useState(0)
  const [selectedRiskId, setSelectedRiskId] = useState('')
  const [selectedRiskIds, setSelectedRiskIds] = useState<string[]>([])
  const [riskEditorOpen, setRiskEditorOpen] = useState(false)
  const [editingRiskId, setEditingRiskId] = useState('')
  const [riskForm, setRiskForm] = useState<RiskForm>(() => emptyRiskForm(initialRoomId))
  const [selectedPlanId, setSelectedPlanId] = useState('')
  const [planFormOpen, setPlanFormOpen] = useState(false)
  const [showAllSelected, setShowAllSelected] = useState(false)
  const [planForm, setPlanForm] = useState({
    title: '', objective: '', action_plan: '', expected_output: '', owner_name: userName,
    target_date: '', target_likelihood: '2', target_impact: '2',
  })
  const [decisionNote, setDecisionNote] = useState('')
  const [linkForm, setLinkForm] = useState({ source: '', target: '', type: 'shared_cause', description: '' })
  const [showAllSuggestions, setShowAllSuggestions] = useState(false)
  const [fmeaEditorOpen, setFmeaEditorOpen] = useState(false)
  const [editingFmeaId, setEditingFmeaId] = useState('')
  const [fmeaForm, setFmeaForm] = useState<Partial<FmeaRow>>(() => emptyFmea(rooms.find(r => r.id === initialRoomId)?.name || ''))
  const [registerDetailExpanded, setRegisterDetailExpanded] = useState(false)
  const [previewRisk,setPreviewRisk]=useState<{id:string;scope:string;at:string}|null>(null)
  const [previewSplit,setPreviewSplit]=useState(false)
  const [widePreview,setWidePreview]=useState(false)
  const previewTrigger=useRef<HTMLButtonElement|null>(null)
  useEffect(()=>{const mq=window.matchMedia('(min-width: 1200px)');const update=()=>setWidePreview(mq.matches);update();mq.addEventListener('change',update);return()=>mq.removeEventListener('change',update)},[])
  const [planDetailOpen, setPlanDetailOpen] = useState(false)
  const [pendingAction, setPendingAction] = useState<{ kind: 'delete-risk' | 'delete-link' | 'delete-fmea'; id: string } | null>(null)

  const roleCode = role || ''
  const privilegedRoles = ['ADMIN', 'PMKP', 'MANAGEMENT', 'KABID', 'DIREKTUR', 'DEWAN_PENGAWAS']
  const canManageAll = privilegedRoles.includes(roleCode)
  const currentRoom = rooms.find(r => r.id === initialRoomId)
  // PIC/unit users only see their own unit's register; managers see the whole hospital.
  const scopedToUnit = !canManageAll || lockRoomScope
  const unitMissing = scopedToUnit && initialRoomId == null
  const belongsToMyUnit = useCallback((risk: Pick<RiskRow, 'unit_id' | 'unit_name'>) =>
    initialRoomId != null && (risk.unit_id === initialRoomId ||
      (risk.unit_id == null && !!currentRoom?.name && risk.unit_name?.trim().toLowerCase() === currentRoom.name.trim().toLowerCase())),
  [initialRoomId, currentRoom?.name])
  const activeRisk = risks.find(r => r.id === selectedRiskId) || null
  const activePlan = plans.find(p => p.id === selectedPlanId) || null
  const activeFmea = fmeas.find(f => f.id === editingFmeaId) || null
  const canEditRisk = (risk: RiskRow) => canManageAll || risk.unit_id === initialRoomId
  const hasRiskReferences = (riskId: string) =>
    fmeas.some(fmea => fmea.risk_register_id === riskId) || planRisks.some(item => item.risk_id === riskId)
  const canDeleteRisk = (risk: RiskRow) => canEditRisk(risk) && !hasRiskReferences(risk.id)
  const canEditPlan = (plan: PlanRow) => plan.created_by === undefined ? false : plan.created_by.length > 0 && (plan.owner_room_id === initialRoomId || canManageAll)
  const isWorkflowOwner = (plan: PlanRow) => plan.created_by !== '' && (plan.created_by === undefined ? false : plan.owner_room_id === initialRoomId || canManageAll)
  const unitOptions = useMemo(() => rooms.length ? rooms : [], [rooms])
  const sourceUnitOptions = useMemo(() => Array.from(new Set(risks.map(sourceUnitLabel))).sort((a, b) => a.localeCompare(b, 'id')), [risks])

  const applyQueries = useCallback((queries: { data: any[] | null; error: any }[]) => {
    setError('')
    const firstError = queries.find(q => q.error)
    if (firstError?.error) {
      setError('Data Manajemen Risiko belum dapat dimuat. ' + toUserFacingError(firstError.error, { fallback: 'Periksa koneksi dan hak akses, lalu muat ulang.' }))
    } else {
      let incomingRisks = (queries[0].data || []) as RiskRow[]
      let incomingPlans = (queries[1].data || []) as PlanRow[]
      let incomingPlanRisks = (queries[2].data || []) as PlanRiskRow[]
      let incomingLinks = (queries[3].data || []) as LinkRow[]
      let incomingFmeas = (queries[4].data || []) as FmeaRow[]
      let incomingEvents = (queries[5].data || []) as WorkflowEvent[]
      if (scopedToUnit) {
        incomingRisks = incomingRisks.filter(belongsToMyUnit)
        const myRiskIds = new Set(incomingRisks.map(r => r.id))
        const linkedPlanIds = new Set(incomingPlanRisks.filter(pr => myRiskIds.has(pr.risk_id)).map(pr => pr.plan_id))
        incomingPlans = incomingPlans.filter(p => (initialRoomId != null && p.owner_room_id === initialRoomId) || linkedPlanIds.has(p.id))
        const myPlanIds = new Set(incomingPlans.map(p => p.id))
        incomingPlanRisks = incomingPlanRisks.filter(pr => myPlanIds.has(pr.plan_id))
        incomingLinks = incomingLinks.filter(l => myRiskIds.has(l.source_risk_id) || myRiskIds.has(l.target_risk_id))
        incomingFmeas = incomingFmeas.filter(f => (f.risk_register_id && myRiskIds.has(f.risk_register_id)) ||
          (!!currentRoom?.name && f.unit_name?.trim().toLowerCase() === currentRoom.name.trim().toLowerCase()))
        incomingEvents = incomingEvents.filter(e => myPlanIds.has(e.plan_id))
      }
      setRisks(incomingRisks)
      setUnitFilter(current => {
        if (scopedToUnit) return currentRoom?.name || (incomingRisks.length ? sourceUnitLabel(incomingRisks[0]) : '')
        if (current && current !== 'all' && incomingRisks.some(risk => sourceUnitLabel(risk) === current)) return current
        // Peran yang boleh melihat semua unit: tetap "Semua unit" agar peta risiko tidak diam-diam hanya satu unit.
        if (!scopedToUnit && (current === 'all' || !current)) return 'all'
        if (currentRoom?.name && incomingRisks.some(risk => sourceUnitLabel(risk) === currentRoom.name)) return currentRoom.name
        return incomingRisks.length ? sourceUnitLabel(incomingRisks[0]) : ''
      })
      setPlans(incomingPlans)
      setPlanRisks(incomingPlanRisks)
      setLinks(incomingLinks)
      setFmeas(incomingFmeas)
      setEvents(incomingEvents)
      setSelectedRiskId(current => incomingRisks.some(r => r.id === current) ? current : (incomingRisks[0]?.id || ''))
      setSelectedPlanId(current => incomingPlans.some(p => p.id === current) ? current : (incomingPlans[0]?.id || ''))
    }
  }, [currentRoom?.name, scopedToUnit, belongsToMyUnit, initialRoomId])
  const riskScopeKey=JSON.stringify([userId,role,scopedToUnit,initialRoomId,currentRoom?.name])
  const loadData = useCallback(async () => {
    const sequence=++loadSequence.current
    setReviewSnapshot(null)
    const cacheKey = riskScopeKey
    const cached = rmQueryCache.get(cacheKey)
    if (cached) { applyQueries(cached); setLoading(false) }
    else setLoading(true)
    const queries = await Promise.all([
      fetchAllPages((from, to) => db.from('risk_register').select('*').order('risk_score', { ascending: false }).order('id', { ascending: true }).range(from, to)),
      fetchAllPages((from, to) => db.from('mitigation_plans').select('*').order('updated_at', { ascending: false }).order('id', { ascending: true }).range(from, to)),
      fetchAllPages((from, to) => db.from('mitigation_plan_risks').select('*').order('id', { ascending: true }).range(from, to)),
      fetchAllPages((from, to) => db.from('risk_relationships').select('*').order('created_at', { ascending: false }).order('id', { ascending: true }).range(from, to)),
      fetchAllPages((from, to) => db.from('fmea_analyses').select('*').order('rpn', { ascending: false }).order('id', { ascending: true }).range(from, to)),
      fetchAllPages((from, to) => db.from('risk_workflow_events').select('*').order('created_at', { ascending: false }).order('id', { ascending: true }).range(from, to)),
    ])
    if(sequence!==loadSequence.current)return
    if (!queries.some(q => q.error)) {rmQueryCache.set(cacheKey, queries);setReviewSnapshot({scope:riskScopeKey,at:new Date().toISOString()})}
    applyQueries(queries)
    setLoading(false)
  }, [db, riskScopeKey, applyQueries])


  useEffect(() => { void loadData();return()=>{loadSequence.current++} }, [loadData])
  useEffect(() => {
    setRiskForm(current => current.unit_id ? current : { ...current, unit_id: initialRoomId == null ? '' : String(initialRoomId) })
    setFmeaForm(current => ({ ...current, unit_name: current.unit_name || currentRoom?.name || '' }))
    setPlanForm(current => ({ ...current, owner_name: current.owner_name || userName }))
  }, [initialRoomId, currentRoom?.name, userName])

  const filteredRisks = useMemo(() => risks.filter(risk => {
    const q = search.trim().toLowerCase()
    const matchesText = !q || [risk.risk_code, risk.risk_event, risk.unit_name, risk.causes, risk.category].join(' ').toLowerCase().includes(q)
    return matchesText && (unitFilter === 'all' || sourceUnitLabel(risk) === unitFilter) &&
      (levelFilter === 'all' || risk.risk_level === levelFilter) &&
      (categoryFilter === 'all' || risk.category === categoryFilter) &&
      (statusFilter === 'all' || risk.status === statusFilter) &&
      (!matrixFilter || (risk.likelihood === matrixFilter.likelihood && risk.impact === matrixFilter.impact))
  }), [risks, search, unitFilter, levelFilter, categoryFilter, statusFilter, matrixFilter])
  // No preview data or record identifiers are persisted.
  const previewScope=JSON.stringify([riskScopeKey,unitFilter,levelFilter,categoryFilter,statusFilter,search,matrixFilter])
  const previewReady=Boolean(dataFirst&&tab==='register'&&!loading&&!saving&&!unitMissing&&reviewSnapshot?.scope===riskScopeKey)
  const previewRow=previewReady&&reviewSnapshot&&previewRisk&&previewRisk.scope===previewScope&&previewRisk.at===reviewSnapshot.at?filteredRisks.find(r=>r.id===previewRisk.id)??null:null
  const splitPreview=Boolean(previewRow&&previewSplit&&widePreview)
  const closePreview=(restore=true)=>{setPreviewRisk(null);setPreviewSplit(false);if(restore)requestAnimationFrame(()=>{if(previewTrigger.current?.isConnected)previewTrigger.current.focus()})}
  useEffect(()=>{if(!previewRow&&previewRisk){setPreviewRisk(null);setPreviewSplit(false)}},[previewRow,previewRisk])
  const showPreview=(risk:RiskRow,trigger:HTMLButtonElement)=>{
    if(!previewReady||!reviewSnapshot||!filteredRisks.some(r=>r.id===risk.id))return
    previewTrigger.current=trigger
    setPreviewRisk({id:risk.id,scope:previewScope,at:reviewSnapshot.at})
  }
  const [arcticPageSize, setArcticPageSize] = useState(25)
  const pageSize = dataFirst ? arcticPageSize : 15
  useEffect(() => { setPage(0) }, [dataFirst])
  // Basis hitungan chip level: semua filter kecuali level.
  const levelBaseRisks = useMemo(() => risks.filter(risk => {
    const q = search.trim().toLowerCase()
    const matchesText = !q || [risk.risk_code, risk.risk_event, risk.unit_name, risk.causes, risk.category].join(' ').toLowerCase().includes(q)
    return matchesText && (unitFilter === 'all' || sourceUnitLabel(risk) === unitFilter) &&
      (categoryFilter === 'all' || risk.category === categoryFilter) &&
      (statusFilter === 'all' || risk.status === statusFilter) &&
      (!matrixFilter || (risk.likelihood === matrixFilter.likelihood && risk.impact === matrixFilter.impact))
  }), [risks, search, unitFilter, categoryFilter, statusFilter, matrixFilter])
  const scopeRisks = useMemo(() => risks.filter(r => unitFilter === 'all' || sourceUnitLabel(r) === unitFilter), [risks, unitFilter])
  const topRisks = useMemo(() => [...scopeRisks].sort((a, b) => (Number(b.risk_score) || 0) - (Number(a.risk_score) || 0) || (a.priority_rank ?? 999) - (b.priority_rank ?? 999)).slice(0, 6), [scopeRisks])
  const openRegisterList = (opts: { level?: string; status?: string } = {}) => { setRegisterListOpen(true); setPage(0); setMatrixFilter(null); setSearch(''); setCategoryFilter('all'); setLevelFilter(opts.level || 'all'); setStatusFilter(opts.status || 'all'); setSelectedRiskIds([]) }
  // Terapkan perintah dari Overview (risiko tertentu / level / sel matriks / unit) setelah data termuat.
  const appliedFocus = useRef(0)
  const pendingFocusRisk = useRef('')
  useEffect(() => {
    if (!focus || loading || appliedFocus.current === focus.nonce) return
    appliedFocus.current = focus.nonce
    setTab('register'); setSearch(''); setCategoryFilter('all'); setStatusFilter('all'); setSelectedRiskIds([])
    setLevelFilter(focus.level || 'all')
    setMatrixFilter(focus.likelihood && focus.impact ? { likelihood: focus.likelihood, impact: focus.impact } : null)
    setPage(0)
    const target = focus.riskId ? risks.find(r => r.id === focus.riskId) : undefined
    if (target) {
      if (!scopedToUnit) setUnitFilter(sourceUnitLabel(target))
      setSelectedRiskId(target.id)
      setRegisterDetailExpanded(true)
      pendingFocusRisk.current = target.id
    } else if (!scopedToUnit) {
      setUnitFilter(focus.unitName || 'all')
    }
  }, [focus, loading, risks, scopedToUnit])
  // Urutan kolom berlaku untuk SELURUH risiko hasil filter (bukan hanya 15 baris di halaman ini).
  const [sortBy, setSortBy] = useState<{ key: 'risk' | 'unit' | 'score' | 'level' | 'status'; dir: 1 | -1 } | null>(null)
  const LEVEL_RANK: Record<string, number> = { 'Sangat Rendah': 0, 'Rendah': 1, 'Sedang': 2, 'Tinggi': 3, 'Sangat Tinggi': 4 }
  const sortedRisks = useMemo(() => {
    if (!sortBy) return filteredRisks
    const val = (r: RiskRow): string | number => sortBy.key === 'risk' ? r.risk_event || '' : sortBy.key === 'unit' ? r.unit_name || '' : sortBy.key === 'score' ? Number(r.risk_score) || 0 : sortBy.key === 'level' ? LEVEL_RANK[String(r.risk_level)] ?? 0 : String(r.status || '')
    return [...filteredRisks].sort((a, b) => { const x = val(a), y = val(b); const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'id'); return c * sortBy.dir })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredRisks, sortBy])
  const toggleSort = (key: 'risk' | 'unit' | 'score' | 'level' | 'status') => { setSortBy(cur => cur?.key === key ? (cur.dir === 1 ? { key, dir: -1 } : null) : { key, dir: key === 'score' || key === 'level' ? -1 : 1 }); setPage(0) }
  const sortHead = (key: 'risk' | 'unit' | 'score' | 'level' | 'status', label: string) => <th aria-sort={sortBy?.key === key ? (sortBy.dir === 1 ? 'ascending' : 'descending') : 'none'}><button type="button" className={'rmSortBtn' + (sortBy?.key === key ? ' on' : '')} onClick={() => toggleSort(key)}>{label}<span aria-hidden="true">{sortBy?.key === key ? (sortBy.dir === 1 ? '▲' : '▼') : '↕'}</span></button></th>
  const gridPage = paginateGrid(sortedRisks, page + 1, pageSize)
  const pageCount = gridPage.pages
  const pageRisks = gridPage.rows
  useEffect(() => { if (page >= pageCount) setPage(Math.max(0, pageCount - 1)) }, [page, pageCount])
  useEffect(() => {
    const id = pendingFocusRisk.current
    if (!id) return
    const idx = sortedRisks.findIndex(r => r.id === id)
    if (idx < 0) return
    const targetPage = Math.floor(idx / pageSize)
    if (page !== targetPage) { setPage(targetPage); return }
    pendingFocusRisk.current = ''
    window.setTimeout(() => document.querySelector(`[data-risk-id="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 120)
  }, [sortedRisks, page, pageSize])

  const counts = useMemo(() => ({
    total: risks.length,
    high: risks.filter(r => r.risk_level === 'Tinggi' || r.risk_level === 'Sangat Tinggi').length,
    needsMitigation: risks.filter(r => ['Sedang', 'Tinggi', 'Sangat Tinggi'].includes(r.risk_level)).length,
    accepted: risks.filter(r => ['Sangat Rendah', 'Rendah'].includes(r.risk_level)).length,
    residualComplete: risks.filter(r => r.residual_score !== null && r.residual_score !== undefined).length,
    overdue: risks.filter(r => r.due_date && new Date(r.due_date + 'T23:59:59') < new Date() && r.status !== 'Controlled' && r.status !== 'Accepted').length,
    sourceScoreDiff: risks.filter(r => r.source_risk_score != null && r.source_risk_score !== r.risk_score).length,
    unitUnmapped: risks.filter(r => r.unit_id == null).length,
    sourceCategoryMissing: risks.filter(r => r.source_category_missing === true).length,
  }), [risks])
  const selectedForPlan = useMemo(() => risks.filter(r => selectedRiskIds.includes(r.id)), [risks, selectedRiskIds])
  const activePlanRisks = useMemo(() => {
    if (!activePlan) return []
    return planRisks.filter(pr => pr.plan_id === activePlan.id).map(pr => ({ ...pr, risk: risks.find(r => r.id === pr.risk_id) })).filter(x => x.risk)
  }, [activePlan, planRisks, risks])
  const activeEvents = useMemo(() => activePlan ? events.filter(e => e.plan_id === activePlan.id) : [], [activePlan, events])
  const activeLinks = useMemo(() => links.filter(l => l.source_risk_id === selectedRiskId || l.target_risk_id === selectedRiskId), [links, selectedRiskId])
  const primaryRisksInUnit = useMemo(() => risks.filter(risk => risk.risk_level === 'Sangat Tinggi' && (unitFilter === 'all' || sourceUnitLabel(risk) === unitFilter)), [risks, unitFilter])
  useEffect(() => {
    setLinkForm(current => {
      if (primaryRisksInUnit.some(risk => risk.id === current.source)) return current
      const next = primaryRisksInUnit[0]
      return { ...current, source: next?.id || '', target: next && current.target === next.id ? '' : current.target }
    })
  }, [primaryRisksInUnit])
  const connectorPrimary = primaryRisksInUnit.find(risk => risk.id === linkForm.source) || primaryRisksInUnit[0] || null
  const visibleLinks = useMemo(() => links.filter(link => {
    const source = risks.find(risk => risk.id === link.source_risk_id)
    return !!source && source.risk_level === 'Sangat Tinggi' && (unitFilter === 'all' || sourceUnitLabel(source) === unitFilter)
  }), [links, risks, unitFilter])
  const relatedRiskIds = useMemo(() => {
    if (!connectorPrimary) return []
    const ids = new Set<string>([connectorPrimary.id])
    visibleLinks.filter(link => link.source_risk_id === connectorPrimary.id || link.target_risk_id === connectorPrimary.id).forEach(link => {
      ids.add(link.source_risk_id); ids.add(link.target_risk_id)
    })
    return Array.from(ids)
  }, [connectorPrimary, visibleLinks])
  const connectorSuggestions = useMemo(() => {
    if (!connectorPrimary || risks.length < 2) return []
    const documentFrequency = new Map<string, number>()
    risks.forEach(risk => {
      const tokens = new Set([...riskTokens(risk.risk_event), ...riskTokens(risk.causes), ...riskTokens(risk.impacts), ...riskTokens(risk.existing_controls), ...riskTokens(risk.objective), ...riskTokens(risk.category)])
      tokens.forEach(token => documentFrequency.set(token, (documentFrequency.get(token) || 0) + 1))
    })
    const idf = (token: string) => Math.log(1 + risks.length / (1 + (documentFrequency.get(token) || 0))) + 0.25
    const fieldGroups = [
      { key: 'event', label: 'peristiwa risiko', weight: 4 },
      { key: 'causes', label: 'penyebab', weight: 3 },
      { key: 'impacts', label: 'dampak', weight: 3 },
      { key: 'controls', label: 'pengendalian', weight: 2 },
      { key: 'objective', label: 'sasaran/kategori', weight: 1.25 },
    ] as const
    const readField = (risk: RiskRow, key: typeof fieldGroups[number]['key']) => key === 'event' ? risk.risk_event : key === 'causes' ? risk.causes : key === 'impacts' ? risk.impacts : key === 'controls' ? risk.existing_controls : [risk.objective, risk.category].filter(Boolean).join(' ')
    return risks.filter(target => target.id !== connectorPrimary.id && !links.some(link => (link.source_risk_id === connectorPrimary.id && link.target_risk_id === target.id) || (link.source_risk_id === target.id && link.target_risk_id === connectorPrimary.id))).map(target => {
      let weightedScore = 0
      let denominator = 0
      const evidence: string[] = []
      const sharedTokens = new Set<string>()
      fieldGroups.forEach(group => {
        const sourceTokens = riskTokens(readField(connectorPrimary, group.key))
        const targetTokens = riskTokens(readField(target, group.key))
        if (!sourceTokens.size || !targetTokens.size) return
        denominator += group.weight
        const overlap = Array.from(sourceTokens).filter(token => targetTokens.has(token))
        if (!overlap.length) return
        const overlapMass = overlap.reduce((sum, token) => sum + idf(token), 0)
        const sourceMass = Array.from(sourceTokens).reduce((sum, token) => sum + idf(token), 0)
        const targetMass = Array.from(targetTokens).reduce((sum, token) => sum + idf(token), 0)
        const normalizer = Math.max(0.01, Math.min(sourceMass, targetMass))
        weightedScore += group.weight * Math.min(1, overlapMass / normalizer)
        evidence.push(group.label)
        overlap.forEach(token => sharedTokens.add(token))
      })
      const score = denominator ? Math.round(weightedScore / denominator * 100) : 0
      const matchWords = Array.from(sharedTokens).sort((a, b) => idf(b) - idf(a)).slice(0, 6)
      const recommendedType = evidence.includes('penyebab') ? 'shared_cause' : evidence.includes('pengendalian') ? 'shared_control' : evidence.includes('dampak') && evidence.includes('peristiwa risiko') ? 'downstream_effect' : 'reinforcing'
      return { risk: target, score, evidence, matchWords, recommendedType }
    }).filter(item => item.score >= 15 && item.matchWords.length >= 2).sort((a, b) => b.score - a.score).slice(0, 8)
  }, [connectorPrimary, risks, links])
  const highCountForCell = (p: number, d: number) => risks.filter(r => r.likelihood === p && r.impact === d).length

  const clearMessages = () => { setMessage(''); setError('') }
  const openNewRisk = () => {
    setEditingRiskId('')
    setRiskForm(emptyRiskForm(initialRoomId))
    setRiskEditorOpen(true)
    setTab('register')
    clearMessages()
  }
  const openRiskEditor = (risk: RiskRow) => {
    setEditingRiskId(risk.id)
    setSelectedRiskId(risk.id)
    setRiskForm({
      risk_code: risk.risk_code || '', unit_id: risk.unit_id == null ? '' : String(risk.unit_id),
      category: risk.category || 'Operasional', objective: risk.objective || '', risk_event: risk.risk_event || '',
      causes: risk.causes || '', impacts: risk.impacts || '', existing_controls: risk.existing_controls || '',
      likelihood: String(risk.likelihood), impact: String(risk.impact),
      residual_likelihood: risk.residual_likelihood == null ? '' : String(risk.residual_likelihood),
      residual_impact: risk.residual_impact == null ? '' : String(risk.residual_impact),
      owner_name: risk.owner_name || '', due_date: risk.due_date || '', status: risk.status || 'Open',
    })
    setRiskEditorOpen(true)
    setTab('register')
    clearMessages()
  }
  const saveRisk = async () => {
    if (saving) return
    if (!riskForm.unit_id || !riskForm.risk_event.trim() || !riskForm.category) {
      setError('Unit kerja, kategori, dan pernyataan risiko wajib diisi.')
      return
    }
    if ((riskForm.residual_likelihood && !riskForm.residual_impact) || (!riskForm.residual_likelihood && riskForm.residual_impact)) {
      setError('Penilaian residual harus mencakup kemungkinan dan dampak sekaligus.')
      return
    }
    setSaving(true); clearMessages()
    const unit = rooms.find(r => r.id === Number(riskForm.unit_id))
    const payload: Record<string, unknown> = {
      unit_id: Number(riskForm.unit_id), unit_name: unit?.name || '',
      category: riskForm.category, objective: riskForm.objective.trim(), risk_event: riskForm.risk_event.trim(),
      causes: riskForm.causes.trim(), impacts: riskForm.impacts.trim(), existing_controls: riskForm.existing_controls.trim(),
      likelihood: Number(riskForm.likelihood), impact: Number(riskForm.impact),
      residual_likelihood: riskForm.residual_likelihood ? Number(riskForm.residual_likelihood) : null,
      residual_impact: riskForm.residual_impact ? Number(riskForm.residual_impact) : null,
      owner_name: riskForm.owner_name.trim(), due_date: riskForm.due_date || null, status: riskForm.status,
    }
    if (riskForm.risk_code.trim()) payload.risk_code = riskForm.risk_code.trim()
    try {
      let result: any
      if (editingRiskId) result = await db.from('risk_register').update(payload).eq('id', editingRiskId).select('id').single()
      else result = await db.from('risk_register').insert(payload).select('id').single()
      if (result.error) throw result.error
      setMessage(editingRiskId ? 'Risiko diperbarui.' : 'Risiko baru dicatat.')
      setSelectedRiskId(result.data.id)
      setRiskEditorOpen(false)
      await loadData()
    } catch (e) {
      setError('Risiko belum tersimpan. Periksa hak akses, koneksi, dan kelengkapan data. ' + toUserFacingError(e, { fallback: 'Risiko belum dapat disimpan. Periksa koneksi, hak akses, dan kelengkapan data.' }))
    } finally { setSaving(false) }
  }
  const [bulkStatus, setBulkStatus] = useState('')
  const [bulkReview, setBulkReview] = useState<{ status: string; rows: RiskRow[]; skipped: number } | null>(null)
  useEffect(() => { setBulkReview(null) }, [tab, userId, role, initialRoomId, lockRoomScope])
  // Form risiko di ponsel dipecah 3 langkah (desktop tetap satu halaman).
  const [riskStep, setRiskStep] = useState(1)
  useEffect(() => { if (riskEditorOpen) setRiskStep(1) }, [riskEditorOpen])

  const reviewBulkStatus = () => {
    if (saving || !bulkStatus) return
    const selected = new Set(selectedRiskIds)
    const rows = filteredRisks.filter(r => selected.has(r.id) && canEditRisk(r) && r.status !== bulkStatus)
    if (!rows.length) {
      setMessage('Tidak ada risiko pada hasil filter yang perlu diubah dan dapat diedit.')
      return
    }
    clearMessages()
    setBulkReview({ status: bulkStatus, rows, skipped: selected.size - rows.length })
  }

  const applyBulkStatus = async () => {
    if (saving || !bulkReview) return
    const currentRows = new Map(filteredRisks.map(row => [row.id, row]))
    if (bulkReview.rows.some(before => {
      const current = currentRows.get(before.id)
      return !current || !canEditRisk(current) || current.status !== before.status
    })) {
      setBulkReview(null)
      setError('Cakupan atau status risiko berubah. Tinjau ulang pilihan sebelum menyimpan.')
      return
    }

    setSaving(true)
    clearMessages()
    const groups = new Map<RiskStatus, string[]>()
    for (const row of bulkReview.rows) {
      const group = groups.get(row.status) ?? []
      group.push(row.id)
      groups.set(row.status, group)
    }
    let outcomeError = ''
    let confirmed = 0
    try {
      for (const [previous, ids] of groups) {
        for (let i = 0; i < ids.length; i += 100) {
          const result = await db.from('risk_register').update({ status: bulkReview.status })
            .in('id', ids.slice(i, i + 100)).eq('status', previous).select('id')
          if (result.error) throw result.error
          confirmed += result.data?.length ?? 0
        }
      }
      if (confirmed < bulkReview.rows.length) {
        outcomeError = confirmed + ' dari ' + bulkReview.rows.length + ' perubahan terkonfirmasi. Status atau akses sebagian risiko mungkin sudah berubah.'
      } else {
        setMessage(confirmed + ' risiko diubah menjadi status ' + bulkReview.status + '.')
      }
    } catch {
      outcomeError = confirmed + ' dari ' + bulkReview.rows.length + ' perubahan terkonfirmasi. Hasil sisanya belum dapat dipastikan. Periksa daftar sebelum mencoba lagi.'
    } finally {
      setBulkReview(null)
      setSelectedRiskIds([])
      setBulkStatus('')
      try {
        await loadData()
      } catch {
        setError('Daftar risiko belum dapat dimuat ulang.')
      } finally {
        if (outcomeError) setError(refreshError => [outcomeError, refreshError].filter(Boolean).join(' '))
        setSaving(false)
      }
    }
  }
  const deleteRisk = async (id: string) => {
    setSaving(true); clearMessages()
    try {
      const result = await db.from('risk_register').delete().eq('id', id)
      if (result.error) throw result.error
      setMessage('Risiko dihapus.')
      setPendingAction(null)
      setSelectedRiskIds(current => current.filter(x => x !== id))
      if (selectedRiskId === id) setSelectedRiskId('')
      await loadData()
    } catch (e) { setError('Risiko tidak dapat dihapus. Risiko yang telah terhubung dengan FMEA atau mitigasi harus dipertahankan untuk jejak audit. ' + toUserFacingError(e, { fallback: 'Operasi belum berhasil. Periksa koneksi dan hak akses, lalu coba kembali.' })) }
    finally { setSaving(false) }
  }

  const openFmea = (row?: FmeaRow) => {
    if (row) {
      setEditingFmeaId(row.id)
      setFmeaForm({ ...row })
    } else {
      setEditingFmeaId('')
      setFmeaForm({ ...emptyFmea(currentRoom?.name || ''), risk_register_id: selectedRiskId || null })
    }
    setFmeaEditorOpen(true)
    setTab('fmea')
    clearMessages()
  }
  const saveFmea = async () => {
    if (saving) return
    if (!String(fmeaForm.failure_mode || '').trim() || !String(fmeaForm.unit_name || '').trim()) {
      setError('Unit dan modus kegagalan wajib diisi untuk analisis FMEA.')
      return
    }
    setSaving(true); clearMessages()
    const relatedRisk = risks.find(r => r.id === String(fmeaForm.risk_register_id || ''))
    const payload = {
      risk_register_id: fmeaForm.risk_register_id || null,
      unit_name: String(fmeaForm.unit_name || '').trim(),
      process_name: String(fmeaForm.process_name || '').trim(),
      failure_mode: String(fmeaForm.failure_mode || '').trim(),
      failure_effect: String(fmeaForm.failure_effect || '').trim(),
      causes: String(fmeaForm.causes || '').trim(),
      existing_controls: String(fmeaForm.existing_controls || '').trim(),
      severity: Number(fmeaForm.severity || 1), occurrence: Number(fmeaForm.occurrence || 1),
      detection: Number(fmeaForm.detection || 1), action_plan: String(fmeaForm.action_plan || '').trim(),
      owner_name: String(fmeaForm.owner_name || '').trim(), target_date: fmeaForm.target_date || null,
      status: String(fmeaForm.status || 'Open'),
      ...(relatedRisk ? { unit_name: relatedRisk.unit_name } : {}),
    }
    try {
      const result = editingFmeaId
        ? await db.from('fmea_analyses').update(payload).eq('id', editingFmeaId).select('id,fmea_code,rpn').single()
        : await db.from('fmea_analyses').insert(payload).select('id,fmea_code,rpn').single()
      if (result.error) throw result.error
      setMessage('Analisis FMEA tersimpan. RPN dihitung oleh engine dari S × O × D (' + result.data.rpn + ').')
      setFmeaEditorOpen(false)
      setEditingFmeaId('')
      await loadData()
    } catch (e) { setError('FMEA tidak dapat disimpan. Pastikan Anda memiliki akses pada unit terkait. ' + toUserFacingError(e, { fallback: 'Operasi belum berhasil. Periksa koneksi dan hak akses, lalu coba kembali.' })) }
    finally { setSaving(false) }
  }

  const beginPlanForSelection = () => {
    if (!selectedRiskIds.length) { setError('Pilih satu atau lebih risiko pada register terlebih dahulu.'); return }
    setPlanFormOpen(true)
    setTab('mitigation')
    setPlanForm(current => ({ ...current, title: selectedRiskIds.length > 1 ? 'Mitigasi terintegrasi ' + selectedRiskIds.length + ' risiko' : 'Mitigasi risiko terpilih', owner_name: current.owner_name || userName }))
    clearMessages()
  }
  const createPlan = async () => {
    if (saving) return
    if (!planForm.title.trim() || !planForm.action_plan.trim() || !planForm.target_date || !selectedRiskIds.length) {
      setError('Judul, tindakan mitigasi, target waktu, dan sekurang-kurangnya satu risiko wajib ditentukan.')
      return
    }
    setSaving(true); clearMessages()
    const planRoom = initialRoomId ?? selectedForPlan[0]?.unit_id ?? null
    try {
      const insertResult = await db.from('mitigation_plans').insert({
        title: planForm.title.trim(), objective: planForm.objective.trim(),
        action_plan: planForm.action_plan.trim(), expected_output: planForm.expected_output.trim(),
        owner_name: planForm.owner_name.trim() || userName, owner_room_id: planRoom,
        target_date: planForm.target_date,
        target_likelihood: planForm.target_likelihood ? Number(planForm.target_likelihood) : null,
        target_impact: planForm.target_impact ? Number(planForm.target_impact) : null,
        status: 'draft',
      }).select('id,plan_code').single()
      if (insertResult.error) throw insertResult.error
      const joinRows = selectedRiskIds.map(riskId => ({
        plan_id: insertResult.data.id, risk_id: riskId,
        target_likelihood: planForm.target_likelihood ? Number(planForm.target_likelihood) : null,
        target_impact: planForm.target_impact ? Number(planForm.target_impact) : null,
      }))
      const joinResult = await db.from('mitigation_plan_risks').insert(joinRows)
      if (joinResult.error) {
        await db.from('mitigation_plans').delete().eq('id', insertResult.data.id)
        throw joinResult.error
      }
      setMessage('Rencana mitigasi gabungan ' + insertResult.data.plan_code + ' dibuat sebagai draft. Kirim ke Kabid setelah ditinjau unit.')
      setSelectedPlanId(insertResult.data.id)
      setPlanDetailOpen(true)
      setPlanFormOpen(false)
      setDecisionNote('')
      await loadData()
    } catch (e) {
      setError('Rencana mitigasi belum tersimpan. Periksa akses dan pastikan seluruh risiko masih tersedia. ' + toUserFacingError(e, { fallback: 'Operasi belum berhasil. Periksa koneksi dan hak akses, lalu coba kembali.' }))
    } finally { setSaving(false) }
  }

  const transitionPlan = async (plan: PlanRow, action: string) => {
    if (saving) return
    if (['return', 'evaluate', 'approve', 'close'].includes(action) && !decisionNote.trim()) {
      setError(action === 'return' ? 'Tuliskan alasan pengembalian agar unit dapat memperbaiki rencana.' : action === 'evaluate' ? 'Tuliskan hasil evaluasi pelaksanaan mitigasi.' : action === 'close' ? 'Tuliskan alasan penutupan setelah residual diverifikasi.' : 'Tuliskan catatan persetujuan untuk jejak keputusan.')
      return
    }
    setSaving(true); clearMessages()
    try {
      const result = await db.rpc('transition_mitigation_plan', {
        p_plan_id: plan.id, p_action: action, p_note: decisionNote.trim(),
      })
      if (result.error) throw result.error
      setMessage('Tahap rencana diperbarui: ' + (PLAN_STATUS[String(result.data)] || String(result.data)) + '.')
      setDecisionNote('')
      await loadData()
    } catch (e) {
      setError('Perubahan tahap tidak berhasil. Hak akses dan urutan persetujuan divalidasi di server. ' + toUserFacingError(e, { fallback: 'Operasi belum berhasil. Periksa koneksi dan hak akses, lalu coba kembali.' }))
    } finally { setSaving(false) }
  }

  const addLink = async () => {
    if (saving) return
    const sourceRisk = risks.find(risk => risk.id === linkForm.source)
    if (!sourceRisk || sourceRisk.risk_level !== 'Sangat Tinggi') {
      setError('Risiko sumber konektor wajib berlevel Sangat Tinggi. Risiko dengan level lain hanya dapat menjadi risiko terkait.')
      return
    }
    if (!linkForm.source || !linkForm.target || linkForm.source === linkForm.target) {
      setError('Pilih dua risiko yang berbeda untuk membentuk hubungan.')
      return
    }
    if (links.some(link => (link.source_risk_id === linkForm.source && link.target_risk_id === linkForm.target) || (link.source_risk_id === linkForm.target && link.target_risk_id === linkForm.source))) {
      setError('Hubungan antara kedua risiko sudah terdaftar. Periksa graf relasi terlebih dahulu.')
      return
    }
    setSaving(true); clearMessages()
    try {
      const result = await db.from('risk_relationships').insert({
        source_risk_id: linkForm.source, target_risk_id: linkForm.target,
        relationship_type: linkForm.type, description: linkForm.description.trim(),
      })
      if (result.error) throw result.error
      setMessage('Konektor risiko berhasil dicatat.')
      setLinkForm(current => ({ ...current, description: '' }))
      await loadData()
    } catch (e) { setError('Hubungan risiko tidak tersimpan. Periksa izin dan pastikan pasangan ini belum tercatat. ' + toUserFacingError(e, { fallback: 'Operasi belum berhasil. Periksa koneksi dan hak akses, lalu coba kembali.' })) }
    finally { setSaving(false) }
  }
  const prepareIntegratedPlan = () => {
    if (!connectorPrimary) { setError('Pilih risiko utama Sangat Tinggi terlebih dahulu.'); return }
    if (relatedRiskIds.length < 2) { setError('Hubungkan risiko utama dengan sedikitnya satu risiko terkait sebelum menyiapkan RTP gabungan.'); return }
    const ids = relatedRiskIds
    setSelectedRiskIds(ids)
    setPlanForm(current => ({ ...current, title: 'RTP terpadu (' + ids.length + ' risiko)', objective: current.objective || 'Pengendalian terintegrasi untuk risiko utama: ' + connectorPrimary.risk_event, owner_name: current.owner_name || userName }))
    setPlanFormOpen(true)
    setTab('mitigation')
    clearMessages()
    setMessage('RTP terpadu disiapkan dari ' + ids.length + ' risiko pada konektor aktif. Periksa kembali daftar risiko dan lengkapi tindakan, target, serta penanggung jawab sebelum menyimpan.')
  }

  const deleteLink = async (id: string) => {
    setSaving(true); clearMessages()
    try {
      const result = await db.from('risk_relationships').delete().eq('id', id)
      if (result.error) throw result.error
      setPendingAction(null); setMessage('Konektor dihapus.'); await loadData()
    } catch (e) { setError('Konektor tidak dapat dihapus. ' + toUserFacingError(e, { fallback: 'Operasi belum berhasil. Periksa koneksi dan hak akses, lalu coba kembali.' })) }
    finally { setSaving(false) }
  }

  const exportCsv = () => {
    const rows = [
      ['Unit', 'Kategori', 'Sasaran', 'Peristiwa Risiko', 'Penyebab', 'Dampak', 'Kontrol Saat Ini', 'Kemungkinan', 'Dampak Level', 'Skor', 'Level', 'Residual Kemungkinan', 'Residual Dampak', 'Skor Residual', 'Level Residual', 'PIC', 'Target', 'Status', 'Sheet Sumber', 'Baris Sumber', 'Skor Sumber'],
      ...filteredRisks.map(r => [r.unit_name, r.category, r.objective, r.risk_event, r.causes, r.impacts, r.existing_controls, r.likelihood, r.impact, r.risk_score, r.risk_level, r.residual_likelihood, r.residual_impact, r.residual_score, r.residual_level, r.owner_name, r.due_date, r.status, r.source_sheet, r.source_row_number, r.source_risk_score]),
    ]
    downloadCsv('AUREKA_Risk_Register_' + new Date().toISOString().slice(0, 10) + '.csv', buildCsvTable(rows[0], rows.slice(1)))
    setMessage('Ekspor CSV dibuat dari ' + filteredRisks.length + ' risiko sesuai filter aktif.')
  }

  const mayApprove = (plan: PlanRow) =>
    (plan.status === 'pending_kabid' && roleCode === 'KABID') ||
    (plan.status === 'pending_director' && roleCode === 'DIREKTUR') ||
    (plan.status === 'pending_board' && roleCode === 'DEWAN_PENGAWAS')
  const mayReturn = mayApprove
  const canSubmitPlan = (plan: PlanRow) =>
    (plan.created_by === userId || plan.owner_room_id === initialRoomId || ['ADMIN', 'PMKP'].includes(roleCode)) &&
    ['draft', 'returned_unit', 'returned_kabid', 'returned_director'].includes(plan.status)
  const mayStartPlan = (plan: PlanRow) => plan.status === 'approved' &&
    (plan.owner_room_id === initialRoomId || ['PMKP', 'KABID', 'DIREKTUR'].includes(roleCode))
  const mayEvaluatePlan = (plan: PlanRow) => plan.status === 'in_progress' &&
    (plan.owner_room_id === initialRoomId || ['PMKP', 'KABID', 'DIREKTUR'].includes(roleCode))
  const mayClosePlan = (plan: PlanRow) => plan.status === 'evaluated' &&
    ['PMKP', 'KABID', 'DIREKTUR'].includes(roleCode)
  const canOwnPlan = (plan: PlanRow) => plan.owner_room_id === initialRoomId || plan.created_by && canManageAll

  const renderRiskBadge = (level: string) => <span className={'rmBadge ' + scoreBand(level)}>{level || 'Belum dinilai'}</span>
  const renderStatus = (status: string) => <span className={'rmStatus ' + status.toLowerCase().replace(/\s+/g, '-')}>{status}</span>
  const renderRiskOption = (risk: RiskRow) => <option key={risk.id} value={risk.id}>{risk.risk_event}</option>
  const renderSourceUnitOption = (unitName: string) => {
    const unitRisks = risks.filter(risk => sourceUnitLabel(risk) === unitName)
    const veryHighCount = unitRisks.filter(risk => risk.risk_level === 'Sangat Tinggi').length
    return <option key={unitName} value={unitName}>{unitName} · {unitRisks.length} risiko · {veryHighCount} Sangat Tinggi</option>
  }

  const renderMatrix = (large = false) => (
    <div className={'rmMatrixWrap' + (large ? ' large' : '')}>
            <div className="rmMatrixYAxis"><span>Baris: kemungkinan (5 hampir pasti → 1 jarang)</span><b>Kolom: dampak (1 → 5)</b></div>
      <div className="rmMatrix">
        <div className="rmMatrixHeader"><span></span>{IMPACT_LABELS.map((label, i) => <span key={label}><b>{i + 1}</b><small>{label}</small></span>)}</div>
        {[5, 4, 3, 2, 1].map(p => (
          <div className="rmMatrixRow" key={p}>
            <div className="rmMatrixLikelihood"><b>{p}</b><small>{LIKELIHOOD_LABELS[p - 1]}</small></div>
            {[1, 2, 3, 4, 5].map(d => {
              const score = riskScore(p, d)
              const matching = risks.filter(r => r.likelihood === p && r.impact === d && (unitFilter === 'all' || sourceUnitLabel(r) === unitFilter))
              return <button type="button" key={d} className={'rmMatrixCell ' + scoreBand(levelFor(score))} onClick={() => { setTab('register'); setRegisterListOpen(true); setPage(0); setLevelFilter('all'); setSearch(''); setCategoryFilter('all'); setStatusFilter('all'); setMatrixFilter({ likelihood: p, impact: d }); setSelectedRiskIds([]); setError(''); setMessage('Filter matriks P' + p + ' × D' + d + ' aktif: skor ' + score + ', ' + levelFor(score) + '. ' + matching.length + ' risiko terdaftar.'); }} title={'P' + p + ', D' + d + ', skor ' + score}>
                <b>{score}</b><small>{matching.length ? matching.length + ' risiko' : '-'}</small>
              </button>
            })}
          </div>
        ))}
      </div>
      
    </div>
  )

  const riskMap = tab === 'register' && (dataFirst ? registerMapOpen : !registerListOpen) && (
    <LiquidGlass className="rmPanel rmMatrixLanding">
      <div className="rmLandHead">
        <div><span className="rmEyebrow">Pemetaan risiko · Matriks 5 × 5</span><h3>Peta Risiko Rumah Sakit</h3><p>Klik sel matriks, angka ringkasan, atau risiko teratas untuk menelusuri. Cakupan mengikuti hak akses akun.</p></div>
        {!dataFirst && <button type="button" className="rmButton primary" onClick={() => openRegisterList()}>Lihat daftar lengkap <span aria-hidden="true">→</span></button>}
      </div>
      <div className="rmLandKpis" role="group" aria-label="Ringkasan risiko">
        <button type="button" className="rmLandKpi" onClick={() => openRegisterList()}><span>Total risiko</span><b>{scopeRisks.length.toLocaleString('id-ID')}</b><small>{unitFilter === 'all' ? 'semua unit' : unitFilter}</small></button>
        <button type="button" className="rmLandKpi very-high" onClick={() => openRegisterList({ level: 'Sangat Tinggi' })}><span>Sangat Tinggi</span><b>{scopeRisks.filter(r => r.risk_level === 'Sangat Tinggi').length.toLocaleString('id-ID')}</b><small>skor 20–25</small></button>
        <button type="button" className="rmLandKpi high" onClick={() => openRegisterList({ level: 'Tinggi' })}><span>Tinggi</span><b>{scopeRisks.filter(r => r.risk_level === 'Tinggi').length.toLocaleString('id-ID')}</b><small>perlu pengendalian</small></button>
        <button type="button" className="rmLandKpi open" onClick={() => openRegisterList({ status: 'Open' })}><span>Masih Open</span><b>{scopeRisks.filter(r => r.status === 'Open').length.toLocaleString('id-ID')}</b><small>belum ditangani</small></button>
      </div>
      <div className="rmLandGrid">
        <div className="rmLandMatrix">{renderMatrix(true)}</div>
        <aside className="rmTopRisks" aria-label="Risiko skor tertinggi">
          <h4>Skor tertinggi</h4>
          {topRisks.length ? <ol>{topRisks.map(r => <li key={r.id}><button type="button" onClick={() => { setSelectedRiskId(r.id); setRegisterDetailExpanded(true); clearMessages() }}>
            <span className={'rmTopScore ' + scoreBand(r.risk_level)}>{r.risk_score}</span>
            <span className="rmTopText"><b>{r.risk_event}</b><small>{r.unit_name || '-'}{r.is_priority ? ' · Prioritas #' + (r.priority_rank ?? '-') : ''}</small></span>
          </button></li>)}</ol> : <p className="rmEmptySmall">Belum ada risiko pada cakupan ini.</p>}
        </aside>
      </div>
    </LiquidGlass>
  )

  return (
    <div className="rmWorkspace">
      <WorkspaceModuleHeader
        className="rmHero"
        title={{
          overview: 'Pengelolaan Risiko', register: 'Daftar Risiko',
          connections: 'Konektor Risiko', profile: 'Profil Risiko',
          'fmea-overview': 'FMEA, Mitigasi dan RTP', fmea: 'Analisis FMEA Preventif',
          mitigation: 'Rencana Tindak Pengendalian', evaluation: 'Evaluasi Pengendalian Risiko',
        }[tab]}
        loading={loading}
        unavailable={unitMissing || error.startsWith('Data Manajemen Risiko')}
        metrics={tab === 'register' && !dataFirst ? [{ label: 'Risiko dalam hasil filter', value: filteredRisks.length }]
          : tab === 'connections' ? [{ label: 'Relasi pada risiko terpilih', value: selectedRiskId ? activeLinks.length : null }]
          : undefined}
        actions={tab === 'overview' && <div className="rmHeroActions">
          <span className="rmRoleChip">{roleLabel(role)}{scopedToUnit && currentRoom ? ' · ' + currentRoom.name : ''}</span>
          <button type="button" className="rmButton primary" onClick={openNewRisk} disabled={unitMissing}>＋ Risiko baru</button>
        </div>}
      />

      {unitMissing && <div className="rmNotice error" role="alert">
        <span>Unit belum dipetakan</span><p>Akun Anda belum terhubung ke ruangan/unit kerja, sehingga register risiko unit belum dapat ditampilkan atau diisi. Hubungi Super Admin untuk memetakan unit utama akun Anda di menu Pengaturan.</p>
      </div>}
      {scopedToUnit && !unitMissing && <div className="rmNotice" role="status">
        
      </div>}

      {(message || error) && <div className={'rmNotice' + (error ? ' error' : '')} role={error ? 'alert' : 'status'}>
        <span>{error ? 'Perlu perhatian' : 'Informasi'}</span><p>{error || message}</p>
        <button type="button" onClick={clearMessages} aria-label="Tutup pesan">Tutup</button>
      </div>}

      {showTabs && <nav className="rmTabs" aria-label="Bagian Manajemen Risiko">
              {[
                ['overview', '◫', 'Ikhtisar'], ['register', '▤', 'Register Risiko'],
                ['connections', '⌘', 'Konektor Risiko'], ['profile', '◔', 'Profil Risiko'], ['fmea', '◎', 'FMEA Preventif'], ['mitigation', '↗', 'Mitigasi & RTP'], ['evaluation', '✓', 'Evaluasi Keberhasilan'],
              ].map(([key, icon, label]) => <button type="button" key={key} className={tab === key ? 'active' : ''} onClick={() => { setTab(key as typeof tab); clearMessages(); }}>
                <span>{icon}</span>{label}
              </button>)}
            </nav>}


      {loading && <div className="rmPanel rmLoading"><span className="rmSpinner"></span>Memuat data risiko dan riwayat pengendalian…</div>}
      {!loading && error.startsWith('Data Manajemen Risiko') && <div className="rmPanel rmEmpty">
        {/jwt|token|401|403|expired|session|sesi|login|izin|permission|denied/i.test(error)
          ? <><div className="rmEmptyIcon">!</div><h4>Sesi atau akses bermasalah</h4><p>Data risiko tidak bisa dibaca dengan sesi saat ini. Muat ulang halaman atau keluar lalu masuk kembali.</p><button type="button" className="rmButton primary" onClick={() => window.location.reload()}>Muat ulang</button></>
          : <><div className="rmEmptyIcon">DB</div><h4>Data risiko belum dapat dimuat</h4><p>{error.replace(/^Data Manajemen Risiko belum dapat dimuat\. /, '') || 'Periksa koneksi, lalu muat ulang.'}</p><button type="button" className="rmButton" onClick={() => window.location.reload()}>Muat ulang</button></>}
      </div>}

      {!loading && !error.startsWith('Data Manajemen Risiko') && tab === 'overview' && <>
        <div className="rmOverviewActions" style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:12}}>
          <button type="button" className="rmButton primary" onClick={() => { openRegisterList(); setTab('register'); clearMessages() }}>Lihat Daftar Risiko</button>
          {onAskNara && <button type="button" className="rmButton" onClick={() => onAskNara('Analisis data agregat manajemen risiko pada cakupan pengguna. Jelaskan distribusi tingkat risiko, kebutuhan mitigasi, status residual dan tindak lanjut, serta risiko prioritas. Jangan menyimpulkan relasi konektor dari kemiripan kata saja dan jangan mengubah data.', 'Manajemen Risiko · Ringkasan')}>Analisis dengan NARA AI</button>}
        </div>
        <div className="rmKpis">
          <LiquidGlass className="rmKpi"><span>Risiko terdaftar</span><strong>{counts.total.toLocaleString('id-ID')}</strong><small>{scopedToUnit ? (currentRoom?.name || 'Unit Anda') : 'Seluruh unit kerja'}</small></LiquidGlass>
          <LiquidGlass className="rmKpi"><span>Risiko utama · perlu mitigasi</span><strong>{counts.needsMitigation.toLocaleString('id-ID')}</strong><small>Sedang, Tinggi, Sangat Tinggi</small></LiquidGlass>
          <LiquidGlass className="rmKpi"><span>Risiko Tinggi / Sangat Tinggi</span><strong>{counts.high.toLocaleString('id-ID')}</strong><small>Prioritas perhatian manajemen</small></LiquidGlass>
          <LiquidGlass className="rmKpi"><span>Residual telah dinilai</span><strong>{counts.residualComplete.toLocaleString('id-ID')}</strong><small>{counts.total ? Math.round(counts.residualComplete / counts.total * 100) : 0}% register</small></LiquidGlass>
        </div>
        <div className="rmOverviewGrid rmBlueprintVisuals">
          <LiquidGlass className="rmPanel">
            <div className="rmSectionHead"><div><span className="rmEyebrow">Distribusi risiko</span><h4>Profil tingkat risiko</h4><p>Distribusi berdasarkan skor risiko inheren pada register aktif.</p></div></div>
            <div className="rmProgressList">{LEVELS.map((level) => { const n = risks.filter((risk) => risk.risk_level === level).length; const pct = counts.total ? n / counts.total * 100 : 0; return <div className="rmProgressItem" key={level}><div><span>{level}</span><b>{n.toLocaleString('id-ID')} · {pct.toFixed(1).replace('.', ',')}%</b></div><div className="rmProgressTrack"><i className={'rmProgressBar ' + scoreBand(level)} style={{width:pct+'%'}} /></div></div> })}</div>
            <p className="rmTiny">Dihitung dari {counts.total.toLocaleString('id-ID')} risiko dalam cakupan akun aktif.</p>
          </LiquidGlass>
          <LiquidGlass className="rmPanel">
            <div className="rmSectionHead"><div><span className="rmEyebrow">Status pengendalian</span><h4>Posisi tindak lanjut risiko</h4><p>Status register saat ini; bukan penilaian efektivitas kontrol.</p></div></div>
            <div className="rmProgressList">{(['Open','In Progress','Controlled','Accepted'] as RiskStatus[]).map((status) => { const n = risks.filter((risk) => risk.status === status).length; const pct = counts.total ? n / counts.total * 100 : 0; return <div className="rmProgressItem" key={status}><div><span>{{Open:'Terbuka','In Progress':'Dalam proses',Controlled:'Terkendali',Accepted:'Diterima'}[status]}</span><b>{n.toLocaleString('id-ID')} · {pct.toFixed(1).replace('.', ',')}%</b></div><div className="rmProgressTrack"><i className={'rmProgressBar ' + (status === 'Controlled' ? 'low' : status === 'Open' ? 'high' : 'moderate')} style={{width:pct+'%'}} /></div></div> })}</div>
            <p className="rmTiny">Jumlah kategori status dijumlahkan dari register yang sama dengan KPI di atas.</p>
          </LiquidGlass>
        </div>
        <div className="rmOverviewGrid">
          <LiquidGlass className="rmPanel"><div className="rmSectionHead"><div><span className="rmEyebrow">Profil risiko</span><h4>Peta risiko dan selera risiko</h4><p>Area Rendah/Sangat Rendah dapat diterima; level Sedang ke atas menjadi risiko utama yang perlu mitigasi.</p></div><button type="button" className="rmButton subtle" onClick={() => setTab('register')}>Lihat register</button></div>{renderMatrix()}</LiquidGlass>
          <LiquidGlass className="rmPanel"><div className="rmSectionHead"><div><span className="rmEyebrow">Pengendalian</span><h4>Status tindak pengendalian</h4><p>Ringkasan untuk membantu penentuan prioritas dan pemantauan.</p></div></div>
            <div className="rmProgressList">
              {[
                ['Perlu mitigasi', counts.needsMitigation, counts.total, 'moderate'],
                ['Tenggat terlewati', counts.overdue, counts.total, 'high'],
                ['Residual belum dinilai', Math.max(0, counts.total - counts.residualComplete), counts.total, 'low'],
              ].map(([label, value, total, band]) => <div className="rmProgressItem" key={String(label)}>
                <div><span>{label}</span><b>{Number(value).toLocaleString('id-ID')}</b></div><div className="rmProgressTrack"><i className={'rmProgressBar ' + band} style={{ width: (Number(total) ? Math.min(100, Number(value) / Number(total) * 100) : 0) + '%' }} /></div>
              </div>)}
            </div>
            <div className="rmCallout"><b>Aturan keputusan</b><p>Skor 1–9: area penerimaan risiko. Skor 10–25: risiko utama sesuai selera risiko Kepmenkes dan harus direncanakan mitigasinya.</p></div>
            <div className="rmMiniSummary"><div><b>{plans.filter(p => p.status.startsWith('pending_')).length}</b><span>Menunggu persetujuan</span></div><div><b>{plans.filter(p => p.status === 'in_progress').length}</b><span>Mitigasi berjalan</span></div><div><b>{links.length}</b><span>Konektor risiko</span></div></div>
            <button type="button" className="rmButton primary wide" onClick={() => {
              // Pilih risiko utama (Sedang ke atas) hanya pada ruangan yang sedang dibuka, bukan seluruh rumah sakit.
              const unitScope = unitFilter && unitFilter !== 'all' ? unitFilter : (currentRoom?.name || (risks[0] ? sourceUnitLabel(risks[0]) : ''))
              const picked = risks.filter(r => ['Sedang', 'Tinggi', 'Sangat Tinggi'].includes(r.risk_level) && sourceUnitLabel(r) === unitScope)
              setUnitFilter(unitScope); setSelectedRiskIds(picked.map(r => r.id)); setTab('register'); setPage(0)
              setMessage(`${picked.length} risiko utama di ${unitScope} terpilih. Hapus centang risiko yang tidak terkait, lalu klik “Rencanakan mitigasi gabungan”.`)
            }}>Siapkan mitigasi risiko utama (ruangan aktif)</button>
          </LiquidGlass>
        </div>
      </>}

      {!loading && !error.startsWith('Data Manajemen Risiko') && tab === 'register' && <>
        {!dataFirst && !registerListOpen && riskMap}
        {(dataFirst || registerListOpen) && <LiquidGlass className="rmPanel">
          <div className="rmListHead">
            {!dataFirst && <button type="button" className="rmBackLink" onClick={() => { setRegisterListOpen(false); setMatrixFilter(null) }}>← Peta risiko</button>}
            <div className="rmLevelChips" role="group" aria-label="Saring level risiko">
              {(['all', 'Sangat Tinggi', 'Tinggi', 'Sedang', 'Rendah', 'Sangat Rendah'] as const).map(lv => {
                const n = lv === 'all' ? levelBaseRisks.length : levelBaseRisks.filter(r => r.risk_level === lv).length
                if (lv !== 'all' && n === 0 && levelFilter !== lv) return null
                return <button key={lv} type="button" aria-pressed={levelFilter === lv} className={'rmLevelChip ' + (lv === 'all' ? 'all' : scoreBand(lv)) + (levelFilter === lv ? ' on' : '')} onClick={() => { setLevelFilter(lv); setPage(0) }}><i aria-hidden="true" />{lv === 'all' ? 'Semua' : lv}<span>{n.toLocaleString('id-ID')}</span></button>
              })}
            </div>
          </div>
          <div className={'rmFilterGrid rmFilterBar' + (filtersOpen ? ' open' : '')}>
            <button type="button" className="rmButton rmFilterToggle" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(v => !v)}>⚙ Filter{[levelFilter, categoryFilter, statusFilter].filter(v => v !== 'all').length ? ' (' + [levelFilter, categoryFilter, statusFilter].filter(v => v !== 'all').length + ')' : ''}</button>
            <label className="rmSearch">⌕ <input value={search} onChange={e => { setSearch(e.target.value); setPage(0); }} placeholder="Cari risiko, unit, atau penyebab…" /></label>
            <select aria-label="Ruangan atau kelompok sumber" value={unitFilter} disabled={scopedToUnit} onChange={e => { setUnitFilter(e.target.value); setPage(0); setSelectedRiskIds([]); }}><option value="">Pilih ruangan/kelompok sumber</option>{canManageAll && !lockRoomScope && <option value="all">Semua ruangan / unit · {risks.length.toLocaleString('id-ID')} risiko</option>}{sourceUnitOptions.map(renderSourceUnitOption)}</select>
            <select aria-label="Filter kategori" value={categoryFilter} onChange={e => { setCategoryFilter(e.target.value); setPage(0); }}><option value="all">Semua kategori</option>{Array.from(new Set([...CATEGORIES, ...risks.map(r => r.category)])).map(x => <option key={x}>{x}</option>)}</select>
            <select aria-label="Filter status" value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setPage(0); }}><option value="all">Semua status</option>{['Open', 'In Progress', 'Controlled', 'Accepted'].map(x => <option key={x}>{x}</option>)}</select>
            <div className="rmActions rmBarActions"><button type="button" className="rmButton subtle" onClick={exportCsv}>Ekspor CSV</button><button type="button" className="rmButton primary" onClick={openNewRisk} disabled={unitMissing}>＋ Tambah risiko</button></div>
          </div>
          {matrixFilter && <div className="rmSelectionBar"><div><b>Filter matriks aktif · P{matrixFilter.likelihood} × D{matrixFilter.impact}</b><span>Register hanya menampilkan risiko pada kombinasi ini.</span></div><button type="button" className="rmButton subtle" onClick={() => setMatrixFilter(null)}>Hapus filter matriks</button></div>}
          {selectedRiskIds.length > 0 && <div className="rmSelectionBar"><div><b>{selectedRiskIds.length} risiko dipilih</b><span>Satukan pengendalian jika penyebab, kontrol, atau proses saling terkait.</span></div><div className="rmBulkStatus"><select aria-label="Ubah status risiko terpilih" value={bulkStatus} onChange={e => setBulkStatus(e.target.value)}><option value="">Ubah status ke…</option>{['Open', 'In Progress', 'Controlled', 'Accepted'].map(x => <option key={x} value={x}>{x === 'Open' ? 'Open (belum ditangani)' : x === 'In Progress' ? 'In Progress (sedang ditangani)' : x === 'Controlled' ? 'Controlled (terkendali)' : 'Accepted (diterima)'}</option>)}</select><button type="button" className="rmButton" disabled={!bulkStatus || saving} onClick={reviewBulkStatus}>Tinjau perubahan</button></div><button type="button" className="rmButton primary" onClick={beginPlanForSelection}>Rencanakan mitigasi gabungan</button><button type="button" className="rmButton subtle" onClick={() => setSelectedRiskIds([])}>Batalkan pilihan</button></div>}
          <div className="continuumInspectorLayout" data-split={splitPreview||undefined}>
          <WorkspaceTableViewport label="Register dan pengendalian risiko" className="rmTableWrap"><table className="rmTable" data-ak-sort="off" data-ak-cards="off" data-arctic-risk-table={dataFirst || undefined}><thead><tr><th><input type="checkbox" aria-label="Pilih semua pada halaman" checked={pageRisks.length > 0 && pageRisks.every(r => selectedRiskIds.includes(r.id))} onChange={e => setSelectedRiskIds(current => e.target.checked ? Array.from(new Set([...current, ...pageRisks.map(r => r.id)])) : current.filter(id => !pageRisks.some(r => r.id === id)))} /></th>{sortHead('risk', 'Risiko')}{sortHead('unit', 'Unit')}{sortHead('score', 'Skor & level')}{sortHead('status', 'Status')}<th>Aksi</th></tr></thead>
              <tbody>{pageRisks.map(risk => <tr key={risk.id} data-risk-id={risk.id} className={selectedRiskId === risk.id ? 'selected' : ''}>
                <td><input type="checkbox" checked={selectedRiskIds.includes(risk.id)} aria-label={'Pilih risiko: ' + risk.risk_event} onChange={e => setSelectedRiskIds(current => e.target.checked ? [...current, risk.id] : current.filter(id => id !== risk.id))} /></td>
                <td><button type="button" className="rmRiskName" onClick={() => { closePreview(false);setSelectedRiskId(risk.id); setRegisterDetailExpanded(true); clearMessages(); }}><b>{risk.risk_event}</b><small title={risk.source_sheet ? 'Sumber: ' + risk.source_sheet + (risk.source_row_number ? ' baris ' + risk.source_row_number : '') : undefined}>{risk.category}{risk.is_priority ? <em className="rmPrio">Prioritas #{risk.priority_rank ?? '-'}</em> : null}</small></button></td>
                <td className="rmUnitCell">{risk.unit_name || '-'}</td><td><span className={'rmScoreLevel ' + scoreBand(risk.risk_level)}><b>{risk.risk_score}</b>{risk.risk_level || 'Belum dinilai'}</span></td><td>{renderStatus(risk.status)}</td>
                <td><div className="rmActions"><button type="button" className="rmIconButton rmRowDetail" data-arctic-risk-preview={dataFirst||undefined} aria-label={dataFirst?'Pratinjau '+risk.risk_code:'Lihat detail'} title={dataFirst?'Pratinjau baca-saja':'Lihat detail'} disabled={dataFirst&&!previewReady} onClick={event=>{if(dataFirst)showPreview(risk,event.currentTarget);else{setSelectedRiskId(risk.id);setRegisterDetailExpanded(v=>!v)}}}>{dataFirst?'Lihat':'Detail'}</button><button type="button" className="rmIconButton rmRowEdit" disabled={!canEditRisk(risk)} aria-label="Edit risiko" title={canEditRisk(risk) ? 'Edit risiko' : 'Hanya unit terkait atau role pengelola yang dapat mengubah'} onClick={() => {closePreview(false);openRiskEditor(risk)}}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg></button></div></td>
              </tr>)}
                {!pageRisks.length && <tr><td colSpan={6}><div className="rmEmptySmall">Tidak ada risiko yang sesuai filter. Ubah filter atau tambahkan risiko baru.</div></td></tr>}
              </tbody></table></WorkspaceTableViewport>
          {previewRow&&<ContinuumInspector title={previewRow.risk_event} subtitle={previewRow.risk_code+' · '+(previewRow.unit_name||'Unit belum tercatat')} split={splitPreview} canSplit={widePreview} onModeChange={setPreviewSplit} onClose={()=>closePreview()} onFullDetail={()=>{closePreview(false);setSelectedRiskId(previewRow.id);setRegisterDetailExpanded(true);clearMessages()}}>
            <section aria-label="Ikhtisar risiko"><h4>Ikhtisar</h4><dl className="continuumInspectorFacts"><dt>Status</dt><dd>{renderStatus(previewRow.status)}</dd><dt>Kategori</dt><dd>{previewRow.category||'Belum tercatat'}</dd><dt>Baseline</dt><dd>{previewRow.risk_score} · {previewRow.risk_level}</dd><dt>Residual</dt><dd>{previewRow.residual_score==null?'Belum dinilai':previewRow.residual_score+' · '+(previewRow.residual_level||'Level belum tercatat')}</dd><dt>Pemilik</dt><dd>{previewRow.owner_name||'Belum ditetapkan'}</dd><dt>Tenggat</dt><dd>{fmtDate(previewRow.due_date)}</dd></dl><h4>Pengendalian</h4><p>{previewRow.existing_controls||'Belum tercatat'}</p></section>
            <section aria-label="Sumber dan lineage"><h4>Sumber dan lineage</h4><dl className="continuumInspectorFacts"><dt>Data</dt><dd>aureka_risk.risk_register</dd><dt>Sumber entri</dt><dd>{previewRow.source_sheet||'Input AUREKA'}{previewRow.source_row_number?' · baris '+previewRow.source_row_number:''}</dd><dt>Skor workbook</dt><dd>{previewRow.source_risk_score??'Tidak tercatat'}{previewRow.source_risk_level?' · '+previewRow.source_risk_level:''}</dd><dt>Parameter baseline</dt><dd>P{previewRow.likelihood} · D{previewRow.impact}</dd><dt>Metode existing</dt><dd>Matriks Kepmenkes 5 × 5</dd><dt>Skor hasil cek matriks</dt><dd>{[1,2,3,4,5].includes(previewRow.likelihood)&&[1,2,3,4,5].includes(previewRow.impact)?riskScore(previewRow.likelihood,previewRow.impact):'Parameter belum valid'}</dd><dt>Terakhir diubah</dt><dd>{fmtDate(previewRow.updated_at)}</dd></dl><p>Nilai tersimpan tidak diubah. Tanggal perubahan bukan riwayat versi lengkap.</p></section>
            <section aria-label="Relasi risiko tercatat"><h4>Relasi tercatat dalam hasil filter</h4>{(()=>{const relations=resolveVisibleRiskRelations(filteredRisks,links,previewRow.id);return relations.length?<ul className="continuumInspectorLinks">{relations.map(({edge,other,direction})=><li key={edge.id}><button type="button" className="rmButton subtle" onClick={()=>setPreviewRisk(current=>current?{...current,id:other.id}:null)}>{other.risk_event}</button><small>{direction==='outgoing'?'Ke risiko terkait':'Dari risiko terkait'} · {RELATION_TYPES.find(x=>x.value===edge.relationship_type)?.label||edge.relationship_type}</small></li>)}</ul>:<p>Tidak ada relasi yang dapat ditampilkan pada hasil filter ini.</p>})()}</section>
            <section aria-label="Riwayat perubahan status mitigasi" data-risk-status-history><h4>Riwayat perubahan status mitigasi</h4>{(()=>{const history=resolveRiskStatusHistory(previewRow.id,filteredRisks.map(row=>row.id),plans,planRisks,events,plan=>!scopedToUnit||plan.owner_room_id===initialRoomId);return history.length?<ol className="continuumInspectorLinks">{history.map(({event,plan})=><li key={event.id}><strong>{plan.plan_code} · {plan.title}</strong><small>{fmtDate(event.created_at)} · {event.action}</small><p>{PLAN_STATUS[event.from_status]||event.from_status||'Belum tercatat'} → {PLAN_STATUS[event.to_status]||event.to_status||'Belum tercatat'}</p></li>)}</ol>:<p>Belum ada perubahan status mitigasi yang dapat ditampilkan pada cakupan ini.</p>})()}<small>Sumber: event workflow existing. Hanya perbandingan status yang tercatat; bukan snapshot lengkap atau pemulihan versi.</small></section>
          </ContinuumInspector>}
          </div>
          <div className="rmTableFooter"><span>Menampilkan {gridPage.start}–{gridPage.end} dari {filteredRisks.length.toLocaleString('id-ID')} risiko</span>{dataFirst && <label className="rmArcticGridControls">Baris per halaman <select aria-label="Baris per halaman register risiko" value={arcticPageSize} onChange={e => { setArcticPageSize(normalizeGridPageSize(Number(e.target.value))); setPage(0) }}>{GRID_PAGE_SIZES.map(size => <option key={size} value={size}>{size}</option>)}</select></label>}{dataFirst&&<RiskReviewSkill key={riskScopeKey} rows={filteredRisks} scope={(unitFilter==='all'?'Semua unit yang tersedia':unitFilter||'Unit belum dipilih')+' · level '+levelFilter+' · kategori '+categoryFilter+' · status '+statusFilter+(search.trim()?' · pencarian aktif':'')+(matrixFilter?' · matriks P'+matrixFilter.likelihood+' D'+matrixFilter.impact:'')} scopeKey={JSON.stringify([riskScopeKey,unitFilter,levelFilter,categoryFilter,statusFilter,search,matrixFilter])} refreshedAt={reviewSnapshot?.scope===riskScopeKey?reviewSnapshot.at:null} ready={Boolean(reviewSnapshot?.scope===riskScopeKey&&!loading&&!unitMissing&&!saving)} onRefresh={()=>void loadData()} score={riskScore} level={levelFor}/>}<div className="rmActions"><button type="button" className="rmButton subtle" disabled={page === 0} onClick={() => setPage(v => Math.max(0, v - 1))}>← Sebelumnya</button><span className="rmPage">Halaman {page + 1} / {pageCount}</span><button type="button" className="rmButton subtle" disabled={page + 1 >= pageCount} onClick={() => setPage(v => Math.min(pageCount - 1, v + 1))}>Berikutnya →</button></div></div>
        </LiquidGlass>}

        {dataFirst && <details className="arcticDomainSummary" id="risk-register-map" open={registerMapOpen} onToggle={event => setRegisterMapOpen(event.currentTarget.open)}>
          <summary>Peta risiko dan ringkasan</summary>
          {riskMap}
        </details>}

        {bulkReview && <AurekaModal
          open
          title="Tinjau perubahan status risiko"
          subtitle={bulkReview.rows.length + ' risiko akan diubah ke ' + bulkReview.status + '.'}
          closeDisabled={saving}
          closeOnBackdrop={false}
          onClose={() => setBulkReview(null)}
          footer={<>
            <button type="button" className="akBtn akBtnGhost" data-dialog-autofocus disabled={saving} onClick={() => setBulkReview(null)}>Batal</button>
            <button type="button" className="akBtn akBtnPrimary" disabled={saving} onClick={() => void applyBulkStatus()}>{saving ? 'Menyimpan…' : 'Konfirmasi perubahan'}</button>
          </>}
        >
          {bulkReview.skipped > 0 && <p>{bulkReview.skipped} pilihan di luar hasil filter, berstatus sama, atau tidak dapat diedit.</p>}
          <ul>{bulkReview.rows.map(row => <li key={row.id}>
            <strong>{row.risk_event}</strong> · {row.unit_name || 'Unit tidak tercatat'} · {row.status} → {bulkReview.status}
          </li>)}</ul>
        </AurekaModal>}

        {riskEditorOpen && <RmModal label={editingRiskId ? "Edit risiko" : "Risiko baru"} error={error}><LiquidGlass className={'rmPanel rmEditor rmStep' + riskStep}>
          <div className="rmSectionHead"><div><span className="rmEyebrow">{editingRiskId ? 'PEMUTAKHIRAN DATA' : 'IDENTIFIKASI RISIKO'}</span><h4>{editingRiskId ? 'Edit risiko' : 'Risiko baru'}</h4></div><button type="button" className="rmButton subtle" onClick={() => { setRiskEditorOpen(false); clearMessages(); }}><span aria-hidden="true">✕</span> Tutup</button></div>
          <ol className="rmSteps" aria-label="Langkah pengisian">
            {['Risiko', 'Penilaian', 'PIC & evaluasi'].map((t, i) => <li key={t} className={riskStep === i + 1 ? 'on' : riskStep > i + 1 ? 'done' : ''}><button type="button" onClick={() => setRiskStep(i + 1)} aria-current={riskStep === i + 1 ? 'step' : undefined}><span>{i + 1}</span>{t}</button></li>)}
          </ol>
          <div className="rmStepBody" data-step="1">
          <div className="rmFormGrid">
            <label>Unit kerja <select value={riskForm.unit_id} disabled={(!canManageAll || lockRoomScope) && initialRoomId != null} onChange={e => setRiskForm(f => ({ ...f, unit_id: e.target.value }))}><option value="">Pilih unit</option>{unitOptions.map(r => <option value={String(r.id)} key={r.id}>{r.name}</option>)}</select></label>
            <label>Kategori risiko <select value={riskForm.category} onChange={e => setRiskForm(f => ({ ...f, category: e.target.value }))}>{Array.from(new Set(CATEGORIES)).map(c => <option key={c}>{c}</option>)}</select></label>
            <label>Sasaran organisasi / proses <input value={riskForm.objective} onChange={e => setRiskForm(f => ({ ...f, objective: e.target.value }))} placeholder="Sasaran yang dapat terdampak" /></label>
            <label className="full">Pernyataan kejadian risiko <textarea rows={2} value={riskForm.risk_event} onChange={e => setRiskForm(f => ({ ...f, risk_event: e.target.value }))} placeholder="Peristiwa yang berpotensi menghambat sasaran…" /></label>
            <label className="full">Penyebab / faktor kontributor <textarea rows={2} value={riskForm.causes} onChange={e => setRiskForm(f => ({ ...f, causes: e.target.value }))} placeholder="Akar penyebab, kondisi, atau faktor pemicu" /></label>
            <label className="full">Dampak terhadap sasaran / pelayanan <textarea rows={2} value={riskForm.impacts} onChange={e => setRiskForm(f => ({ ...f, impacts: e.target.value }))} placeholder="Dampak klinis, operasional, finansial, legal, reputasi, atau pencapaian sasaran" /></label>
            <label className="full">Pengendalian yang sudah berjalan <textarea rows={2} value={riskForm.existing_controls} onChange={e => setRiskForm(f => ({ ...f, existing_controls: e.target.value }))} placeholder="Pengendalian aktual, bukan rencana yang belum dilaksanakan" /></label>
          </div>
          </div>
          <div className="rmStepBody" data-step="2">
          <div className="rmSubhead"><b>Analisis baseline · matriks Kepmenkes 5 × 5</b><span>Skor dibaca dari tabel matriks Kepmenkes, bukan sekadar kemungkinan × dampak.</span></div>
          <div className="rmFormGrid three">
            <label>Level kemungkinan <select value={riskForm.likelihood} onChange={e => setRiskForm(f => ({ ...f, likelihood: e.target.value }))}>{[1,2,3,4,5].map(n => <option value={String(n)} key={n}>{n} · {LIKELIHOOD_LABELS[n - 1]}</option>)}</select></label>
            <label>Level dampak <select value={riskForm.impact} onChange={e => setRiskForm(f => ({ ...f, impact: e.target.value }))}>{[1,2,3,4,5].map(n => <option value={String(n)} key={n}>{n} · {IMPACT_LABELS[n - 1]}</option>)}</select></label>
            <div className="rmScorePreview"><span>Skor baseline</span><strong>{riskScore(Number(riskForm.likelihood), Number(riskForm.impact))}</strong>{renderRiskBadge(levelFor(riskScore(Number(riskForm.likelihood), Number(riskForm.impact))))}</div>
          </div>
          </div>
          <div className="rmStepBody" data-step="3">
          <div className="rmSubhead"><b>Penanggung jawab dan pemantauan</b><span>Penanggung jawab harus individu/jabatan yang dapat menindaklanjuti risiko.</span></div>
          <div className="rmFormGrid three">
            <label>Pemilik risiko / PIC <input value={riskForm.owner_name} onChange={e => setRiskForm(f => ({ ...f, owner_name: e.target.value }))} placeholder="Nama atau jabatan" /></label>
            <label>Tenggat mitigasi <input type="date" value={riskForm.due_date} onChange={e => setRiskForm(f => ({ ...f, due_date: e.target.value }))} /></label>
            <label>Status risiko <select value={riskForm.status} onChange={e => setRiskForm(f => ({ ...f, status: e.target.value as RiskStatus }))}>{['Open', 'In Progress', 'Controlled', 'Accepted'].map(s => <option key={s}>{s}</option>)}</select></label>
          </div>
          <div className="rmSubhead"><b>Evaluasi risiko residual</b><span>Diisi setelah tindakan pengendalian berjalan dan efektivitasnya dievaluasi.</span></div>
          <div className="rmFormGrid three">
            <label>Residual kemungkinan <select value={riskForm.residual_likelihood} onChange={e => setRiskForm(f => ({ ...f, residual_likelihood: e.target.value }))}><option value="">Belum dinilai</option>{[1,2,3,4,5].map(n => <option key={n} value={String(n)}>{n} · {LIKELIHOOD_LABELS[n - 1]}</option>)}</select></label>
            <label>Residual dampak <select value={riskForm.residual_impact} onChange={e => setRiskForm(f => ({ ...f, residual_impact: e.target.value }))}><option value="">Belum dinilai</option>{[1,2,3,4,5].map(n => <option key={n} value={String(n)}>{n} · {IMPACT_LABELS[n - 1]}</option>)}</select></label>
            <div className="rmScorePreview"><span>Skor residual</span><strong>{riskForm.residual_likelihood && riskForm.residual_impact ? riskScore(Number(riskForm.residual_likelihood), Number(riskForm.residual_impact)) : '-'}</strong>{riskForm.residual_likelihood && riskForm.residual_impact ? renderRiskBadge(levelFor(riskScore(Number(riskForm.residual_likelihood), Number(riskForm.residual_impact)))) : <span className="rmMuted">Belum dinilai</span>}</div>
          </div>
          </div>
          <div className="rmFormFooter"><div className="rmFormNote">Peringkat Sedang ke atas berada di luar area penerimaan risiko dan membutuhkan keputusan mitigasi.</div><div className="rmActions"><button type="button" className="rmButton subtle rmStepPrev" onClick={() => setRiskStep(v => Math.max(1, v - 1))}>← Kembali</button><button type="button" className="rmButton subtle rmCancelBtn" onClick={() => { setRiskEditorOpen(false); clearMessages(); }}>Batal</button><button type="button" className="rmButton primary rmStepNext" onClick={() => setRiskStep(v => Math.min(3, v + 1))}>Lanjut →</button><button type="button" className="rmButton primary rmSaveBtn" disabled={saving} onClick={saveRisk}>{saving ? 'Menyimpan…' : 'Simpan risk register'}</button></div></div>
        </LiquidGlass></RmModal>}

        {!riskEditorOpen && !fmeaEditorOpen && activeRisk && registerDetailExpanded && <RmModal label="Detail risiko" error={error}><LiquidGlass className="rmPanel rmDetailModal">
          <div className="rmSectionHead"><div><span className="rmEyebrow">Detail risiko terpilih</span><h4>{activeRisk.risk_event}</h4><p>{activeRisk.unit_name} · diperbarui {fmtDate(activeRisk.updated_at)}</p></div><div className="rmActions"><button type="button" className="rmButton subtle" onClick={() => setRegisterDetailExpanded(false)}>Tutup</button><button type="button" className="rmButton primary" disabled={!canEditRisk(activeRisk)} onClick={() => openRiskEditor(activeRisk)}>Edit detail</button></div></div>
          <div className="rmDetailGrid">
            <div><span>Kategori</span><b>{activeRisk.category}</b></div><div><span>Baseline</span><b>{activeRisk.likelihood} × {activeRisk.impact} · {activeRisk.risk_score}</b>{renderRiskBadge(activeRisk.risk_level)}</div><div><span>Skor sumber workbook</span><b>{activeRisk.source_risk_score ?? '-'}{activeRisk.source_risk_level ? ' · ' + activeRisk.source_risk_level : ''}</b></div><div><span>Sumber data</span><b>{activeRisk.source_sheet || 'Input AUREKA'}{activeRisk.source_row_number ? ' · baris ' + activeRisk.source_row_number : ''}{activeRisk.source_record_no ? ' · record ' + activeRisk.source_record_no : ''}</b></div><div><span>Residual</span><b>{activeRisk.residual_score == null ? 'Belum dinilai' : activeRisk.residual_score + ' · ' + activeRisk.residual_level}</b>{activeRisk.residual_level ? renderRiskBadge(activeRisk.residual_level) : null}</div><div><span>Pemilik risiko</span><b>{activeRisk.owner_name || 'Belum ditetapkan'}</b></div>
            <div className="wide"><span>Sasaran</span><p>{activeRisk.objective || 'Belum diuraikan'}</p></div><div className="wide"><span>Penyebab</span><p>{activeRisk.causes || 'Belum diuraikan'}</p></div><div className="wide"><span>Dampak</span><p>{activeRisk.impacts || 'Belum diuraikan'}</p></div><div className="wide"><span>Pengendalian saat ini</span><p>{activeRisk.existing_controls || 'Belum diuraikan'}</p></div>
          </div>
          {activeLinks.length > 0 && <div className="rmRelated"><b>Terhubung dengan {activeLinks.length} relasi</b>{activeLinks.map(link => { const other = risks.find(r => r.id === (link.source_risk_id === activeRisk.id ? link.target_risk_id : link.source_risk_id)); return <button type="button" key={link.id} onClick={() => { if (other) setSelectedRiskId(other.id); }}><span>{RELATION_TYPES.find(x => x.value === link.relationship_type)?.label || link.relationship_type}</span><b>{other?.risk_event || 'Risiko terkait'}</b></button> })}</div>}
          {["ADMIN","PMKP"].includes(roleCode)&&<><SourceLinkedActionsPanel key={activeRisk.id} sourceKind="risk" sourceId={activeRisk.id}/><RiskControlEffectivenessPanel key={"control-"+activeRisk.id} riskId={activeRisk.id}/></>}
          <div className="rmActions rmBottomActions"><button type="button" className="rmButton subtle" onClick={() => openFmea()}>＋ Tambahkan FMEA</button><button type="button" className="rmButton subtle" onClick={() => { setLinkForm(f => ({ ...f, source: activeRisk.id })); setTab('connections'); }}>Hubungkan risiko</button><button type="button" className="rmButton subtle" onClick={() => { setSelectedRiskIds(current => current.includes(activeRisk.id) ? current : [...current, activeRisk.id]); setTab('mitigation'); setPlanFormOpen(true); }}>Masukkan ke RTP gabungan</button><button type="button" className="rmButton danger" disabled={!canDeleteRisk(activeRisk)} title={hasRiskReferences(activeRisk.id) ? 'Tidak dapat dihapus karena masih menjadi referensi FMEA atau rencana mitigasi.' : 'Hapus risiko yang belum memiliki referensi FMEA atau RTP.'} onClick={() => setPendingAction({ kind: 'delete-risk', id: activeRisk.id })}>Hapus</button></div>
        </LiquidGlass></RmModal>}
        {pendingAction?.kind === 'delete-risk' && <RmModal label="Konfirmasi"><div className="rmInlineConfirm rmConfirmCard"><div><b>Konfirmasi penghapusan risiko</b><p>Penghapusan akan ditolak apabila risiko memiliki referensi FMEA atau rencana mitigasi. Pertimbangkan mengubah status menjadi Controlled/Accepted agar jejak audit tetap terjaga.</p></div><div className="rmActions"><button type="button" className="rmButton subtle" onClick={() => setPendingAction(null)}>Batal</button><button type="button" className="rmButton danger" disabled={saving} onClick={() => void deleteRisk(pendingAction.id)}>Lanjutkan penghapusan</button></div></div></RmModal>}
      </>}

      {!loading && !error.startsWith('Data Manajemen Risiko') && tab === 'mitigation' && <>
        <div className="rmKpis compact"><LiquidGlass className="rmKpi"><span>Rencana RTP</span><strong>{plans.length}</strong><small>Termasuk draft dan rencana berjalan</small></LiquidGlass><LiquidGlass className="rmKpi"><span>Menunggu persetujuan</span><strong>{plans.filter(p => p.status.startsWith('pending_')).length}</strong><small>Kabid → Direktur → Dewan Pengawas</small></LiquidGlass><LiquidGlass className="rmKpi"><span>Dalam pelaksanaan</span><strong>{plans.filter(p => p.status === 'in_progress').length}</strong><small>Rencana disetujui dan dikerjakan</small></LiquidGlass><LiquidGlass className="rmKpi"><span>Lewat tenggat</span><strong>{plans.filter(p => p.target_date && new Date(p.target_date + 'T23:59:59') < new Date() && !['closed'].includes(p.status)).length}</strong><small>Perlu eskalasi atau penyesuaian</small></LiquidGlass></div>
        <LiquidGlass className="rmPanel rmBlueprintVisuals" style={{padding:14}}>
          <div className="rmSectionHead"><div><span className="rmEyebrow">Monitoring triwulanan</span><h4>Distribusi status dan target waktu RTP</h4><p>Overdue merupakan bagian dari rencana yang belum selesai, bukan kategori status tambahan.</p></div></div>
          <div className="rmOverviewGrid">
            <div className="rmProgressList">{(['draft','pending_kabid','pending_director','pending_board','approved','in_progress','evaluated','closed'] as const).map(status=>{const count=plans.filter(plan=>plan.status===status).length;const share=plans.length?count/plans.length*100:0;return <div className="rmProgressItem" key={status}><div><span>{PLAN_STATUS[status]||status}</span><b>{count}</b></div><div className="rmProgressTrack"><i className="rmProgressBar moderate" style={{width:share+'%'}}/></div></div>})}</div>
            <div className="rmProgressList">{([1,2,3,4] as const).map(q=>{const count=plans.filter(plan=>{if(!plan.target_date)return false;const month=Number(plan.target_date.slice(5,7));return Math.ceil(month/3)===q}).length;const share=plans.length?count/plans.length*100:0;return <div className="rmProgressItem" key={q}><div><span>Triwulan {q}</span><b>{count} target</b></div><div className="rmProgressTrack"><i className="rmProgressBar low" style={{width:share+'%'}}/></div></div>})}</div>
          </div>
          <p className="rmTiny">Dihitung dari {plans.length} RTP dalam cakupan akun. Triwulan diambil dari bulan target selesai; rencana tanpa tanggal target tidak dihitung per triwulan.</p>
        </LiquidGlass>
        <LiquidGlass className="rmPanel"><div className="rmSectionHead"><div><span className="rmEyebrow">Mitigasi terintegrasi</span><h4>Rencana Tindak Pengendalian</h4></div><div className="rmActions"><button type="button" className="rmButton subtle" onClick={() => setTab('register')}>Pilih risiko</button><button type="button" className="rmButton primary" onClick={beginPlanForSelection}>＋ Rencana gabungan</button></div></div>
          {planFormOpen && <RmModal label="Penyusunan RTP" error={error}><div className="rmPlanComposer rmPanel">
            <div className="rmSectionHead"><div><span className="rmEyebrow">Penyusunan RTP</span><h4>Rencana mitigasi untuk {selectedRiskIds.length} risiko</h4><p>Rencana lintas unit sebaiknya menyebutkan koordinator utama dan kontribusi tiap unit yang terlibat.</p></div><button type="button" className="rmButton subtle" onClick={() => setPlanFormOpen(false)}>Tutup formulir</button></div>
            {selectedForPlan.length > 25 && <div className="rmNotice" role="status"><span>Terlalu banyak risiko</span><p>{selectedForPlan.length.toLocaleString('id-ID')} risiko dipilih. RTP gabungan sebaiknya hanya mencakup risiko yang benar-benar berbagi penyebab, kontrol, atau proses yang sama (umumnya di bawah 20). Kembali ke Risk Register untuk mempersempit pilihan.</p></div>}
            <div className="rmSelectedHead">
              <b>{selectedForPlan.length.toLocaleString('id-ID')} risiko dalam rencana</b>
              {selectedForPlan.length > 12 && <button type="button" className="rmButton subtle" onClick={() => setShowAllSelected(v => !v)}>{showAllSelected ? 'Ringkas daftar' : `Tampilkan semua (${selectedForPlan.length.toLocaleString('id-ID')})`}</button>}
            </div>
            <div className={showAllSelected ? 'rmSelectedRisks expanded' : 'rmSelectedRisks'}>
              {(showAllSelected ? selectedForPlan : selectedForPlan.slice(0, 12)).map(r => <span key={r.id} title={r.risk_event}>{r.unit_name}<button type="button" aria-label={`Keluarkan risiko ${r.risk_event}`} onClick={() => setSelectedRiskIds(ids => ids.filter(x => x !== r.id))}>×</button></span>)}
              {!showAllSelected && selectedForPlan.length > 12 && <button type="button" className="rmSelectedMore" onClick={() => setShowAllSelected(true)}>+{(selectedForPlan.length - 12).toLocaleString('id-ID')} lainnya</button>}
            </div>
            <div className="rmFormGrid">
              <label>Nama / judul rencana <input value={planForm.title} onChange={e => setPlanForm(f => ({ ...f, title: e.target.value }))} placeholder="Contoh: penguatan pelaporan hasil kritis" /></label>
              <label>Koordinator / PIC utama <input value={planForm.owner_name} onChange={e => setPlanForm(f => ({ ...f, owner_name: e.target.value }))} placeholder="Nama atau jabatan" /></label>
              <label className="full">Sasaran mitigasi <textarea rows={2} value={planForm.objective} onChange={e => setPlanForm(f => ({ ...f, objective: e.target.value }))} placeholder="Perubahan hasil yang hendak dicapai" /></label>
              <label className="full">Aktivitas pengendalian / rencana tindakan <textarea rows={3} value={planForm.action_plan} onChange={e => setPlanForm(f => ({ ...f, action_plan: e.target.value }))} placeholder="Tindakan spesifik, penanggung jawab pelaksana, mekanisme monitoring, dan titik verifikasi…" /></label>
              <label className="full">Indikator hasil / bukti implementasi <textarea rows={2} value={planForm.expected_output} onChange={e => setPlanForm(f => ({ ...f, expected_output: e.target.value }))} placeholder="Bukti yang dapat diverifikasi, ukuran keberhasilan, atau indikator proses/hasil" /></label>
            </div>
            <div className="rmFormGrid three">
              <label>Target waktu <input type="date" value={planForm.target_date} onChange={e => setPlanForm(f => ({ ...f, target_date: e.target.value }))} /></label>
              <label>Target residual kemungkinan <select value={planForm.target_likelihood} onChange={e => setPlanForm(f => ({ ...f, target_likelihood: e.target.value }))}>{[1,2,3,4,5].map(n => <option value={String(n)} key={n}>{n} · {LIKELIHOOD_LABELS[n - 1]}</option>)}</select></label>
              <label>Target residual dampak <select value={planForm.target_impact} onChange={e => setPlanForm(f => ({ ...f, target_impact: e.target.value }))}>{[1,2,3,4,5].map(n => <option value={String(n)} key={n}>{n} · {IMPACT_LABELS[n - 1]}</option>)}</select></label>
            </div>
            <div className="rmCallout"><b>Target hasil</b><p>Target residual yang dipilih menghasilkan skor {riskScore(Number(planForm.target_likelihood), Number(planForm.target_impact))} ({levelFor(riskScore(Number(planForm.target_likelihood), Number(planForm.target_impact)))}). Untuk risiko utama, target penerimaan sebaiknya didukung bukti efektivitas pengendalian dan pertimbangan pimpinan.</p></div>
            <div className="rmFormFooter"><span className="rmFormNote">Draft belum dikirim untuk persetujuan. Periksa cakupan lintas unit sebelum menyimpan.</span><div className="rmActions"><button type="button" className="rmButton subtle" onClick={() => setPlanFormOpen(false)}>Batal</button><button type="button" className="rmButton primary" disabled={saving} onClick={() => void createPlan()}>{saving ? 'Menyimpan…' : 'Simpan draft RTP'}</button></div></div>
          </div></RmModal>}
          <div className="rmPlanGrid">
            {plans.map(plan => <button type="button" key={plan.id} className={'rmPlanCard' + (selectedPlanId === plan.id ? ' selected' : '')} onClick={() => { setSelectedPlanId(plan.id); setPlanDetailOpen(true); setDecisionNote(''); clearMessages(); }}>
              <div className="rmPlanTop"><span className="rmEyebrow">{plan.plan_code}</span><span className={'rmWorkflowPill ' + plan.status}>{PLAN_STATUS[plan.status] || plan.status}</span></div><b>{plan.title}</b><p>{plan.action_plan}</p><div className="rmPlanMeta"><span>{planRisks.filter(r => r.plan_id === plan.id).length} risiko terhubung</span><span>Target {fmtDate(plan.target_date)}</span></div>
            </button>)}
            {!plans.length && <div className="rmEmptySmall">Belum ada rencana mitigasi. Pilih beberapa risiko dari register, lalu susun rencana gabungan.</div>}
          </div>
        </LiquidGlass>
        {activePlan && planDetailOpen && <RmModal label="Detail rencana" error={error}><LiquidGlass className="rmPanel rmDetailModal">
          <div className="rmSectionHead"><div><span className="rmEyebrow">{activePlan.plan_code} · Persetujuan</span><h4>{activePlan.title}</h4><p>{activePlan.objective || 'Sasaran mitigasi belum dicantumkan.'}</p></div><div className="rmActions"><span className={'rmWorkflowPill ' + activePlan.status}>{PLAN_STATUS[activePlan.status] || activePlan.status}</span><button type="button" className="rmButton subtle" onClick={() => setPlanDetailOpen(false)}>Tutup</button></div></div>
          <div className="rmApprovalRail">
            {[['pending_kabid', 'Kepala Bidang'], ['pending_director', 'Direktur'], ['pending_board', 'Dewan Pengawas']].map(([stage, label], i) => {
              const sequence = ['pending_kabid', 'pending_director', 'pending_board', 'approved', 'in_progress', 'evaluated', 'closed']
              const currentIndex = sequence.indexOf(activePlan.status)
              const stepIndex = i
              const completed = activePlan.status === 'approved' || activePlan.status === 'in_progress' || activePlan.status === 'evaluated' || activePlan.status === 'closed' || currentIndex > stepIndex
              const current = activePlan.status === stage
              return <div className={'rmApprovalStep' + (completed ? ' completed' : '') + (current ? ' current' : '')} key={stage}><span>{completed ? '✓' : String(i + 1).padStart(2, '0')}</span><b>{label}</b><small>{completed ? 'Disetujui' : current ? 'Menunggu tindakan' : 'Tahap berikutnya'}</small></div>
            })}
          </div>
          <div className="rmPlanFacts"><div><span>Koordinator</span><b>{activePlan.owner_name || 'Belum ditetapkan'}</b></div><div><span>Tenggat</span><b>{fmtDate(activePlan.target_date)}</b></div><div><span>Risiko tercakup</span><b>{activePlanRisks.length}</b></div><div><span>Penilaian residual aktual</span><b>{activePlanRisks.filter(x => x.risk?.residual_score != null).length} / {activePlanRisks.length}</b></div></div>
          <div className="rmSectionHead compactHead"><div><h4>Risiko dalam rencana</h4></div></div>
          <WorkspaceTableViewport label="Register dan pengendalian risiko · 2" className="rmTableWrap"><table className="rmTable"><thead><tr><th>Peristiwa risiko</th><th>Unit</th><th>Baseline</th><th>Target residual</th><th>Residual aktual</th></tr></thead><tbody>
            {activePlanRisks.map(x => <tr key={x.id}><td><button className="rmTextLink" type="button" onClick={() => { if (x.risk) { setSelectedRiskId(x.risk.id); setTab('register'); setRegisterDetailExpanded(true); } }}>{x.risk?.risk_event}</button></td><td>{x.risk?.unit_name}</td><td>{x.risk?.risk_score} · {x.risk?.risk_level}</td><td>{x.target_likelihood && x.target_impact ? riskScore(x.target_likelihood, x.target_impact) + ' · ' + levelFor(riskScore(x.target_likelihood, x.target_impact)) : 'Belum ditetapkan'}</td><td>{x.risk?.residual_score == null ? 'Belum dinilai' : x.risk.residual_score + ' · ' + x.risk.residual_level}</td></tr>)}
          </tbody></table></WorkspaceTableViewport>
          {["ADMIN","PMKP"].includes(roleCode)&&<SourceLinkedActionsPanel key={activePlan.id} sourceKind="mitigation" sourceId={activePlan.id}/>}
          <div className="rmWorkflowActions">
            <label className="full">Catatan / alasan tindakan <textarea rows={2} value={decisionNote} onChange={e => setDecisionNote(e.target.value)} placeholder="Wajib diisi untuk mengembalikan atau mencatat hasil evaluasi…" /></label>
            <div className="rmActions wrap">
              {canSubmitPlan(activePlan) && <button type="button" className="rmButton primary" disabled={saving} onClick={() => void transitionPlan(activePlan, 'submit')}>Kirim ke tahap berikutnya</button>}
              {mayApprove(activePlan) && <button type="button" className="rmButton primary" disabled={saving} onClick={() => void transitionPlan(activePlan, 'approve')}>Setujui & teruskan</button>}
              {mayReturn(activePlan) && <button type="button" className="rmButton subtle" disabled={saving} onClick={() => void transitionPlan(activePlan, 'return')}>Kembalikan untuk revisi</button>}
              {mayStartPlan(activePlan) && <button type="button" className="rmButton primary" disabled={saving} onClick={() => void transitionPlan(activePlan, 'start')}>Mulai pelaksanaan</button>}
              {mayEvaluatePlan(activePlan) && <button type="button" className="rmButton primary" disabled={saving} onClick={() => void transitionPlan(activePlan, 'evaluate')}>Catat evaluasi</button>}
              {mayClosePlan(activePlan) && <button type="button" className="rmButton primary" disabled={saving || activePlanRisks.some(x => !x.risk || x.risk.residual_score == null || x.risk.residual_score >= 10)} onClick={() => void transitionPlan(activePlan, 'close')}>Tutup rencana</button>}
              {saving && <span className="rmMuted">Menyimpan perubahan…</span>}
            </div>
          </div>
          <div className="rmHistory"><b>Riwayat keputusan</b>{activeEvents.length ? activeEvents.map(e => <div className="rmHistoryRow" key={e.id}><i></i><div><b>{PLAN_STATUS[e.to_status] || e.to_status}</b><p>{e.note || 'Tidak ada catatan'} · {e.actor_name || 'Pengguna'} · {fmtDate(e.created_at)}</p></div></div>) : <p className="rmMuted">Belum ada riwayat keputusan.</p>}</div>
        </LiquidGlass></RmModal>}
      </>}

      {!loading && !error.startsWith('Data Manajemen Risiko') && tab === 'connections' && <>
        <LiquidGlass className="rmPanel">
          <div className="rmLinkComposer rmLinkCompact">
            <div className="rmFormGrid">
              <label>Ruangan / kelompok risiko utama <select aria-label="Unit risiko utama" value={unitFilter} disabled={scopedToUnit} onChange={e => { setUnitFilter(e.target.value); setSelectedRiskIds([]); setLinkForm(f => ({ ...f, source: '', target: '', description: '' })); }}><option value="">Pilih ruangan/kelompok sumber</option>{canManageAll && !lockRoomScope && <option value="all">Semua ruangan / unit</option>}{sourceUnitOptions.map(renderSourceUnitOption)}</select></label>
              <label>Risiko utama · Sangat Tinggi <select value={linkForm.source} onChange={e => setLinkForm(f => ({ ...f, source: e.target.value, target: f.target === e.target.value ? '' : f.target, description: '' }))}><option value="">Pilih risiko utama</option>{primaryRisksInUnit.map(renderRiskOption)}</select></label>
              <label>Risiko terkait <select value={linkForm.target} onChange={e => setLinkForm(f => ({ ...f, target: e.target.value }))}><option value="">Pilih target dari seluruh register</option>{risks.filter(r => !connectorPrimary || r.id !== connectorPrimary.id).map(renderRiskOption)}</select></label>
              <label>Jenis hubungan <select value={linkForm.type} onChange={e => setLinkForm(f => ({ ...f, type: e.target.value }))}>{RELATION_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
              <label className="rmLinkDesc">Dasar / penjelasan relasi <input value={linkForm.description} onChange={e => setLinkForm(f => ({ ...f, description: e.target.value }))} placeholder="Tinjau bukti relasi atau gunakan salah satu kandidat berikut" /></label>
              <button type="button" className="rmButton primary rmLinkGo" disabled={saving || !connectorPrimary || !linkForm.target} onClick={() => void addLink()}>＋ Aktifkan konektor</button>
            </div>
          </div>
          {connectorPrimary ? <div className="rmSelectionBar">
            <div><b>Risiko utama · {connectorPrimary.risk_level}</b><span>{connectorPrimary.risk_event} · {connectorPrimary.unit_name} · sumber {connectorPrimary.source_sheet || 'Input AUREKA'}{connectorPrimary.source_row_number ? ' baris ' + connectorPrimary.source_row_number : ''}</span></div>
            <button type="button" className="rmButton primary" disabled={relatedRiskIds.length < 2} onClick={prepareIntegratedPlan}>Siapkan RTP gabungan ({relatedRiskIds.length} risiko)</button>
          </div> : <div className="rmEmptySmall">Tidak ada risiko Sangat Tinggi pada kelompok sumber ini. Pilih kelompok lain atau periksa nilai risiko pada register.</div>}
          <div className="rmSectionHead compactHead"><div><h4>Kandidat konektor yang disarankan{connectorPrimary && connectorSuggestions.length ? ' · ' + connectorSuggestions.length : ''}</h4></div></div>
          <div className="rmGraphList rmSuggestList">{connectorPrimary && (showAllSuggestions ? connectorSuggestions : connectorSuggestions.slice(0, 5)).map(suggestion => {
            const relationshipLabel = RELATION_TYPES.find(type => type.value === suggestion.recommendedType)?.label || suggestion.recommendedType
            const generatedDescription = 'Usulan kecocokan teks ' + suggestion.score + '%; bidang yang cocok: ' + suggestion.evidence.join(', ') + '; kata kunci: ' + suggestion.matchWords.join(', ') + '. Verifikasi hubungan proses sebelum mengaktifkan.'
            return <div className="rmGraphLink" key={suggestion.risk.id}>
              <button type="button" className="rmGraphNode" onClick={() => setLinkForm(f => ({ ...f, target: suggestion.risk.id, type: suggestion.recommendedType, description: generatedDescription }))}>
                <span>{suggestion.risk.unit_name}</span><b>{suggestion.risk.risk_event}</b><small>{suggestion.risk.source_sheet ? 'Sumber ' + suggestion.risk.source_sheet + (suggestion.risk.source_row_number ? ' · baris ' + suggestion.risk.source_row_number : '') : 'Record AUREKA'} · {suggestion.risk.risk_level}</small>
              </button>
              <div className="rmConnector"><span>Cocok {suggestion.score}% · {relationshipLabel}</span><i>→</i><small title={suggestion.evidence.join(', ') + ' · Kata kunci: ' + suggestion.matchWords.join(', ')}>Kata kunci: {suggestion.matchWords.join(', ')}</small></div>
              <button type="button" className="rmButton subtle" onClick={() => { setLinkForm(f => ({ ...f, target: suggestion.risk.id, type: suggestion.recommendedType, description: generatedDescription })); setMessage('Kandidat dimasukkan ke form. Verifikasi jenis dan dasar hubungan, lalu aktifkan konektor.'); }}>Gunakan kandidat</button>
            </div>
          })}{connectorPrimary && connectorSuggestions.length > 5 && <button type="button" className="rmButton subtle rmShowMore" onClick={() => setShowAllSuggestions(v => !v)}>{showAllSuggestions ? 'Tampilkan 5 teratas' : 'Tampilkan semua ' + connectorSuggestions.length + ' kandidat'}</button>}{connectorPrimary && !connectorSuggestions.length && <div className="rmEmptySmall">Belum ada kandidat yang melewati ambang kecocokan teks. Hal ini tidak membuktikan tidak ada hubungan; tinjau record manual atau tambah kata kunci yang relevan.</div>}</div>
          <RiskNetworkGraph links={visibleLinks} risks={risks}/>
          <div className="rmSectionHead compactHead"><div><h4>Detail konektor aktif pada ruangan ini</h4></div></div>
          <div className="rmGraphList">{visibleLinks.map(link => {
            const a = risks.find(r => r.id === link.source_risk_id), b = risks.find(r => r.id === link.target_risk_id)
            return <div className="rmGraphLink" key={link.id}>
              <button type="button" className="rmGraphNode" onClick={() => { if (a) { setUnitFilter(sourceUnitLabel(a)); setSelectedRiskId(a.id); setTab('register'); setRegisterDetailExpanded(true); } }}><span>{a?.unit_name || 'Risiko sumber'}</span><b>{a?.risk_event || 'Tidak ditemukan'}</b><small>{a?.unit_name} · Sangat Tinggi</small></button>
              <div className="rmConnector"><span>{RELATION_TYPES.find(t => t.value === link.relationship_type)?.label || link.relationship_type}</span><i>⟷</i><small>{link.description || 'Relasi belum dijelaskan'}</small></div>
              <button type="button" className="rmGraphNode" onClick={() => { if (b) { setUnitFilter(sourceUnitLabel(b)); setSelectedRiskId(b.id); setTab('register'); setRegisterDetailExpanded(true); } }}><span>{b?.unit_name || 'Risiko terkait'}</span><b>{b?.risk_event || 'Tidak ditemukan'}</b><small>{b?.unit_name} · {b?.risk_level}</small></button>
              <button type="button" className="rmIconButton dangerText" aria-label="Hapus konektor" onClick={() => setPendingAction({ kind: 'delete-link', id: link.id })}>Hapus</button>
            </div>
          })}{!visibleLinks.length && <div className="rmEmptySmall">Belum ada konektor aktif pada kelompok sumber ini. Pilih kandidat, verifikasi dasarnya, lalu aktifkan konektor.</div>}</div>
          {pendingAction?.kind === 'delete-link' && <RmModal label="Konfirmasi"><div className="rmInlineConfirm rmConfirmCard"><div><b>Konfirmasi penghapusan konektor</b><p>Data risiko tetap dipertahankan; hanya relasi yang dihapus.</p></div><div className="rmActions"><button type="button" className="rmButton subtle" onClick={() => setPendingAction(null)}>Batal</button><button type="button" className="rmButton danger" disabled={saving} onClick={() => void deleteLink(pendingAction.id)}>Hapus konektor</button></div></div></RmModal>}
        </LiquidGlass>
      </>}

      {!loading && !error.startsWith('Data Manajemen Risiko') && tab === 'profile' && (() => {
        const rows = filteredRisks
        const levels: RiskLevel[] = ['Sangat Tinggi', 'Tinggi', 'Sedang', 'Rendah', 'Sangat Rendah']
        const byCategory = Array.from(rows.reduce((m, r) => { const k = r.category || 'Tanpa kategori'; const e = m.get(k) || { n: 0, sum: 0, high: 0, residual: 0 }; e.n++; e.sum += r.risk_score; if (r.risk_level === 'Sangat Tinggi' || r.risk_level === 'Tinggi') e.high++; if (r.residual_score != null) e.residual++; m.set(k, e); return m }, new Map<string, { n: number; sum: number; high: number; residual: number }>())).sort((a, b) => b[1].n - a[1].n)
        const moved = rows.filter(r => r.residual_score != null)
        const down = moved.filter(r => (r.residual_score as number) < r.risk_score).length
        return <section className="rmPanel rmProfile" aria-label="Profil risiko">
          <div className="rmSectionHead"><div><span className="rmEyebrow">Profil Risiko</span><h3>Gambaran risiko unit terpilih</h3><p>Distribusi level, kategori, dan perubahan skor baseline ke residual. Baca-saja; data bersumber dari Risk Register.</p></div></div>
          <div className="rmKpis">
            <div className="rmKpi"><span>Total risiko</span><strong>{rows.length.toLocaleString('id-ID')}</strong></div>
            <div className="rmKpi"><span>Rerata skor baseline</span><strong>{rows.length ? (rows.reduce((a, r) => a + r.risk_score, 0) / rows.length).toFixed(1).replace('.', ',') : '-'}</strong></div>
            <div className="rmKpi"><span>Sudah dinilai residual</span><strong>{moved.length.toLocaleString('id-ID')}</strong></div>
            <div className="rmKpi"><span>Skor turun setelah kontrol</span><strong>{down.toLocaleString('id-ID')}</strong></div>
          </div>
          <div className="rmProfileLevels">{levels.map(lv => { const n = rows.filter(r => r.risk_level === lv).length; return <div key={lv} className="rmProfileLevel"><span>{renderRiskBadge(lv)}</span><div className="rmProfileBar"><i style={{ width: rows.length ? (n / rows.length * 100) + '%' : '0%' }} /></div><b>{n}</b></div> })}</div>
          <div className="rmProfileVisualGrid">
            <section className="rmProfileVisual">
              <div className="rmSectionHead compactHead"><div><span className="rmEyebrow">Taksonomi risiko</span><h4>Distribusi kategori</h4><p>Jumlah risiko pada setiap kategori dalam Register Risiko.</p></div></div>
              {byCategory.length ? byCategory.slice(0,13).map(([category,entry])=><div className="rmCategoryBar" key={category}><div><span>{category}</span><b>{entry.n.toLocaleString('id-ID')} · {rows.length?(entry.n/rows.length*100).toFixed(1).replace('.',','):'0,0'}%</b></div><i><em style={{width:(rows.length?entry.n/rows.length*100:0)+'%'}}/></i></div>) : <div className="rmEmptySmall">Belum ada data kategori pada filter ini.</div>}
              <p className="rmTiny">Dihitung dari {rows.length.toLocaleString('id-ID')} risiko dalam cakupan filter. Kategori ditampilkan sesuai nilai master yang tersimpan.</p>
            </section>
            <section className="rmProfileVisual">
              <div className="rmSectionHead compactHead"><div><span className="rmEyebrow">Efek pengendalian</span><h4>Perbandingan skor inheren dan residual</h4><p>Rata-rata dihitung dari risiko yang sudah memiliki skor residual.</p></div></div>
              <div className="rmResidualCompare">
                <div><span>Rerata skor inheren · seluruh risiko</span><b>{rows.length?(rows.reduce((sum,x)=>sum+x.risk_score,0)/rows.length).toFixed(1).replace('.',','):'-'}</b></div>
                <div><span>Rerata skor residual · telah dinilai</span><b>{moved.length?(moved.reduce((sum,x)=>sum+(x.residual_score||0),0)/moved.length).toFixed(1).replace('.',','):'-'}</b></div>
              </div>
              <div className="rmResidualMeta"><span>Skor residual dinilai: <b>{moved.length}</b> dari {rows.length}</span><span>Skor menurun: <b>{down}</b> risiko</span></div>
              <p className="rmTiny">Perbandingan ini bersifat deskriptif; bukan bukti kausal efektivitas kontrol. Interpretasi perlu mempertimbangkan perubahan paparan dan validitas penilaian residual.</p>
            </section>
          </div>
          <WorkspaceTableViewport label="Profil risiko per kategori" className="rmTableWrap"><table className="rmTable"><thead><tr><th>Kategori</th><th>Jumlah</th><th>Rerata skor</th><th>Tinggi / Sangat Tinggi</th><th>Residual dinilai</th></tr></thead><tbody>
            {byCategory.length ? byCategory.map(([k, e]) => <tr key={k}><td>{k}</td><td>{e.n}</td><td>{(e.sum / e.n).toFixed(1).replace('.', ',')}</td><td>{e.high}</td><td>{e.residual} dari {e.n}</td></tr>) : <tr><td colSpan={5}><div className="rmEmptySmall">Belum ada risiko pada filter ini.</div></td></tr>}
          </tbody></table></WorkspaceTableViewport>
          <WorkspaceTableViewport label="Perubahan skor risiko" className="rmTableWrap"><table className="rmTable"><thead><tr><th>Peristiwa risiko</th><th>Unit</th><th>Pemilik</th><th>Baseline</th><th>Residual</th><th>Perubahan</th><th>Status</th></tr></thead><tbody>
            {rows.length ? [...rows].sort((a, b) => b.risk_score - a.risk_score).slice(0, 100).map(r => <tr key={r.id}><td>{r.risk_event}</td><td>{r.unit_name || '-'}</td><td>{r.owner_name || '-'}</td><td>{r.risk_score}</td><td>{r.residual_score ?? '-'}</td><td>{r.residual_score == null ? 'Belum dinilai' : r.residual_score < r.risk_score ? `Turun ${r.risk_score - r.residual_score}` : r.residual_score > r.risk_score ? `Naik ${r.residual_score - r.risk_score}` : 'Tetap'}</td><td>{renderStatus(r.status)}</td></tr>) : <tr><td colSpan={7}><div className="rmEmptySmall">Belum ada risiko pada filter ini.</div></td></tr>}
          </tbody></table></WorkspaceTableViewport>
        </section>
      })()}

      {!loading && !error.startsWith('Data Manajemen Risiko') && tab === 'evaluation' && (() => {
        const relevant = plans.filter(p => ['in_progress', 'evaluated', 'closed'].includes(p.status))
        const rowsOf = (p: PlanRow) => planRisks.filter(pr => pr.plan_id === p.id).map(pr => ({ pr, risk: risks.find(r => r.id === pr.risk_id) })).filter((x): x is { pr: PlanRiskRow; risk: RiskRow } => Boolean(x.risk))
        const verdict = (risk: RiskRow, pr: PlanRiskRow, p: PlanRow) => {
          const tl = pr.target_likelihood ?? p.target_likelihood, ti = pr.target_impact ?? p.target_impact
          const target = tl && ti ? riskScore(tl, ti) : null
          if (risk.residual_score == null) return { target, label: 'Menunggu penilaian residual', cls: 'pending' }
          if (target == null) return { target, label: risk.residual_score < risk.risk_score ? 'Skor turun' : 'Belum turun', cls: risk.residual_score < risk.risk_score ? 'ok' : 'no' }
          return risk.residual_score <= target ? { target, label: 'Target tercapai', cls: 'ok' } : { target, label: 'Belum mencapai target', cls: 'no' }
        }
        const all = relevant.flatMap(p => rowsOf(p).map(x => verdict(x.risk, x.pr, p)))
        return <section className="rmPanel rmEvaluation" aria-label="Evaluasi keberhasilan tindak pengendalian">
          <div className="rmSectionHead"><div><span className="rmEyebrow">Evaluasi Keberhasilan</span><h3>Efektivitas tindak pengendalian</h3><p>Membandingkan skor residual terbaru dengan target RTP setelah pelaksanaan. Status selesai saja tidak dianggap efektif tanpa penilaian residual.</p></div></div>
          <div className="rmKpis">
            <div className="rmKpi"><span>RTP berjalan / dievaluasi</span><strong>{relevant.length.toLocaleString('id-ID')}</strong></div>
            <div className="rmKpi"><span>Risiko target tercapai</span><strong>{all.filter(v => v.cls === 'ok').length.toLocaleString('id-ID')}</strong></div>
            <div className="rmKpi"><span>Belum mencapai target</span><strong>{all.filter(v => v.cls === 'no').length.toLocaleString('id-ID')}</strong></div>
            <div className="rmKpi"><span>Menunggu penilaian</span><strong>{all.filter(v => v.cls === 'pending').length.toLocaleString('id-ID')}</strong></div>
          </div>
          <div className="rmProgressList" style={{padding:'12px 0'}}>
            {(['ok','no','pending'] as const).map(cls=>{const count=all.filter(item=>item.cls===cls).length;const share=all.length?count/all.length*100:0;const label=cls==='ok'?'Target tercapai':cls==='no'?'Belum mencapai target':'Menunggu penilaian residual';return <div className="rmProgressItem" key={cls}><div><span>{label}</span><b>{count} · {share.toFixed(1).replace('.',',')}%</b></div><div className="rmProgressTrack"><i className={'rmProgressBar '+(cls==='ok'?'low':cls==='no'?'high':'moderate')} style={{width:share+'%'}}/></div></div>})}
          </div>
          <p className="rmTiny">Dihitung dari {all.length} risiko yang tertaut pada RTP berjalan/dievaluasi/ditutup. Status target tercapai mensyaratkan residual aktual ≤ target residual; jika target tidak ditetapkan, penurunan skor saja tidak disamakan dengan pencapaian target.</p>
          <WorkspaceTableViewport label="Evaluasi keberhasilan RTP" className="rmTableWrap"><table className="rmTable"><thead><tr><th>RTP</th><th>Status RTP</th><th>Risiko</th><th>Baseline</th><th>Target</th><th>Residual</th><th>Hasil</th></tr></thead><tbody>
            {relevant.length ? relevant.flatMap(p => { const items = rowsOf(p); return items.length ? items.map(({ pr, risk }) => { const v = verdict(risk, pr, p); return <tr key={pr.id}><td><b>{p.plan_code || p.title}</b><small className="rmCellSmall">{p.title}</small></td><td>{PLAN_STATUS[p.status] || p.status}</td><td>{risk.risk_event}</td><td>{risk.risk_score}</td><td>{v.target ?? '-'}</td><td>{risk.residual_score ?? '-'}</td><td><span className={'rmEvalVerdict ' + v.cls}>{v.label}</span></td></tr> }) : [<tr key={p.id}><td><b>{p.plan_code || p.title}</b></td><td>{PLAN_STATUS[p.status] || p.status}</td><td colSpan={5}>Belum ada risiko tertaut</td></tr>] }) : <tr><td colSpan={7}><div className="rmEmptySmall">Belum ada RTP yang sedang berjalan atau sudah dievaluasi.</div></td></tr>}
          </tbody></table></WorkspaceTableViewport>
        </section>
      })()}

      {!loading && !error.startsWith('Data Manajemen Risiko') && tab === 'fmea-overview' && <LiquidGlass className="rmPanel">
        <div className="rmSectionHead"><h4>Status analisis dan mitigasi</h4></div>
        <div className="rmKpis">
          <LiquidGlass className="rmKpi"><span>Analisis FMEA</span><strong>{fmeas.length}</strong></LiquidGlass>
          <LiquidGlass className="rmKpi"><span>FMEA prioritas tinggi</span><strong>{fmeas.filter(item => item.priority === 'Tinggi').length}</strong></LiquidGlass>
          <LiquidGlass className="rmKpi"><span>Rencana tindak pengendalian</span><strong>{plans.length}</strong></LiquidGlass>
          <LiquidGlass className="rmKpi"><span>Mitigasi berjalan</span><strong>{plans.filter(item => item.status === 'in_progress').length}</strong></LiquidGlass>
        </div>
        <div className="rmActions"><button type="button" className="rmButton primary" onClick={() => setTab('fmea')}>Lihat FMEA Preventif</button></div>
      </LiquidGlass>}

      {!loading && !error.startsWith('Data Manajemen Risiko') && tab === 'fmea' && <>
        <div className="rmNotice" role="note"><span>FMEA PROAKTIF / PREVENTIF</span><p>Gunakan FMEA sebelum proses baru atau perubahan proses diterapkan. Analisis ini bukan metode investigasi pascainsiden; insiden/near miss ditangani melalui menu Keselamatan Pasien dengan investigasi RCA2. Skala S/O/D 1–5 dan ambang RPN ≥30 atau S ≥4 yang tampil adalah konfigurasi aplikasi saat ini, bukan batas universal IHI. Versi instrumen dan ambang final harus mengikuti instrumen yang disahkan rumah sakit.</p></div>
        <div className="rmKpis compact"><LiquidGlass className="rmKpi"><span>Analisis FMEA</span><strong>{fmeas.length}</strong><small>Modus kegagalan terdaftar</small></LiquidGlass><LiquidGlass className="rmKpi"><span>Ambang prioritas aplikasi saat ini</span><strong>{fmeas.filter(f => f.rpn >= 30 || f.severity >= 4).length}</strong><small>Prioritas penanganan tinggi</small></LiquidGlass><LiquidGlass className="rmKpi"><span>RPN maksimum</span><strong>{fmeas.length ? Math.max(...fmeas.map(f => f.rpn)) : '-'}</strong><small>Skor S × O × D</small></LiquidGlass><LiquidGlass className="rmKpi"><span>Target tindakan belum lewat</span><strong>{fmeas.filter(f => f.target_date && new Date(f.target_date + 'T23:59:59') < new Date() && f.status !== 'Closed').length}</strong><small>Perlu tindak lanjut pemilik</small></LiquidGlass></div>
        <LiquidGlass className="rmPanel rmBlueprintVisuals">
          <div className="rmSectionHead"><div><span className="rmEyebrow">Prioritas analisis</span><h4>Distribusi status dan prioritas FMEA</h4><p>RPN dihitung dengan S × O × D pada skema FMEA yang digunakan; tidak disamakan dengan skor risk register.</p></div></div>
          <div className="rmOverviewGrid">
            <div className="rmProgressList">{(['Open','In Progress','Evaluated','Closed'] as const).map(status=>{const count=fmeas.filter(row=>row.status===status).length;const share=fmeas.length?count/fmeas.length*100:0;return <div className="rmProgressItem" key={status}><div><span>{{Open:'Terbuka','In Progress':'Dalam proses',Evaluated:'Dievaluasi',Closed:'Ditutup'}[status]}</span><b>{count} · {share.toFixed(1).replace('.',',')}%</b></div><div className="rmProgressTrack"><i className="rmProgressBar moderate" style={{width:share+'%'}}/></div></div>})}</div>
            <div className="rmProgressList">{(['Tinggi','Sedang','Rendah'] as const).map(priority=>{const count=fmeas.filter(row=>row.priority===priority).length;const share=fmeas.length?count/fmeas.length*100:0;return <div className="rmProgressItem" key={priority}><div><span>Prioritas {priority}</span><b>{count} · {share.toFixed(1).replace('.',',')}%</b></div><div className="rmProgressTrack"><i className={'rmProgressBar '+(priority==='Tinggi'?'high':priority==='Sedang'?'moderate':'low')} style={{width:share+'%'}}/></div></div>})}</div>
          </div>
          <p className="rmTiny">Dihitung dari {fmeas.length} analisis FMEA pada cakupan akun. Prioritas ditentukan dari skor keparahan (S), kemungkinan (O), dan deteksi (D).</p>
        </LiquidGlass>
        <LiquidGlass className="rmPanel"><div className="rmSectionHead"><div><span className="rmEyebrow">Analisis modus kegagalan</span><h4>FMEA Preventif</h4></div><button type="button" className="rmButton primary" onClick={() => openFmea()}>＋ Analisis FMEA</button></div>
          <WorkspaceTableViewport label="Register dan pengendalian risiko · 3" className="rmTableWrap"><table className="rmTable"><thead><tr><th>Kode FMEA</th><th>Unit / Proses</th><th>Modus kegagalan</th><th>S–O–D</th><th>RPN</th><th>Prioritas</th><th>Status</th><th>Aksi</th></tr></thead><tbody>{fmeas.map(f => <tr key={f.id}><td><b>{f.fmea_code}</b></td><td>{f.unit_name}<small className="rmCellSmall">{f.process_name}</small></td><td><b>{f.failure_mode}</b><small className="rmCellSmall">{f.risk_register_id ? risks.find(r => r.id === f.risk_register_id)?.risk_event || 'Risiko tertaut' : 'Belum ditautkan ke register'}</small></td><td>{f.severity}–{f.occurrence}–{f.detection}</td><td><strong className="rmScore">{f.rpn}</strong></td><td><span className={'rmBadge ' + (f.priority === 'Tinggi' ? 'very-high' : f.priority === 'Sedang' ? 'moderate' : 'low')}>{f.priority}</span></td><td>{renderStatus(f.status)}</td><td><button type="button" className="rmIconButton" onClick={() => openFmea(f)} disabled={!canManageAll && !risks.some(r => r.id === f.risk_register_id && canEditRisk(r))} aria-label="Edit FMEA">✎ Edit</button></td></tr>)}{!fmeas.length && <tr><td colSpan={8}><div className="rmEmptySmall">Belum ada analisis FMEA. Tambahkan analisis dan tautkan ke risk register bila relevan.</div></td></tr>}</tbody></table></WorkspaceTableViewport>
        </LiquidGlass>
        {fmeaEditorOpen && <RmModal label="Analisis FMEA" error={error}><LiquidGlass className="rmPanel rmEditor"><div className="rmSectionHead"><div><span className="rmEyebrow">FMEA Preventif</span><h4>{editingFmeaId ? 'Edit analisis FMEA' : 'Analisis FMEA baru'}</h4></div><button type="button" className="rmButton subtle" onClick={() => setFmeaEditorOpen(false)}><span aria-hidden="true">✕</span> Tutup</button></div>
          {["ADMIN","PMKP"].includes(roleCode)&&activeFmea&&<SourceLinkedActionsPanel sourceKind="fmea" sourceId={activeFmea.id}/>}
          <div className="rmFormGrid">
            <label>Hubungkan ke risiko <select value={String(fmeaForm.risk_register_id || '')} onChange={e => { const risk = risks.find(r => r.id === e.target.value); setFmeaForm(f => ({ ...f, risk_register_id: e.target.value || null, unit_name: risk?.unit_name || f.unit_name })); }}><option value="">Tidak ditautkan</option>{risks.map(renderRiskOption)}</select></label>
            <label>Unit kerja <select value={String(fmeaForm.unit_name || '')} onChange={e => setFmeaForm(f => ({ ...f, unit_name: e.target.value }))}>{unitOptions.map(r => <option key={r.id}>{r.name}</option>)}</select></label>
            <label>Nama proses <input value={String(fmeaForm.process_name || '')} onChange={e => setFmeaForm(f => ({ ...f, process_name: e.target.value }))} /></label>
            <label>Penanggung jawab <input value={String(fmeaForm.owner_name || '')} onChange={e => setFmeaForm(f => ({ ...f, owner_name: e.target.value }))} /></label>
            <label className="full">Modus kegagalan <textarea rows={2} value={String(fmeaForm.failure_mode || '')} onChange={e => setFmeaForm(f => ({ ...f, failure_mode: e.target.value }))} /></label>
            <label className="full">Dampak / efek kegagalan <textarea rows={2} value={String(fmeaForm.failure_effect || '')} onChange={e => setFmeaForm(f => ({ ...f, failure_effect: e.target.value }))} /></label>
            <label className="full">Penyebab potensial <textarea rows={2} value={String(fmeaForm.causes || '')} onChange={e => setFmeaForm(f => ({ ...f, causes: e.target.value }))} /></label>
            <label className="full">Kontrol yang sudah ada <textarea rows={2} value={String(fmeaForm.existing_controls || '')} onChange={e => setFmeaForm(f => ({ ...f, existing_controls: e.target.value }))} /></label>
          </div>
          <div className="rmFormGrid three">
            {[
              ['severity', 'Severity (S)'], ['occurrence', 'Occurrence (O)'], ['detection', 'Detection (D)'],
            ].map(([key, label]) => <label key={key}>{label}<select value={String((fmeaForm as any)[key] || 1)} onChange={e => setFmeaForm(f => ({ ...f, [key]: Number(e.target.value) }))}>{[1,2,3,4,5].map(n => <option key={n} value={n}>{n}</option>)}</select></label>)}
            <div className="rmScorePreview"><span>RPN · S × O × D</span><strong>{Number(fmeaForm.severity || 1) * Number(fmeaForm.occurrence || 1) * Number(fmeaForm.detection || 1)}</strong><span className={'rmBadge ' + (fmeaPriority(Number(fmeaForm.severity || 1), Number(fmeaForm.severity || 1) * Number(fmeaForm.occurrence || 1) * Number(fmeaForm.detection || 1)) === 'Tinggi' ? 'very-high' : fmeaPriority(Number(fmeaForm.severity || 1), Number(fmeaForm.severity || 1) * Number(fmeaForm.occurrence || 1) * Number(fmeaForm.detection || 1)) === 'Sedang' ? 'moderate' : 'low')}>{fmeaPriority(Number(fmeaForm.severity || 1), Number(fmeaForm.severity || 1) * Number(fmeaForm.occurrence || 1) * Number(fmeaForm.detection || 1))}</span></div>
            <label className="full">Rencana tindakan / redesign proses <textarea rows={3} value={String(fmeaForm.action_plan || '')} onChange={e => setFmeaForm(f => ({ ...f, action_plan: e.target.value }))} /></label>
            <label>Target waktu <input type="date" value={String(fmeaForm.target_date || '')} onChange={e => setFmeaForm(f => ({ ...f, target_date: e.target.value }))} /></label>
            <label>Status tindakan <select value={String(fmeaForm.status || 'Open')} onChange={e => setFmeaForm(f => ({ ...f, status: e.target.value }))}>{['Open', 'In Progress', 'Evaluated', 'Closed'].map(s => <option key={s}>{s}</option>)}</select></label>
          </div>
          <div className="rmFormFooter"><span className="rmFormNote">Ambang RPN / Severity adalah setelan aplikasi, bukan standar universal. Cocokkan skala dan versinya dengan instrumen FMEA rumah sakit sebelum dijadikan kebijakan. Investigasi pascainsiden menggunakan RCA2 pada modul Keselamatan Pasien.</span><div className="rmActions"><button type="button" className="rmButton subtle" onClick={() => setFmeaEditorOpen(false)}>Batal</button><button type="button" className="rmButton primary" disabled={saving} onClick={() => void saveFmea()}>{saving ? 'Menyimpan…' : 'Simpan FMEA'}</button></div></div>
          {pendingAction?.kind === 'delete-fmea' && <RmModal label="Konfirmasi"><div className="rmInlineConfirm rmConfirmCard"><b>Hapus FMEA terpilih?</b><div className="rmActions"><button type="button" className="rmButton subtle" onClick={() => setPendingAction(null)}>Batal</button><button type="button" className="rmButton danger" onClick={async () => { if (!pendingAction) return; const result = await db.from('fmea_analyses').delete().eq('id', pendingAction.id); if (result.error) setError(toUserFacingError(result.error, { fallback: 'FMEA belum dapat dihapus. Periksa hak akses dan coba kembali.' })); else { setMessage('FMEA dihapus.'); setPendingAction(null); await loadData(); } }}>Hapus</button></div></div></RmModal>}
        </LiquidGlass></RmModal>}
      </>}

      
    </div>
  )
}
