'use client'
import AggregateReportStudio from '@/components/workspace/AggregateReportStudio'

import WorkspaceTableViewport from '@/components/workspace/WorkspaceTableViewport'

import WorkspaceModuleHeader from '@/components/workspace/WorkspaceModuleHeader'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {readAllPages} from '@/lib/aureka/pagination'
import {normalizeStaffSearch} from '@/lib/aureka/staff-picker-search'
import { aurekaSupabase } from '@/lib/aureka/supabase'
import { toUserFacingError } from '@/lib/ui/error-feedback'
import { useAccessibleDialog } from '@/components/layout/useAccessibleDialog'
import { aurekaConfirm } from '@/components/ui/aurekaConfirm'
import StaffCrossModuleProfilePanel from '@/components/StaffCrossModuleProfilePanel'

const q = () => aurekaSupabase.schema('aureka_quality')

type Staff = {
  id: string
  employee_code: string
  display_name: string
  normalized_name: string
  name_prefix: string
  credentials: string
  profession_group: string
  position_title: string
  source_unit: string
  staff_group: string
  source_sheet: string
  source_year: number | null
  directory_status: 'available' | 'needs_review' | 'inactive'
  review_note: string
  updated_at: string
}

type StaffDraft = Pick<Staff,
  'display_name' | 'normalized_name' | 'name_prefix' | 'credentials' |
  'profession_group' | 'position_title' | 'source_unit' |
  'directory_status' | 'review_note'
>

const statusLabel: Record<Staff['directory_status'], string> = {
  available: 'Siap ditugaskan',
  needs_review: 'Perlu verifikasi',
  inactive: 'Nonaktif',
}

function parseCsv(input: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]
    if (ch === '"') {
      if (quoted && input[i + 1] === '"') { field += '"'; i++ }
      else quoted = !quoted
    } else if (ch === ',' && !quoted) {
      row.push(field); field = ''
    } else if ((ch === '\n' || ch === '\r') && !quoted) {
      if (ch === '\r' && input[i + 1] === '\n') i++
      row.push(field); field = ''
      if (row.some((cell) => cell.trim())) rows.push(row)
      row = []
    } else field += ch
  }
  if(quoted)throw new Error('CSV memiliki tanda kutip yang belum ditutup.')
  row.push(field)
  if (row.some((cell) => cell.trim())) rows.push(row)
  return rows
}

const requiredFields = [
  'staff_id', 'employee_code', 'display_name', 'normalized_name',
  'name_prefix', 'credentials', 'profession_group', 'position_title',
  'source_unit', 'staff_group', 'source_sheet', 'source_year',
  'directory_status', 'review_note',
] as const

export default function StaffDirectoryWorkspace({dataFirst=false}:{dataFirst?:boolean}={}) {
  const [rows, setRows] = useState<Staff[]>([])
  const [search, setSearch] = useState('')
  useEffect(() => { const receive = (event: Event) => { const detail = (event as CustomEvent<{ query?: string }>).detail; setSearch(String(detail?.query ?? '')) }; window.addEventListener('aureka:workspace-search', receive); return () => window.removeEventListener('aureka:workspace-search', receive) }, [])
  const [statusFilter, setStatusFilter] = useState('all')
  const [groupFilter, setGroupFilter] = useState('all')
  const [busy, setBusy] = useState(false)
  const writeInFlight = useRef(false)
  const [loading, setLoading] = useState(true)
  const [reportSnapshot,setReportSnapshot]=useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    const text = error || message
    if (!text || typeof window === 'undefined') return
    const type = error || /gagal|belum|tidak dapat|periksa|wajib|kesalahan/i.test(text) ? 'error' : /berhasil|tersimpan|dikirim|dihapus|diperbarui/i.test(text) ? 'success' : 'info'
    window.dispatchEvent(new CustomEvent('aureka:notification', { detail: { message: text, type, module: 'Direktori Tenaga' } }))
  }, [message, error])
  const [editingStaff, setEditingStaff] = useState<Staff | null>(null)
  const [profileStaff, setProfileStaff] = useState<Staff | null>(null)
  const [draft, setDraft] = useState<StaffDraft | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [shown, setShown] = useState(120)
  const [listOpen, setListOpen] = useState(false)
  useEffect(()=>{setListOpen(dataFirst)},[dataFirst])

  const pendingLoad = useRef<AbortController | null>(null)
  const load = useCallback(async () => {
    pendingLoad.current?.abort()
    const controller = new AbortController()
    pendingLoad.current = controller
    setError('')
    setLoading(true);setReportSnapshot('')
    try {
      const data=await readAllPages<Staff>((from,to)=>q().from('staff_directory')
        .select('id,employee_code,display_name,normalized_name,name_prefix,credentials,profession_group,position_title,source_unit,staff_group,source_sheet,source_year,directory_status,review_note,updated_at')
        .order('display_name', { ascending: true })
        .order('id').range(from,to)
        .abortSignal(controller.signal))
      if (controller.signal.aborted) return
      setRows((data || []) as Staff[]);setReportSnapshot(new Date().toISOString())
    } catch (cause) {
      if (controller.signal.aborted) return
      setRows([])
      setEditingStaff(null)
      setProfileStaff(null)
      setDraft(null)
      setError('Gagal memuat master tenaga kerja: ' + toUserFacingError(cause, { fallback: 'Periksa koneksi lalu coba lagi. Jika berulang, hubungi admin AUREKA.' }))
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }, [])

  useEffect(() => {
    try { sessionStorage.removeItem('aureka-staff-dir') } catch { /* Storage tidak tersedia. */ }
    void load()
    return () => pendingLoad.current?.abort()
  }, [load])
  useEffect(() => { setShown(120) }, [search, statusFilter, groupFilter])

  const groups = useMemo(() => [...new Set(rows.map((row) => row.profession_group).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id')), [rows])
  const filtered = useMemo(() => {
    const terms=normalizeStaffSearch(search).split(' ').filter(Boolean)
    return rows.filter((row) => {
      if (statusFilter !== 'all' && row.directory_status !== statusFilter) return false
      if (groupFilter !== 'all' && row.profession_group !== groupFilter) return false
      const haystack=normalizeStaffSearch([row.employee_code,row.display_name,row.normalized_name,row.profession_group,row.position_title,row.source_unit,row.staff_group].join(' '))
      return terms.every(term=>haystack.includes(term))
    })
  }, [rows, search, statusFilter, groupFilter])

  const duplicateNames=useMemo(()=>{const counts=new Map<string,number>();for(const row of rows){const key=normalizeStaffSearch(row.normalized_name);if(key)counts.set(key,(counts.get(key)||0)+1)}return new Set([...counts].filter(([,n])=>n>1).map(([key])=>key))},[rows])
  const [duplicatesOnly,setDuplicatesOnly]=useState(false)
  const visible=useMemo(()=>duplicatesOnly?filtered.filter(row=>duplicateNames.has(normalizeStaffSearch(row.normalized_name))):filtered,[filtered,duplicateNames,duplicatesOnly])
  const availableCount = rows.filter((row) => row.directory_status === 'available').length
  const reviewCount = rows.filter((row) => row.directory_status === 'needs_review').length
  const inactiveCount = rows.filter((row) => row.directory_status === 'inactive').length

  const professionDistribution = groups.map((group) => ({ label: group, count: rows.filter((row) => row.profession_group === group).length }))
    .sort((a, b) => b.count - a.count).slice(0, 6)
  const professionMax = Math.max(1, ...professionDistribution.map((item) => item.count))

  const beginEdit = (staff: Staff) => {
    setEditingStaff(staff)
    setDraft({
      display_name: staff.display_name,
      normalized_name: staff.normalized_name,
      name_prefix: staff.name_prefix,
      credentials: staff.credentials,
      profession_group: staff.profession_group,
      position_title: staff.position_title,
      source_unit: staff.source_unit,
      directory_status: staff.directory_status,
      review_note: staff.review_note,
    })
    setError('')
    setMessage('')
  }

  const closeEdit = async () => {
    if (busy || writeInFlight.current) return
    const changed = editingStaff && draft && (Object.keys(draft) as (keyof StaffDraft)[]).some(key => draft[key] !== editingStaff[key])
    if (changed && !(await aurekaConfirm('Perubahan belum disimpan. Tutup formulir tanpa menyimpan?', {title:'Buang perubahan?',confirmLabel:'Buang perubahan',cancelLabel:'Lanjut mengisi'}))) return
    if (writeInFlight.current) return
    setEditingStaff(null)
    setDraft(null)
  }

  const editDialogRef = useAccessibleDialog<HTMLElement>({ open: Boolean(editingStaff && draft), onClose: closeEdit })

  const saveEdit = async () => {
    if (busy || writeInFlight.current || !editingStaff || !draft) return
    if (!draft.display_name.trim() || !draft.normalized_name.trim() || !draft.profession_group.trim()) {
      setError('Nama tampilan, kunci nama, dan kelompok profesi wajib diisi.')
      return
    }
    writeInFlight.current = true; setBusy(true); setError(''); setMessage('')
    try {
      const { data: authData, error: authError } = await aurekaSupabase.auth.getUser()
      if (authError || !authData.user) throw new Error('Sesi login tidak ditemukan. Silakan login ulang.')
      const { data:updated,error: updateError } = await q().from('staff_directory')
        .update({
          display_name: draft.display_name.trim(),
          normalized_name: draft.normalized_name.trim().toLocaleLowerCase('id'),
          name_prefix: draft.name_prefix.trim(),
          credentials: draft.credentials.trim(),
          profession_group: draft.profession_group.trim(),
          position_title: draft.position_title.trim(),
          source_unit: draft.source_unit.trim(),
          directory_status: draft.directory_status,
          review_note: draft.review_note.trim(),
          updated_by: authData.user.id,
        })
        .eq('id', editingStaff.id).eq('updated_at',editingStaff.updated_at).select('id').maybeSingle()
      if (updateError) throw new Error('Metadata tenaga tidak dapat disimpan: ' + toUserFacingError(updateError, { fallback: 'Periksa koneksi lalu coba lagi. Jika berulang, hubungi admin AUREKA.' }))
      if(!updated)throw new Error('Data berubah atau tidak dapat diedit. Muat ulang sebelum menyimpan.')
      setMessage(`Metadata ${editingStaff.employee_code} berhasil diperbarui. Kode AUREKA dan ID riwayat tidak berubah.`)
      setEditingStaff(null)
      setDraft(null)
      await load()
    } catch (e) {
      setError(toUserFacingError(e, { fallback: 'Perubahan metadata belum dapat disimpan.' }))
    } finally {
      writeInFlight.current = false; setBusy(false)
    }
  }

  const changeStatus = async (staff: Staff, next: Staff['directory_status']) => {
    if (busy || writeInFlight.current) return
    writeInFlight.current = true; setBusy(true); setError(''); setMessage('')
    try {
      const { data: authData, error: authError } = await aurekaSupabase.auth.getUser()
      if (authError || !authData.user) throw new Error('Sesi login tidak ditemukan. Silakan login ulang.')
      const { data:updated,error: updateError } = await q().from('staff_directory')
        .update({ directory_status: next, updated_by: authData.user.id })
        .eq('id', staff.id).eq('updated_at',staff.updated_at).select('id').maybeSingle()
      if (updateError) throw updateError
      if (!updated) throw new Error('Data berubah atau tidak dapat diedit. Muat ulang sebelum melanjutkan.')
      setMessage(`${staff.display_name}: ${statusLabel[next].toLowerCase()}.`)
      await load()
    } catch (cause) {
      setError(toUserFacingError(cause, { fallback: 'Perubahan kelayakan tenaga belum dapat dikonfirmasi. Muat ulang register sebelum mencoba kembali.' }))
    } finally {
      writeInFlight.current = false; setBusy(false)
    }
  }

  const importCsv = async (file?: File) => {
    if (!file || busy || writeInFlight.current) return
    writeInFlight.current = true; setBusy(true); setError(''); setMessage('')
    try {
      if(file.size>12_000_000)throw new Error('Ukuran CSV melebihi 12 MB.')
      const parsed = parseCsv(await file.text())
      if (parsed.length < 2) throw new Error('CSV tidak berisi baris data.')
      const headers = parsed[0].map((header) => header.trim().replace(/^\uFEFF/, '').toLowerCase())
      const index = new Map(headers.map((header, i) => [header, i]))
      if(parsed.length>5001)throw new Error('Maksimal 5.000 rekam per impor.')
      if(index.size!==headers.length)throw new Error('Nama kolom CSV ganda.')
      if(parsed.slice(1).some(line=>line.length!==headers.length))throw new Error('Jumlah kolom salah pada salah satu baris CSV.')
      const missing = requiredFields.filter((field) => !index.has(field))
      if (missing.length) throw new Error('Kolom wajib belum lengkap: ' + missing.join(', '))
      const seenIds = new Set<string>()
      const seenCodes = new Set<string>()
      const imported = parsed.slice(1).map((line, indexRow) => {
        const read = (field: typeof requiredFields[number]) => String(line[index.get(field)!] ?? '').trim()
        const status = read('directory_status') as Staff['directory_status']
        if (!['available', 'needs_review', 'inactive'].includes(status)) {
          throw new Error(`Status direktori tidak valid pada baris CSV ${indexRow + 2}.`)
        }
        const id = read('staff_id')
        const code = read('employee_code')
        const displayName = read('display_name')
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) || !code || !displayName || !read('normalized_name')) {
          throw new Error(`ID, kode, nama, atau kunci nama kosong pada baris CSV ${indexRow + 2}.`)
        }
        if (seenIds.has(id) || seenCodes.has(code)) throw new Error(`ID atau kode tenaga ganda pada baris CSV ${indexRow + 2}.`)
        seenIds.add(id); seenCodes.add(code)
        const yearText = read('source_year')
        const yearValue = yearText ? Number(yearText) : null
        if (yearText && (!Number.isInteger(yearValue) || yearValue! < 1900 || yearValue! > 2200)) {
          throw new Error(`Tahun sumber tidak valid pada baris CSV ${indexRow + 2}.`)
        }
        return {
          id,
          employee_code: code,
          display_name: displayName,
          normalized_name: read('normalized_name'),
          name_prefix: read('name_prefix'),
          credentials: read('credentials'),
          profession_group: read('profession_group') || 'Tenaga pelayanan/pendukung',
          position_title: read('position_title'),
          source_unit: read('source_unit'),
          staff_group: read('staff_group'),
          source_sheet: read('source_sheet'),
          source_year: yearValue,
          directory_status: status,
          review_note: read('review_note'),
        }
      })
      const { data: authData, error: authError } = await aurekaSupabase.auth.getUser()
      if (authError || !authData.user) throw new Error('Sesi login tidak ditemukan. Silakan login ulang.')

      const {data:result,error:importError}=await q().rpc('import_staff_directory_atomic',{p_rows:imported})
      if(importError||result?.processed!==imported.length)throw importError||new Error('Jumlah impor belum terkonfirmasi. Muat ulang register.')
      setMessage(`Impor atomik selesai: ${result.processed.toLocaleString('id-ID')} rekam. ID permanen dipertahankan berdasarkan kode AUREKA.`)
      await load()
    } catch (e) {
      setError(toUserFacingError(e, { fallback: 'File CSV tidak dapat diproses. Periksa format file, lalu coba kembali.' }))
    } finally {
      writeInFlight.current = false; setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  return (
    <section className="staffDirectory">
      <style>{`
        .staffDirectory{display:grid;gap:14px;min-width:0}
        .sdPanel{padding:18px 20px;border:1px solid rgba(255,255,255,.74);border-radius:22px;background:linear-gradient(135deg,rgba(255,255,255,.56),rgba(255,255,255,.26));box-shadow:var(--shadow),inset 0 1px 0 rgba(255,255,255,.8);backdrop-filter:blur(22px) saturate(150%)}
        .sdHead{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap}
        .sdEyebrow{font-size:12px;letter-spacing:.15em;text-transform:uppercase;font-weight:900;color:var(--accent,#0f7656)}
        .sdTitle{font-size:23px;letter-spacing:-.04em;font-weight:950;margin:5px 0;color:var(--text,#20372d)}
        .sdDesc{font-size:12px;line-height:1.55;color:var(--muted,#64756b);max-width:780px;margin:0}
        .sdActions{display:flex;gap:8px;flex-wrap:wrap}
        .sdBtn{border:1px solid rgba(255,255,255,.78);background:rgba(255,255,255,.56);color:var(--text,#20372d);border-radius:12px;padding:10px 13px;font-size:12px;font-weight:900;cursor:pointer;min-height:40px}
        .sdBtn.primary{background:linear-gradient(135deg,var(--accent,#0f7656),var(--accent2,#084f3a));color:#fff;border-color:transparent}
        .sdBtn:disabled{opacity:.55;cursor:wait}
        .sdKpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px;margin-top:15px}
        .sdKpi{padding:12px;border:1px solid rgba(255,255,255,.74);background:rgba(255,255,255,.32);border-radius:15px;min-width:0}
        .sdKpi span{font-size:12px;font-weight:850;color:var(--muted,#64756b);display:block}
        .sdKpi strong{font-size:23px;letter-spacing:-.03em;color:var(--text,#20372d);display:block;margin-top:3px}
        .sdBlueprintVisuals{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:14px}
        .sdBlueprintCard{min-width:0;padding:14px 15px;border:1px solid rgba(35,63,50,.12);border-radius:14px;background:rgba(255,255,255,.46)}
        .sdBlueprintHead{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}.sdBlueprintHead h3{margin:0;font-size:13px;color:var(--text,#20372d)}.sdBlueprintHead p{margin:5px 0 0;font-size:12px;line-height:1.45;color:var(--muted,#64756b)}.sdBlueprintHead>b{font-size:12px;white-space:nowrap}
        .sdBlueprintStats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:13px}.sdBlueprintStats>div{padding:9px;border:1px solid rgba(35,63,50,.1);border-radius:10px}.sdBlueprintStats span{display:block;font-size:11px;color:var(--muted,#64756b)}.sdBlueprintStats strong{display:block;font-size:20px;margin-top:4px;color:var(--text,#20372d)}
        .sdBlueprintBars{display:grid;gap:9px;margin-top:13px}.sdBlueprintBar{display:grid;grid-template-columns:minmax(100px,1fr) minmax(50px,1.5fr) 35px;gap:8px;align-items:center;font-size:12px}.sdBlueprintBar>span{overflow-wrap:anywhere}.sdBlueprintBar>b{text-align:right;font-variant-numeric:tabular-nums}.sdBlueprintBar>div{height:8px;border-radius:99px;background:#e3eaf0;overflow:hidden}.sdBlueprintBar i{display:block;height:100%;border-radius:inherit;background:#236a9b}
        @media(max-width:760px){.sdBlueprintVisuals{grid-template-columns:1fr}.sdBlueprintStats{grid-template-columns:repeat(3,minmax(0,1fr))}}
        .sdFilters{display:grid;grid-template-columns:minmax(220px,1fr) minmax(160px,.45fr) minmax(190px,.65fr);gap:9px;margin-top:14px}
        .sdFilters input,.sdFilters select{width:100%;min-width:0;min-height:42px;padding:10px 12px;border-radius:12px;border:1px solid rgba(35,63,50,.14);background:rgba(255,255,255,.72);color:var(--text,#20372d);font-size:12px}
        .sdNotice{padding:10px 12px;border-radius:12px;background:rgba(15,118,86,.08);border:1px solid rgba(15,118,86,.14);font-size:12px;line-height:1.5;color:var(--text,#20372d);margin-top:10px}
        .sdError{padding:10px 12px;border-radius:12px;background:#fff0ef;border:1px solid #f3c6c1;color:#97372e;font-size:12px;line-height:1.5;margin-top:10px}
        .sdTableWrap{overflow:auto;max-height:65vh;border-radius:16px;border:1px solid rgba(255,255,255,.8);background:rgba(255,255,255,.25)}
        .sdTable{width:100%;min-width:1120px;border-collapse:separate;border-spacing:0;font-size:12px}
        .sdTable th{position:sticky;top:0;z-index:2;background:#eff6f2;text-align:left;color:#5a6f63;font-size:12px;text-transform:uppercase;letter-spacing:.04em;padding:11px 10px;border-bottom:1px solid #d8e7de}
        .sdTable td{padding:11px 10px;vertical-align:top;border-bottom:1px solid rgba(37,67,51,.09);color:var(--text,#20372d);background:rgba(255,255,255,.2)}
        .sdName{font-weight:900;font-size:12px;color:var(--text,#20372d)}
        .sdSub{font-size:12px;color:var(--muted,#64756b);margin-top:3px;line-height:1.4}
        .sdPill{display:inline-flex;border-radius:999px;padding:5px 8px;font-size:12px;font-weight:900;white-space:nowrap}
        .sdPill.available{background:#dcf4e7;color:#16643e}.sdPill.needs_review{background:#fff0d2;color:#835313}.sdPill.inactive{background:#e8ece9;color:#68756e}
        .sdActionsCell{display:flex;gap:5px;flex-wrap:wrap}
        .sdMini{border:1px solid #d7e2db;background:#fff;border-radius:9px;padding:6px 8px;font-size:12px;font-weight:850;cursor:pointer;color:#335143;white-space:nowrap}
        .sdMini:disabled{opacity:.55;cursor:wait}
        .sdEditBackdrop{position:fixed;inset:0;z-index:var(--aureka-z-dialog,2147483500);display:grid;place-items:center;padding:18px;background:rgba(17,33,25,.48);backdrop-filter:blur(8px)}
        .sdEditDialog{width:min(880px,100%);max-height:min(92vh,920px);overflow:auto;padding:22px;border:1px solid rgba(255,255,255,.8);border-radius:22px;background:#f8fbf9;color:#20372d;box-shadow:0 24px 80px rgba(0,0,0,.24)}
        .sdEditHeader{display:flex;justify-content:space-between;gap:14px;align-items:flex-start;margin-bottom:16px}
        .sdEditGrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
        .sdEditField{display:grid;gap:6px;min-width:0}
        .sdEditField.full{grid-column:1/-1}
        .sdEditField span{font-size:12px;font-weight:900;color:#596f63}
        .sdEditField input,.sdEditField select,.sdEditField textarea{width:100%;min-width:0;padding:11px 12px;border:1px solid #d4e1d8;border-radius:11px;background:#fff;color:#20372d;font:inherit;font-size:12px}
        .sdEditField textarea{min-height:82px;resize:vertical;line-height:1.5}
        .sdEditHelp{margin:0;font-size:12px;line-height:1.5;color:#65776c}
        .sdEditFooter{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:18px;padding-top:14px;border-top:1px solid #dce7df}
        .sdCodeLock{padding:11px 12px;border:1px dashed #b8cdbf;border-radius:11px;background:#edf5ef;font-size:12px;font-weight:900}
        .sdModalTitle{font-size:19px;font-weight:950;letter-spacing:-.03em;margin:4px 0;color:#20372d}
        .sdEditBtn{border:1px solid #cfded4;background:#fff;border-radius:9px;padding:6px 8px;font-size:12px;font-weight:900;cursor:pointer;color:#335143;white-space:nowrap}
        .sdEditBtn:disabled{opacity:.55;cursor:wait}
        .sdEmpty{padding:35px;text-align:center;color:var(--muted,#64756b);font-size:12px}
        @media(max-width:900px){.sdKpis{grid-template-columns:repeat(2,minmax(0,1fr))}.sdFilters{grid-template-columns:1fr 1fr}.sdFilters input{grid-column:1/-1}}
        @media(max-width:560px){.sdPanel{padding:14px}.sdKpis{grid-template-columns:1fr 1fr}.sdFilters{grid-template-columns:1fr}.sdFilters input{grid-column:auto}.sdTitle{font-size:21px}}
      `}</style>

      <div className="sdPanel">
        <WorkspaceModuleHeader
          className="sdHead"
          title="Direktori induk tenaga kerja"
          actions={<div className="sdActions">
            <span className="sdStat"><b>{loading||!reportSnapshot?'—':rows.length.toLocaleString('id-ID')}</b> total</span>
            <span className="sdStat ok"><b>{loading||!reportSnapshot?'—':availableCount.toLocaleString('id-ID')}</b> siap dipetakan</span>
            {reviewCount > 0 && <button type="button" className="sdStat warn" onClick={() => setStatusFilter('needs_review')}><b>{reviewCount.toLocaleString('id-ID')}</b> perlu verifikasi</button>}
            {inactiveCount > 0 && <button type="button" className="sdStat" onClick={() => setStatusFilter('inactive')}><b>{inactiveCount.toLocaleString('id-ID')}</b> nonaktif</button>}
            <input ref={fileRef} type="file" aria-label="Pilih file CSV direktori tenaga kerja" accept=".csv,text/csv" hidden onChange={(e) => void importCsv(e.target.files?.[0])}/>
            <button type="button" className="sdBtn" disabled={busy} onClick={() => fileRef.current?.click()}>Impor CSV</button>
            <button type="button" className="sdBtn sdIconBtn" title="Segarkan" aria-label="Segarkan" disabled={busy || loading} onClick={() => void load()}>↻</button>
          </div>}
        />
        {dataFirst&&!loading&&!busy&&!error&&reportSnapshot&&<AggregateReportStudio key={reportSnapshot} report={{title:'Draf status direktori tenaga kerja',source:'staff_directory',scope:'Hasil master yang dimuat dan berizin, tanpa filter pencarian',snapshot:reportSnapshot,method:'Hitungan status direktori existing.',limitation:'Seluruh halaman yang berhasil dibaca sesuai RLS. Bukan sensus SDM, penilaian individu, atau jumlah tenaga aktif resmi. Tidak memuat nama atau kode pegawai.',metrics:[['Baris dimuat',rows.length],['Siap dipetakan',availableCount],['Perlu verifikasi',reviewCount],['Nonaktif',inactiveCount],['Status lain',rows.length-availableCount-reviewCount-inactiveCount]]}}/>}
        <details className="arcticDomainSummary" open={!dataFirst||!listOpen}><summary>Komposisi direktori tenaga kerja</summary>
        <section className="sdBlueprintVisuals" aria-label="Komposisi direktori tenaga kerja">
          <div className="sdBlueprintCard">
            <div className="sdBlueprintHead"><div><h3>Status verifikasi</h3><p>Ringkasan tenaga kerja yang tercatat.</p></div><b>n = {rows.length.toLocaleString('id-ID')}</b></div>
            <div className="sdBlueprintStats">
              <div><span>Siap dipetakan</span><strong>{availableCount.toLocaleString('id-ID')}</strong></div>
              <div><span>Perlu verifikasi</span><strong>{reviewCount.toLocaleString('id-ID')}</strong></div>
              <div><span>Nonaktif</span><strong>{inactiveCount.toLocaleString('id-ID')}</strong></div>
            </div>
          </div>
          <div className="sdBlueprintCard">
            <div className="sdBlueprintHead"><div><h3>Kelompok profesi terbanyak</h3><p>Enam kelompok profesi dengan jumlah terbanyak.</p></div><b>{groups.length} kelompok</b></div>
            {loading ? <p className="sdDesc">Memuat komposisi…</p> : professionDistribution.length ? <div className="sdBlueprintBars">{professionDistribution.map((item) => <div className="sdBlueprintBar" key={item.label}><span>{item.label}</span><div><i style={{width:(item.count/professionMax*100)+'%'}}/></div><b>{item.count.toLocaleString('id-ID')}</b></div>)}</div> : <p className="sdDesc">Belum ada data profesi.</p>}
          </div>
        </section></details>
        {message && <div className="sdNotice" role="status" aria-live="polite">{message}</div>}
        {error && <div className="sdError" role="alert">{error}</div>}
        {duplicateNames.size>0&&<div className="sdNotice"><b>{duplicateNames.size} kelompok nama serupa</b> · Kesamaan nama bukan bukti identitas sama. <button type="button" className="sdBtn" aria-pressed={duplicatesOnly} onClick={()=>{setDuplicatesOnly(v=>!v);setListOpen(true);setShown(120)}}>{duplicatesOnly?'Tampilkan seluruh tenaga':'Tinjau nama serupa'}</button></div>}
        {!listOpen ? <section className="sdBlueprintActions" aria-label="Tindakan direktori tenaga kerja" style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center',marginTop:14}}>
          <button type="button" className="sdBtn primary" onClick={()=>setListOpen(true)}>Lihat Daftar Tenaga Kerja</button>
        </section> : <>
          <div className="sdActions" style={{marginTop:14}}>
            <button type="button" className="sdBtn" onClick={()=>setListOpen(false)}>Kembali ke ringkasan</button>
          </div>
        <div className="sdFilters">
          <select aria-label="Filter kelayakan penugasan" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">Semua kelayakan</option><option value="available">Siap dipetakan</option><option value="needs_review">Perlu verifikasi</option><option value="inactive">Nonaktif</option>
          </select>
          <select aria-label="Filter kelompok profesi" value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)}>
            <option value="all">Semua kelompok profesi</option>{groups.map((group) => <option key={group} value={group}>{group}</option>)}
          </select>
          <span className="sdCount">{visible.length.toLocaleString('id-ID')} dari {rows.length.toLocaleString('id-ID')}</span>
          <label className="sdSearch"><span aria-hidden="true">⌕</span><input type="search" aria-label="Cari tenaga kerja" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama, kode, profesi, jabatan…"/></label>
        </div>
        {loading ? <div className="sdEmpty">Memuat direktori tenaga kerja…</div> : (
          <WorkspaceTableViewport label="Direktori tenaga kerja" className="sdTableWrap">
            <table className="sdTable">
              <thead><tr><th>Kode AUREKA</th><th>Nama resmi dan gelar</th><th>Kelompok profesi</th><th>Jabatan / unit kerja</th><th>Kesiapan penugasan</th><th>Aksi</th></tr></thead>
              <tbody>
                {visible.slice(0, shown).map((staff) => (
                  <tr key={staff.id}>
                    <td><div className="sdName">{staff.employee_code}</div></td>
                    <td><div className="sdName">{staff.display_name}</div>{duplicateNames.has(normalizeStaffSearch(staff.normalized_name))&&<div className="sdSub">Nama serupa · bedakan dengan kode</div>}{staff.review_note && <div className="sdSub">{staff.review_note}</div>}</td>
                    <td>{staff.profession_group}</td>
                    <td>{staff.position_title || '-'}<div className="sdSub">{staff.source_unit || 'Unit sumber belum dicantumkan'}</div></td>
                    <td><span className={`sdPill ${staff.directory_status}`}>{statusLabel[staff.directory_status]}</span></td>
                    <td><div className="sdActionsCell">
                      <button type="button" className="sdEditBtn" disabled={busy} onClick={() => setProfileStaff(staff)}>Profil lintas modul</button>
                      <button type="button" className="sdEditBtn" disabled={busy} onClick={() => beginEdit(staff)}>Ubah data</button>
                      {staff.directory_status !== 'available' && <button type="button" className="sdMini" disabled={busy} onClick={() => void changeStatus(staff,'available')}>Verifikasi / aktifkan</button>}
                      {staff.directory_status === 'available' && <button type="button" className="sdMini" disabled={busy} onClick={() => void changeStatus(staff,'needs_review')}>Tahan</button>}
                      {staff.directory_status !== 'inactive' && <button type="button" className="sdMini" disabled={busy} onClick={() => void changeStatus(staff,'inactive')}>Nonaktifkan</button>}
                    </div></td>
                  </tr>
                ))}
                {!visible.length && <tr><td colSpan={6} className="sdEmpty">Tidak ada tenaga kerja yang cocok dengan filter ini.</td></tr>}
                {visible.length > shown && <tr><td colSpan={6} className="sdMoreCell"><button type="button" className="sdBtn" onClick={() => setShown(n=>n+120)}>Tampilkan 120 berikutnya ({(visible.length - shown).toLocaleString('id-ID')} lagi)</button></td></tr>}
              </tbody>
            </table>
          </WorkspaceTableViewport>
        )}
        </>}
      </div>

      {editingStaff && draft && typeof document !== 'undefined' && createPortal(
        <div className="sdEditBackdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeEdit() }}>
          <section ref={editDialogRef} className="sdEditDialog" role="dialog" aria-busy={busy} aria-modal="true" aria-labelledby="sd-edit-title" tabIndex={-1}>
            <div className="sdEditHeader">
              <div>
                
                <h4 id="sd-edit-title" className="sdModalTitle">Ubah data tenaga kerja</h4>
                <p className="sdDesc">Perubahan nama, profesi, gelar, jabatan, dan unit sumber berlaku sebagai master identitas lintas modul. ID internal serta kode AUREKA tidak dapat diedit agar riwayat OPPE dan audit tetap konsisten.</p>
              </div>
              <div className="sdCodeLock">{editingStaff.employee_code}<br/><span style={{fontSize: 12,fontWeight:700}}>Kode identitas permanen</span></div>
            </div>
            <fieldset className="sdEditGrid" disabled={busy} style={{border:0,padding:0,margin:0,minWidth:0}}>
              <label className="sdEditField full"><span>Nama lengkap untuk ditampilkan di AUREKA *</span><input data-dialog-autofocus value={draft.display_name} onChange={(e) => setDraft((current) => current ? {...current,display_name:e.target.value} : current)} /></label>
              <label className="sdEditField"><span>Nama dasar / kunci nama *</span><input value={draft.normalized_name} onChange={(e) => setDraft((current) => current ? {...current,normalized_name:e.target.value} : current)} /><p className="sdEditHelp">Isi nama dasar tanpa gelar. Kesamaan nama tidak otomatis berarti orang yang sama; gunakan kode AUREKA, profesi, dan sumber untuk membedakan identitas.</p></label>
              <label className="sdEditField"><span>Gelar / prefiks nama</span><input value={draft.name_prefix} onChange={(e) => setDraft((current) => current ? {...current,name_prefix:e.target.value} : current)} placeholder="Contoh: dr., Ns., Apt."/></label>
              <label className="sdEditField full"><span>Gelar / kualifikasi setelah nama</span><input value={draft.credentials} onChange={(e) => setDraft((current) => current ? {...current,credentials:e.target.value} : current)} placeholder="Contoh: S.Kep., Sp.P., M.Kes."/></label>
              <label className="sdEditField"><span>Kelompok profesi *</span><input value={draft.profession_group} onChange={(e) => setDraft((current) => current ? {...current,profession_group:e.target.value} : current)} /></label>
              <label className="sdEditField"><span>Jabatan / peran</span><input value={draft.position_title} onChange={(e) => setDraft((current) => current ? {...current,position_title:e.target.value} : current)} /></label>
              <label className="sdEditField full"><span>Unit kerja / asal penugasan</span><input value={draft.source_unit} onChange={(e) => setDraft((current) => current ? {...current,source_unit:e.target.value} : current)} /></label>
              <label className="sdEditField"><span>Kelayakan penugasan</span><select value={draft.directory_status} onChange={(e) => setDraft((current) => current ? {...current,directory_status:e.target.value as StaffDraft['directory_status']} : current)}><option value="available">Siap dipetakan</option><option value="needs_review">Perlu verifikasi</option><option value="inactive">Nonaktif</option></select></label>
              <label className="sdEditField full"><span>Catatan verifikasi / pembedaan identitas</span><textarea value={draft.review_note} onChange={(e) => setDraft((current) => current ? {...current,review_note:e.target.value} : current)} placeholder="Catatan singkat untuk petugas berwenang. Jangan masukkan NIP/NIK atau ciri fisik." /></label>
            </fieldset>
            {busy && <p role="status">Menyimpan perubahan. Formulir tetap terbuka sampai proses selesai.</p>}
            {error && <div className="sdError" role="alert">{error}</div>}
            <div className="sdEditFooter">
              <button type="button" className="sdBtn" disabled={busy} onClick={closeEdit}>Batal</button>
              <button type="button" className="sdBtn primary" disabled={busy} onClick={() => void saveEdit()}>{busy ? 'Menyimpan…' : 'Simpan perubahan'}</button>
            </div>
          </section>
        </div>, document.body
      )}
      {profileStaff && <StaffCrossModuleProfilePanel key={profileStaff.id} staff={profileStaff} onClose={() => setProfileStaff(null)} />}
    </section>
  )
}
