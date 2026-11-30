'use client'

import { aurekaConfirm } from '@/components/ui/aurekaConfirm'
import WorkspaceTableViewport from '@/components/workspace/WorkspaceTableViewport'
import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { aurekaSupabase } from '@/lib/aureka/supabase'
import { loadPublicInm, loadPublicAggregate } from '@/lib/aureka/public-publication-source'
import { publicationPayloadMatches } from '@/lib/aureka/public-publication-engine'

type Domain = 'inm' | 'safety' | 'risk'
type Snapshot = {
  id:string; domain:Domain;period:string;status:string;created_at:string
  created_by:string;approved_by:string|null;published_at:string|null
  payload:Record<string,unknown>
}

async function readCurrentPayload(domain:Domain,period:string):Promise<Record<string,unknown>>{
  const match=domain==='inm'?/^(20\d{2})-(0[1-9]|1[0-2])$/.exec(period):/^(20\d{2})$/.exec(period)
  if(!match)throw new Error('Periode publikasi tidak valid.')
  return domain==='inm'?loadPublicInm(Number(match[1]),Number(match[2]),new AbortController().signal):loadPublicAggregate(domain,Number(match[1]))
}

const TYPES:Record<Domain,string>={inm:'Indikator Nasional Mutu',safety:'Keselamatan Pasien',risk:'Manajemen Risiko'}
const currentPeriod=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Pontianak',year:'numeric',month:'2-digit'}).format(new Date())
const dateLabel=(value:string|null|undefined)=>value?new Date(value).toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Pontianak'}):'-'
function PublicationState({status}:{status:string}) {
  const labels:Record<string,string>={draft:'Menunggu tinjauan',published:'Tayang',superseded:'Digantikan',withdrawn:'Ditarik'}
  return <span className={'aurekaPublishState aurekaPublishState-'+status}>{labels[status]||status}</span>
}

function PayloadReview({payload}:{payload:Record<string,unknown>}){
 const value=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v.toLocaleString('id-ID',{maximumFractionDigits:10}):typeof v==='string'?v:'—'
 const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)
 const indicators=Array.isArray(payload.indicators)?payload.indicators.filter(record):[]
 const groups=(['monthly','actions','levels'] as const).flatMap(key=>{const rows=payload[key];return Array.isArray(rows)?[{key,rows:rows.filter(record)}]:[]})
 return <div className="aurekaPublicationReview">
 {indicators.length>0&&<WorkspaceTableViewport label="Pratinjau indikator publik"><table className="aurekaPublicationTable"><thead><tr><th scope="col">Indikator</th><th scope="col">Capaian</th><th scope="col">Target</th><th scope="col">N / D</th><th scope="col">Status dan sumber</th></tr></thead><tbody>{indicators.map((row,i)=><tr key={i}><td>{value(row.title)}<small>{value(row.code)} · {value(row.period)}</small></td><td>{value(row.actual)} {value(row.unit)}</td><td>{value(row.operator)} {value(row.target)} {value(row.unit)}</td><td>{value(row.numerator)} / {value(row.denominator)}</td><td>{value(row.status)}<small>{value(row.source)}</small></td></tr>)}</tbody></table></WorkspaceTableViewport>}
 {groups.map(group=><section key={group.key}><h4>{group.key==='monthly'?'Tren bulanan':group.key==='actions'?'Status tindak lanjut':'Tingkat risiko'}</h4><WorkspaceTableViewport label={'Pratinjau agregat '+group.key}><table className="aurekaPublicationTable"><thead><tr><th scope="col">Kelompok</th><th scope="col">Jumlah</th></tr></thead><tbody>{group.rows.map((row,i)=><tr key={i}><td>{value(row.label)}</td><td>{value(row.count)}</td></tr>)}</tbody></table></WorkspaceTableViewport></section>)}
 <details><summary>Data sumber lengkap (JSON, baca-saja)</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify(payload,null,2)}</pre></details>
 </div>
}
export default function PublicPublicationDesk({role,userId,dataFirst=false}:{role:string|null;userId:string;dataFirst?:boolean}){
  const [domain,setDomain]=useState<Domain>('inm')
  const [period,setPeriod]=useState(currentPeriod)
  const [preview,setPreview]=useState<{domain:Domain;period:string;payload:Record<string,unknown>}|null>(null)
  const currentPreview=preview?.domain===domain&&preview.period===period?preview:null
  const [snapshots,setSnapshots]=useState<Snapshot[]>([])
  const [registerError,setRegisterError]=useState(false)
  const [search,setSearch]=useState('')
  const [statusFilter,setStatusFilter]=useState('all')
  const [expanded,setExpanded]=useState<string|null>(null)
  const request=useRef(0)
  const mutation=useRef(false)
  const [busy,setBusy]=useState(false)
  const [loading,setLoading]=useState(true)
  const [notice,setNotice]=useState('')
  const [error,setError]=useState('')
  const canApprove=['ADMIN','PMKP','DIREKTUR'].includes(role||'')
  const canStage=['ADMIN','PMKP','DIREKTUR','MANAGEMENT'].includes(role||'')
  const refresh=useCallback(async()=>{
    const seq=++request.current
    setLoading(true);setRegisterError(false);setExpanded(null)
    try{
      const {data,error}=await aurekaSupabase.rpc('aureka_manage_public_portal_snapshots')
      if(seq!==request.current)return
      if(error)throw error
      if(!Array.isArray(data))throw new Error('Register publikasi belum dapat dibaca.')
      setSnapshots(data as Snapshot[])
    }catch(e){
      if(seq!==request.current)return
      setSnapshots([]);setRegisterError(true)
      throw e
    }finally{if(seq===request.current)setLoading(false)}
  },[])
  useEffect(()=>{
    void refresh().catch(()=>{})
    return()=>{request.current++}
  },[refresh])
  const generate=async()=>{
    if(!canStage||busy)return
    setPreview(null);setError('');setNotice('')
    const match=domain==='inm'?/^(20\d{2})-(0[1-9]|1[0-2])$/.exec(period):/^(20\d{2})$/.exec(period)
    if(!match){setError(domain==='inm'?'Pilih periode YYYY-MM.':'Pilih tahun YYYY.');return}
    setBusy(true)
    try{
      const payload=await readCurrentPayload(domain,period)
      setPreview({domain,period,payload})
    }catch(e){setError(e instanceof Error?e.message:'Sumber belum dapat dibaca.')}
    finally{setBusy(false)}
  }

  const stage=async()=>{
    if(!canStage||busy||!currentPreview)return
    setNotice('');setError('')
    const payload=currentPreview.payload
    setBusy(true)
    try{
      const fresh=await readCurrentPayload(domain,period)
      if(!publicationPayloadMatches(payload,fresh)){setPreview({domain,period,payload:fresh});throw new Error('Data sumber berubah. Tinjau ulang pratinjau sebelum mengajukan.')}
      const {data,error}=await aurekaSupabase.rpc('aureka_stage_public_portal_snapshot',{
        p_domain:domain,p_period_label:period.trim(),p_payload:payload
      })
      if(error)throw error
      if(typeof data!=='string'||!data.trim())throw new Error('Penyimpanan draf belum dikonfirmasi.')
      setPreview(null)
      await refresh()
      setNotice('Draf berhasil diajukan. Data belum tayang dan membutuhkan persetujuan pejabat berbeda.')
    }catch(e){setError(e instanceof Error?e.message:'Gagal menyimpan draf publikasi.')}
    finally{setBusy(false)}
  }
  const decide=async(item:Snapshot,action:'approve'|'withdraw')=>{
    if(!canApprove||busy||loading||registerError||mutation.current)return
    if(action==='approve'&&(item.status!=='draft'||item.created_by===userId)||action==='withdraw'&&item.status!=='published')return
    mutation.current=true
    try{
    if (!(await aurekaConfirm(
      action === 'approve' ? 'Snapshot lama pada domain yang sama akan digantikan.' : 'Snapshot ini akan ditarik dari portal.',
      { title: action === 'approve' ? 'Setujui publikasi?' : 'Tarik publikasi?', confirmLabel: action === 'approve' ? 'Publikasikan' : 'Tarik publikasi', danger: action === 'withdraw' },
    ))) return
    setNotice('');setError('');setBusy(true)
    try{
      if(action==='approve'){
        const fresh=await readCurrentPayload(item.domain,item.period)
        if(!publicationPayloadMatches(item.payload,fresh))throw new Error('Draf berbeda dari data sumber terkini. Buat draf baru dan tinjau kembali sebelum publikasi.')
      }
      const name=action==='approve'?'aureka_approve_public_portal_snapshot':'aureka_withdraw_public_portal_snapshot'
      const {data,error}=await aurekaSupabase.rpc(name,{p_snapshot_id:item.id})
      if(error)throw error
      if(data!==true){
        await refresh()
        setError('Status snapshot sudah berubah atau tindakan belum dikonfirmasi. Periksa register publikasi.')
        return
      }
      await refresh().catch(()=>setError('Tindakan berhasil. Muat ulang register untuk melihat status terbaru.'))
      setNotice(action==='approve'?'Snapshot berhasil dipublikasikan.':'Snapshot berhasil ditarik dari portal.')
    }catch(e){setError(e instanceof Error?e.message:'Tindakan belum berhasil.')}
    }finally{mutation.current=false;setBusy(false)}
  }
  const filtered=snapshots.filter(item=>(statusFilter==='all'||item.status===statusFilter)&&[TYPES[item.domain],item.period,item.status].join(' ').toLocaleLowerCase('id-ID').includes(search.trim().toLocaleLowerCase('id-ID')))
  if(!canStage)return null
  const draftPanel=<div className="aurekaPublishPanel">
        <h3>Buat draf terverifikasi</h3>
        <div className="aurekaPublishFields">
          <label>Domain publikasi
            <select value={domain} disabled={busy} onChange={e=>{const next=e.target.value as Domain;setDomain(next);setPeriod(next==='inm'?currentPeriod():currentPeriod().slice(0,4));setPreview(null)}}>
              <option value="inm">Indikator Nasional Mutu</option><option value="safety">Keselamatan Pasien</option><option value="risk">Manajemen Risiko</option>
            </select>
          </label>
          <label>Periode laporan
            <input type="text" value={period} maxLength={7} disabled={busy} onChange={e=>{setPeriod(e.target.value);setPreview(null)}} placeholder={domain==='inm'?'2026-11':'2026'}/>
          </label>
        </div>
        <button type="button" className="aurekaPublishPrimary" disabled={busy} onClick={()=>void generate()}>{busy?'Memproses…':'Ambil data dari modul sumber'}</button>
        {currentPreview&&<div className="aurekaPublishHistory"><article><strong>Pratinjau · {currentPreview.period}</strong><p>Angka tidak dapat diedit. Data yang tidak memenuhi kelengkapan dan privasi tidak ditampilkan.</p><PayloadReview payload={currentPreview.payload}/></article></div>}
        <p className="aurekaPublishNote">Informasi tidak boleh memuat nama pasien, petugas, lokasi sensitif, kronologi kasus, atau sumber identifikasi personal. Pembuat draf tidak dapat menyetujui drafnya sendiri.</p>
        <button type="button" className="aurekaPublishPrimary" disabled={busy||!currentPreview} onClick={()=>void stage()}>{busy?'Memproses…':'Ajukan draf untuk persetujuan'}</button>
      </div>
  const registerPanel=<div className="aurekaPublishPanel">
        <div className="aurekaPublishReviewTitle"><h3>Register publikasi</h3><button type="button" className="aurekaPublishGhost" disabled={busy||loading} onClick={()=>void refresh().catch(()=>{})}>Muat ulang</button></div>
        {dataFirst&&<div className="aurekaPublishFields"><label>Cari domain atau periode<input value={search} onChange={e=>{setSearch(e.target.value);setExpanded(null)}} placeholder="Contoh: 2026-11"/></label><label>Status<select value={statusFilter} onChange={e=>{setStatusFilter(e.target.value);setExpanded(null)}}><option value="all">Semua status</option><option value="draft">Menunggu tinjauan</option><option value="published">Tayang</option><option value="superseded">Digantikan</option><option value="withdrawn">Ditarik</option></select></label></div>}
        {loading?<p role="status">Memuat register publikasi…</p>:registerError?<p role="alert">Register publikasi belum dapat dibaca. Gunakan Muat ulang; status tayang tidak dapat dipastikan.</p>:snapshots.length===0?<p className="aurekaPublishNote">Belum ada snapshot terdaftar. Data publik tetap kosong sampai ada persetujuan.</p>:
          dataFirst?<WorkspaceTableViewport label="Register snapshot publikasi" dataFirst><table className="aurekaPublicationTable"><thead><tr><th scope="col">Domain / periode</th><th scope="col">Status</th><th scope="col">Dibuat / tayang</th><th scope="col">Tindakan</th></tr></thead><tbody>{filtered.map(item=><Fragment key={item.id}><tr><td><strong>{TYPES[item.domain]}</strong><small>{item.period}</small></td><td><PublicationState status={item.status}/></td><td>{dateLabel(item.created_at)}<small>Tayang: {dateLabel(item.published_at)}</small></td><td><div className="aurekaPublishHistoryActions"><button type="button" className="aurekaPublishGhost" aria-expanded={expanded===item.id} onClick={()=>setExpanded(v=>v===item.id?null:item.id)}>Tinjau data</button>{item.status==='draft'&&canApprove&&item.created_by!==userId&&<button className="aurekaPublishPrimary" type="button" disabled={busy} onClick={()=>void decide(item,'approve')}>Setujui dan terbitkan</button>}{item.status==='draft'&&item.created_by===userId&&<span className="aurekaPublishNote">Menunggu penyetuju berbeda</span>}{item.status==='published'&&canApprove&&<button className="aurekaPublishGhost" type="button" disabled={busy} onClick={()=>void decide(item,'withdraw')}>Tarik publikasi</button>}</div></td></tr>{expanded===item.id&&<tr><td colSpan={4}><PayloadReview payload={item.payload}/></td></tr>}</Fragment>)}{!filtered.length&&<tr><td colSpan={4}>Tidak ada snapshot sesuai filter.</td></tr>}</tbody></table></WorkspaceTableViewport>:<div className="aurekaPublishHistory">
            {snapshots.map(item=><article key={item.id}>
              <div className="aurekaPublishHistoryHeader"><strong>{TYPES[item.domain]} · {item.period}</strong><PublicationState status={item.status}/></div>
              <p>{item.status==='draft'?'Diajukan':'Dibuat'} {dateLabel(item.created_at)} · {Object.values(item.payload).reduce<number>((n,v)=>n+(Array.isArray(v)?v.length:0),0)} kelompok data</p>
              <details><summary>Tinjau data dan sumber</summary><PayloadReview payload={item.payload}/></details>
              <div className="aurekaPublishHistoryActions">
                {item.status==='draft'&&canApprove&&item.created_by!==userId&&<button className="aurekaPublishPrimary" type="button" disabled={busy} onClick={()=>void decide(item,'approve')}>Setujui dan terbitkan</button>}
                {item.status==='draft'&&item.created_by===userId&&<span className="aurekaPublishNote">Menunggu penyetuju berbeda</span>}
                {item.status==='published'&&canApprove&&<button className="aurekaPublishGhost" type="button" disabled={busy} onClick={()=>void decide(item,'withdraw')}>Tarik publikasi</button>}
              </div>
            </article>)}
          </div>}
      </div>
  return <section className="aurekaPublishDesk" data-continuum-publication={dataFirst||undefined} aria-label="Konsol publikasi publik">
    <div className="aurekaPublishIntro">

      <h2>Public Publication Desk</h2>
      <p>Susun dan setujui data yang layak tayang untuk masyarakat. Pratinjau otomatis dari modul sumber. Draf tidak otomatis menjadi publik.</p>
    </div>
    {!!error&&<p className="aurekaPublishAlert aurekaPublishError" role="alert">{error}</p>}
    {!!notice&&<p className="aurekaPublishAlert" role="status">{notice}</p>}
    <div className="aurekaPublishGrid">{dataFirst?<>{registerPanel}{draftPanel}</>:<>{draftPanel}{registerPanel}</>}</div>
  </section>
}
