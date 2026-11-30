'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { aurekaSupabase } from '@/lib/aureka/supabase'
import { toUserFacingError } from '@/lib/ui/error-feedback'
import { aurekaConfirm } from '@/components/ui/aurekaConfirm'
import WorkspaceTableViewport from '@/components/workspace/WorkspaceTableViewport'
import {permissionCellStates,permissionChangeAllowed} from '@/lib/aureka/permission-matrix-review'

/** Pengaturan › Konfigurasi Sistem & Hak Akses Role (Blueprint v2 §10.4, §16). Semua perubahan tercatat di audit log. */
const missingMsg = 'Fitur ini aktif setelah Super Admin menjalankan migrasi 20261112110000_blueprint_settings_permissions.sql di Supabase.'
const isMissing = (m: string) => /function .* does not exist|Could not find the function|schema cache/i.test(m)

type Setting = { key: string; value: unknown; label: string; description: string; updated_at: string }

export function SystemConfigPanel() {
  const [items, setItems] = useState<Setting[]>([])
  const [canEdit, setCanEdit] = useState(false)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState('')
  const [loading,setLoading]=useState(true)
  const [ready,setReady]=useState(false)
  const saving=useRef(false)
  const request=useRef(0)
  const load = useCallback(async () => {
    const seq=++request.current
    setLoading(true);setReady(false);setError('')
    try{
      const {data,error:e}=await aurekaSupabase.rpc('aureka_gov_settings_get')
      if(seq!==request.current)return
      if(e)throw e
      const d=data as {can_edit:boolean;settings:Setting[]}|null
      if(!d||!Array.isArray(d.settings))throw new Error('Konfigurasi belum dapat dimuat.')
      setItems(d.settings);setCanEdit(d.can_edit===true)
      setDraft(previous=>Object.fromEntries(d.settings.map(item=>[item.key,previous[item.key]??(typeof item.value==='string'?item.value:JSON.stringify(item.value))])))
      setReady(true)
    }catch(e){
      if(seq!==request.current)return
      setCanEdit(false);setReady(false)
      const message=String((e as {message?:unknown})?.message??'')
      setError(isMissing(message)?missingMsg:toUserFacingError(e,{fallback:'Konfigurasi belum dapat dimuat.'}))
    }finally{if(seq===request.current)setLoading(false)}
  }, [])
  useEffect(() => { void load();return()=>{request.current++} }, [load])
  const save = async (s: Setting) => {
    if(!ready||!canEdit||loading||saving.current)return
    const raw = draft[s.key] ?? ''
    let value: unknown = raw
    if (typeof s.value === 'number') { value = Number(raw); if (!raw.trim()||!Number.isFinite(value as number)) { setError('Isi harus berupa angka.'); return } }
    if (typeof s.value === 'boolean') value = raw === 'true'
    saving.current=true
    setBusy(s.key); setError(''); setNotice('')
    try{
      if(!await aurekaConfirm('Perubahan berlaku untuk konfigurasi sistem rumah sakit.',{title:'Simpan '+s.label+'?',confirmLabel:'Simpan konfigurasi'}))return
      const {error:e}=await aurekaSupabase.rpc('aureka_gov_settings_set',{p_key:s.key,p_value:value})
      if(e)throw e
      setNotice(s.label+' tersimpan. Memeriksa kembali sumber.')
      // Preserve other unsaved drafts; reload only from the authoritative source.
      setDraft(previous=>{const next={...previous};delete next[s.key];return next})
      await load()
    }catch(e){setError(toUserFacingError(e,{fallback:'Konfigurasi belum tersimpan.'}))}
    finally{saving.current=false;setBusy('')}
  }
  return (
    <section className="stPanel govSettingsPanel" aria-label="Konfigurasi sistem">
      <h4>Konfigurasi Sistem</h4>
      {error && <div className="rmNotice error" role="alert"><span>Perlu perhatian</span><p>{error}</p></div>}
      {notice && <div className="rmNotice" role="status"><span>Informasi</span><p>{notice}</p></div>}
      {loading?<p role="status">Memuat konfigurasi…</p>:!ready?<button type="button" className="uBtn outline" onClick={()=>void load()}>Muat ulang konfigurasi</button>:items.length===0?<p>Tidak ada konfigurasi pada cakupan ini.</p>:<div className="govSettingList">
        {items.map((s) => <div key={s.key} className="govSettingRow">
          <div><b>{s.label}</b><small>{s.description}</small></div>
          <div className="govSettingControl">
            {typeof s.value === 'boolean'
              ? <select aria-label={s.label} disabled={!canEdit||!!busy||loading} value={draft[s.key]} onChange={(e) => setDraft({ ...draft, [s.key]: e.target.value })}><option value="true">Ya</option><option value="false">Tidak</option></select>
              : s.key === 'regulation_signature_method'
                ? <select aria-label={s.label} disabled={!canEdit||!!busy||loading} value={draft[s.key]} onChange={(e) => setDraft({ ...draft, [s.key]: e.target.value })}><option value="internal">Persetujuan elektronik internal AUREKA</option><option value="tte">Wajib TTE tersertifikasi</option></select>
                : <input aria-label={s.label} disabled={!canEdit||!!busy||loading} type={typeof s.value === 'number' ? 'number' : 'text'} value={draft[s.key] ?? ''} onChange={(e) => setDraft({ ...draft, [s.key]: e.target.value })} />}
            {canEdit && <button type="button" className="uBtn primary" disabled={!!busy||loading} onClick={() => void save(s)}>{busy === s.key ? 'Menyimpan…' : 'Simpan'}</button>}
          </div>
        </div>)}
      </div>}
    </section>
  )
}

type Perm = { code: string; label: string; sensitive: boolean }
type Cell = { role_code: string; permission: string; granted: boolean }
const ROLES: [string, string][] = [['DIREKTUR', 'Direktur'], ['PMKP', 'Komite PMKP'], ['ADMIN', 'Super Admin'], ['MANAGEMENT', 'Manajemen'], ['KABID', 'Kepala Bidang'], ['DEWAN_PENGAWAS', 'Dewan Pengawas'], ['PIC', 'PIC Unit'], ['VALIDATOR', 'Validator']]
const ROLE_INFO: Record<string, string> = {
  DIREKTUR: 'Pimpinan rumah sakit; melihat seluruh modul.',
  PMKP: 'Komite Mutu dan Keselamatan Pasien; mengelola mutu, insiden, dan risiko.',
  ADMIN: 'Pengelola aplikasi; mengatur akun, unit, dan konfigurasi.',
  MANAGEMENT: 'Manajemen rumah sakit; memantau kinerja lintas unit.',
  KABID: 'Kepala bidang; memantau unit di bawah bidangnya.',
  DEWAN_PENGAWAS: 'Pengawas; hanya ringkasan agregat tanpa data pribadi.',
  PIC: 'Petugas penanggung jawab unit; mengisi logbook dan laporan unitnya.',
  VALIDATOR: 'Petugas yang memeriksa dan mengesahkan data unit.'
}

export function PermissionMatrixPanel({dataFirst=false}:{dataFirst?:boolean}={}) {
  const [perms, setPerms] = useState<Perm[]>([])
  const [matrix, setMatrix] = useState<Cell[]>([])
  const [mine, setMine] = useState<string[]>([])
  const [role, setRole] = useState('')
  const [canEdit, setCanEdit] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [mobileRole, setMobileRole] = useState('DIREKTUR')
  const [loading,setLoading]=useState(true)
  const [ready,setReady]=useState(false)
  const [notice,setNotice]=useState('')
  const [search,setSearch]=useState('')
  const [sensitiveOnly,setSensitiveOnly]=useState(false)
  const request=useRef(0)
  const changing=useRef(false)
  const load = useCallback(async () => {
    const seq=++request.current
    setLoading(true);setReady(false);setError('')
    try{
      const {data,error:e}=await aurekaSupabase.rpc('aureka_gov_perm_matrix')
      if(seq!==request.current)return
      if(e)throw e
      const d=data as {role:string;can_edit:boolean;mine:string[];permissions:Perm[];matrix:Cell[]}|null
      if(!d||!Array.isArray(d.permissions)||!Array.isArray(d.matrix)||!Array.isArray(d.mine)||typeof d.role!=='string')throw new Error('Hak akses belum dapat dimuat.')
      setPerms(d.permissions);setMatrix(d.matrix);setMine(d.mine);setRole(d.role);setCanEdit(d.can_edit===true&&d.role==='ADMIN');setReady(true)
    }catch(e){
      if(seq!==request.current)return
      setReady(false);setCanEdit(false);setMatrix([]);setPerms([]);setMine([])
      const message=String((e as {message?:unknown})?.message??'')
      setError(isMissing(message)?missingMsg:toUserFacingError(e,{fallback:'Hak akses belum dapat dimuat.'}))
    }finally{if(seq===request.current)setLoading(false)}
  }, [])
  useEffect(()=>{void load();return()=>{request.current++}},[load])
  const cells=useMemo(()=>permissionCellStates(matrix),[matrix])
  const visible=perms.filter(p=>(!sensitiveOnly||p.sensitive)&&(!search.trim()||[p.code,p.label].join(' ').toLowerCase().includes(search.trim().toLowerCase())))
  const toggle=async(r:string,p:string,next:boolean)=>{
    const current=cells.get(r+'|'+p)
    if(!ready||loading||changing.current||!permissionChangeAllowed(canEdit,r,p,current,next))return
    const label=perms.find(item=>item.code===p)?.label||p
    const roleLabel=ROLES.find(([key])=>key===r)?.[1]||r
    changing.current=true
    setBusy(r+'|'+p);setError('');setNotice('')
    try{
      if(!await aurekaConfirm((next?'Berikan':'Cabut')+' hak akses '+label+' untuk '+roleLabel+'? Perubahan berlaku untuk seluruh akun pada role ini.',{title:'Tinjau perubahan hak akses',confirmLabel:next?'Berikan akses':'Cabut akses',danger:true}))return
      const {error:e}=await aurekaSupabase.rpc('aureka_gov_perm_set',{p_role:r,p_permission:p,p_granted:next})
      if(e)throw e
      setNotice('Perubahan diterima server. Matriks dimuat ulang untuk memeriksa status aktual.')
      await load()
    }catch(e){setError(toUserFacingError(e,{fallback:'Perubahan hak akses belum tersimpan.'}))}
    finally{changing.current=false;setBusy('')}
  }
  const cellControl=(r:string,p:Perm)=>{
    const current=cells.get(r+'|'+p.code)
    if(typeof current!=='boolean')return <span aria-label="Status izin belum tersedia">—</span>
    return <input type="checkbox" aria-label={p.label+' untuk '+(ROLES.find(([key])=>key===r)?.[1]||r)} checked={current} disabled={!ready||loading||!!busy||!permissionChangeAllowed(canEdit,r,p.code,current,!current)} onChange={e=>void toggle(r,p.code,e.target.checked)}/>
  }
  return (
    <section className="stPanel govSettingsPanel" aria-label="Hak akses role">
      <h4>Hak Akses Role</h4>
      <details className="govRoleInfo"><summary>Arti tiap peran</summary><dl>{ROLES.map(([k, l]) => <div key={k}><dt>{l}</dt><dd>{ROLE_INFO[k]}</dd></div>)}</dl></details>
      {error && <div className="rmNotice error" role="alert"><span>Perlu perhatian</span><p>{error}</p></div>}
      {notice&&<p role="status">{notice}</p>}
      {loading?<p role="status">Memuat matriks hak akses…</p>:!ready?<button type="button" className="uBtn outline" onClick={()=>void load()}>Muat ulang hak akses</button>:<>
      <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center',marginBlock:12}}><input type="search" aria-label="Cari hak akses" placeholder="Cari hak akses…" value={search} onChange={e=>setSearch(e.target.value)}/><label><input type="checkbox" checked={sensitiveOnly} onChange={e=>setSensitiveOnly(e.target.checked)}/> Hanya hak akses sensitif</label><button type="button" className="uBtn outline" disabled={!!busy} onClick={()=>void load()}>Muat ulang</button><span>{visible.length} hak akses · {ROLES.find(([key])=>key===role)?.[1]||role}</span></div>
      {!visible.length&&<p role="status">Tidak ada hak akses sesuai filter.</p>}
      {matrix.length === 0 && perms.length > 0 && <>
        <ul className="govPermMine">{visible.map((p) => <li key={p.code} className={mine.includes(p.code) ? 'on' : ''}>{mine.includes(p.code) ? '✓' : '-'} {p.label}{p.sensitive ? ' · sensitif' : ''}</li>)}</ul>
      </>}
      {matrix.length > 0 && <div className="govPermMobile">
        <select aria-label="Pilih role" value={mobileRole} onChange={(e) => setMobileRole(e.target.value)}>{ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <ul>{visible.map(p=><li key={p.code}><label><span><b>{p.label}</b>{p.sensitive&&<small className="govSensitive">sensitif</small>}</span>{cellControl(mobileRole,p)}</label></li>)}</ul>
      </div>}
      {matrix.length>0&&<><p style={{fontSize:12}}>Tanda centang menunjukkan izin yang tercatat pada matriks; tanda — berarti status tidak diketahui. Cakupan aktual tetap ditentukan oleh kebijakan server.</p><div className="govPermWrap" data-ak-sort="off"><WorkspaceTableViewport label="Matriks hak akses role" dataFirst={dataFirst}><table className="govPermTable" data-ak-sort="off" data-ak-cards="off"><thead><tr><th scope="col">Hak akses</th>{ROLES.map(([k,l])=><th scope="col" key={k} title={ROLE_INFO[k]}>{l}</th>)}</tr></thead><tbody>{visible.map(p=><tr key={p.code}><th scope="row"><b>{p.label}</b>{p.sensitive&&<small className="govSensitive">sensitif</small>}</th>{ROLES.map(([r])=><td key={r}>{cellControl(r,p)}</td>)}</tr>)}</tbody></table></WorkspaceTableViewport></div></>}
      </>}
    </section>
  )
}
