'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { aurekaSupabase } from '@/lib/aureka/supabase'
import { toUserFacingError } from '@/lib/ui/error-feedback'
import AurekaModal from '@/components/ui/AurekaModal'
import WorkspaceTableViewport from '@/components/workspace/WorkspaceTableViewport'
import ContinuumSummary from '@/components/workspace/ContinuumSummary'
import ContinuumReadGrid from '@/components/workspace/ContinuumReadGrid'
import GovernanceWorkflowStudio from '@/components/governance/GovernanceWorkflowStudio'
import ContinuumReadTable,{type ReadTableColumn} from '@/components/workspace/ContinuumReadTable'
import type {ReadGridColumn} from '@/lib/aureka/read-grid'
import {useLatestWorkspaceRequest} from '@/lib/ui/use-latest-workspace-request'
import {scopedGovernanceActions,governanceReview} from '@/lib/aureka/governance-review'
import AggregateReportStudio from '@/components/workspace/AggregateReportStudio'
import ImprovementSourcePanel from '@/components/governance/ImprovementSourcePanel'

type Room = { id: number; name: string }
type Issuer = 'DEWAN_PENGAWAS'|'DIREKTUR'|'KETUA_PMKP'|'KABID'
type Level = 'DEWAN_PENGAWAS'|'DIREKTUR'|'KABID'|'UNIT'
type Method = 'PDSA'|'PDCA'
type Recommendation = { id:string; code:string; source:string; issued_by_level:Issuer; title:string; description:string; priority:string; program_year:number; given_by_name:string|null; given_at:string; status:string }
type Evaluation = { result:string; decision:string; note:string; evaluator_name:string|null; evaluated_at:string }
type Action = { id:string; recommendation_id:string|null; title:string; description:string; responsible_level:Level; assigned_to_name:string|null; assigned_room_id:number|null; room_name:string|null; due_date:string|null; expected_output:string; status:string; progress_note:string; evidence_url:string|null; improvement_method:Method; cycle_plan:string; cycle_do:string; cycle_study_check:string; cycle_act:string; last_evaluation:Evaluation|null }
type Payload = { role:string; can_manage:boolean; can_evaluate:boolean; recommendations:Recommendation[]; actions:Action[] }
type IssuerFilter = 'ALL'|Issuer

const ISSUER_LABEL:Record<Issuer,string>={DEWAN_PENGAWAS:'Dewan Pengawas',DIREKTUR:'Direktur',KETUA_PMKP:'Ketua PMKP',KABID:'Kepala Bidang'}
const LEVEL_LABEL:Record<Level,string>={DEWAN_PENGAWAS:'Dewan Pengawas',DIREKTUR:'Direktur',KABID:'Kepala Bidang',UNIT:'Unit'}
const STATUS_LABEL:Record<string,string>={terbuka:'Terbuka',berjalan:'Berjalan',selesai:'Selesai · menunggu verifikasi',terverifikasi:'Terverifikasi efektif',dibatalkan:'Dibatalkan'}
const SOURCE_LABEL:Record<string,string>={ketua_pmkp:'Pembahasan internal PMKP',audit:'Hasil audit',risiko:'Manajemen risiko',insiden:'Insiden keselamatan pasien',program:'Program kerja',lainnya:'Lainnya'}
const fmtDate=(v?:string|null)=>(v?new Date(v.length===10?v+'T12:00:00':v).toLocaleDateString('id-ID',{day:'2-digit',month:'short',year:'numeric'}):'-')
const overdue=(a:Action)=>Boolean(a.due_date&&!['terverifikasi','dibatalkan','selesai'].includes(a.status)&&a.due_date<new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Pontianak',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()))
const suggestMethod=(text:string):Method=>/\b(pasien|klinis|clinical|indikator|mutu|outcome|insiden|keselamatan|infeksi|jatuh|mortalitas|stroke|sepsis|hand hygiene|kepatuhan|angka|rate|readmission)\b/i.test(text)?'PDSA':/\b(sop|kebijakan|administrasi|alur|prosedur|dokumentasi|jadwal|formulir|standarisasi|standar proses)\b/i.test(text)?'PDCA':'PDSA'

export default function GovernanceProgramWorkspace({rooms,dataFirst=false}:{rooms:Room[];dataFirst?:boolean}) {
  const [showList,setShowList]=useState(false)
  const listVisible=dataFirst||showList
  const [year,setYear]=useState(new Date().getFullYear())
  const [issuerFilter,setIssuerFilter]=useState<IssuerFilter>('ALL')
  const [data,setData]=useState<Payload|null>(null)
  const [reading,setLoading]=useState(true)
  const [loadedYear,setLoadedYear]=useState<number|null>(null)
  const [snapshot,setSnapshot]=useState<string|null>(null)
  const loading=reading||loadedYear!==year
  const beginLoad=useLatestWorkspaceRequest(String(year))
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [busy,setBusy]=useState(false)
  const [methodManuallySet,setMethodManuallySet]=useState(false)
  const [recDraft,setRecDraft]=useState<Partial<Recommendation>|null>(null)
  const [actDraft,setActDraft]=useState<Partial<Action>|null>(null)
  const [progress,setProgress]=useState<Action|null>(null)
  const [evalFor,setEvalFor]=useState<Action|null>(null)
  const [evalForm,setEvalForm]=useState({result:'efektif',decision:'ditutup',note:'',evidence_url:''})

  const load=useCallback(async()=>{
    const isCurrent=beginLoad()
    if(!isCurrent)return
    setLoading(true);setError('');setSnapshot(null)
    try{
      const {data:d,error:e}=await aurekaSupabase.rpc('aureka_gov_program_list',{p_year:year})
      if(!isCurrent())return
      if(e)throw e
      if(!d||!Array.isArray(d.recommendations)||!Array.isArray(d.actions))throw new Error('Hasil rekomendasi dan RTL tidak lengkap.')
      setData(d as Payload);setSnapshot(new Date().toISOString())
    }catch(cause){
      if(isCurrent()){setData(null);setError(toUserFacingError(cause,{fallback:'Data rekomendasi dan RTL belum dapat dimuat.'}))}
    }finally{if(isCurrent()){setLoadedYear(year);setLoading(false)}}
  },[year,beginLoad])
  useEffect(()=>{void load()},[load])

  const run=async(fn:()=>PromiseLike<{error:{message:string}|null}>,ok:string)=>{
    setBusy(true);setNotice('');setError('')
    try{
      const {error:e}=await fn()
      if(e){setError(toUserFacingError(e as Error,{fallback:'Perubahan belum tersimpan.'}));return false}
      setNotice(ok);await load();return true
    }catch{setError('Status penyimpanan belum dapat dipastikan. Periksa data server sebelum mengirim ulang.');return false}
    finally{setBusy(false)}
  }

  const canManage=!loading&&Boolean(data?.can_manage)
  const canEvaluate=!loading&&Boolean(data?.can_evaluate)
  const recommendations=useMemo(()=>(data?.recommendations??[]).filter(r=>issuerFilter==='ALL'||r.issued_by_level===issuerFilter),[data,issuerFilter])
  const actions=useMemo(()=>(data?.actions??[]),[data])
  const recTitle=useMemo(()=>new Map((data?.recommendations??[]).map(r=>[r.id,r.code+' · '+r.title])),[data])
  const orphanActions=actions.filter(a=>!a.recommendation_id)
  const scopedActions=useMemo(()=>scopedGovernanceActions(actions,recommendations.map(r=>r.id)),[actions,recommendations])
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Pontianak',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
  const review=governanceReview(scopedActions,today)
  const canUpdateProgress=(a:Action)=>canManage||data?.role===a.responsible_level||(data?.role==='PIC'&&a.responsible_level==='UNIT')
  const openAction=(seed:Partial<Action>={})=>{
    const rec=data?.recommendations.find(r=>r.id===seed.recommendation_id)
    const method=suggestMethod([rec?.title,rec?.description,seed.title,seed.description].filter(Boolean).join(' '))
    setMethodManuallySet(Boolean(seed.id&&seed.improvement_method));setActDraft({responsible_level:'KABID',improvement_method:method,cycle_plan:'',cycle_do:'',cycle_study_check:'',cycle_act:'',...seed})
  }

  const actionTable=(list:Action[])=><WorkspaceTableViewport dataFirst={dataFirst} label="Rencana tindak lanjut" className="rmTableWrap"><table className="rmTable"><thead><tr><th>Tindak lanjut dan siklus perbaikan</th><th>Metode</th><th>Penanggung jawab</th><th>Tenggat</th><th>Status</th><th>Evaluasi</th><th>Aksi</th></tr></thead><tbody>
    {list.length?list.map(a=><tr key={a.id}>
      <td><b>{a.title}</b>{a.progress_note&&<small className="rmCellSmall">Progres: {a.progress_note}</small>}
        <details className="govCycleDetails"><summary>Lihat siklus {a.improvement_method||'PDSA'}</summary><div><b>Plan</b><p>{a.cycle_plan||'Belum diisi'}</p><b>Do</b><p>{a.cycle_do||'Belum diisi'}</p><b>{a.improvement_method==='PDCA'?'Check':'Study'}</b><p>{a.cycle_study_check||'Belum diisi'}</p><b>Act</b><p>{a.cycle_act||'Belum diisi'}</p></div></details>
      </td>
      <td><span className="govMethodTag">{a.improvement_method||'PDSA'}</span></td>
      <td>{LEVEL_LABEL[a.responsible_level]}{a.assigned_to_name&&<small className="rmCellSmall">{a.assigned_to_name}</small>}{a.room_name&&<small className="rmCellSmall">{a.room_name}</small>}</td>
      <td>{fmtDate(a.due_date)}{overdue(a)&&<small className="rmCellSmall govOverdue">Lewat tenggat</small>}</td>
      <td><span className={'govStatus '+a.status}>{STATUS_LABEL[a.status]||a.status}</span></td>
      <td>{a.last_evaluation?<><b>{a.last_evaluation.result.replace('_',' ')}</b><small className="rmCellSmall">{a.last_evaluation.decision} · {fmtDate(a.last_evaluation.evaluated_at)}</small></>:'-'}</td>
      <td><div className="rmActions">
        {canUpdateProgress(a)&&!['terverifikasi','dibatalkan'].includes(a.status)&&<button type="button" className="rmIconButton" onClick={()=>setProgress({...a})}>Progres</button>}
        {canManage&&a.status!=='terverifikasi'&&<button type="button" className="rmIconButton" onClick={()=>openAction({...a})}>Edit</button>}
        {canEvaluate&&a.status==='selesai'&&<button type="button" className="rmIconButton" onClick={()=>{setEvalFor(a);setEvalForm({result:'efektif',decision:'ditutup',note:'',evidence_url:a.evidence_url||''})}}>Evaluasi</button>}
      </div></td>
    </tr>):<tr><td colSpan={7}><div className="rmEmptySmall">Belum ada rencana tindak lanjut. Tekan "+ Tambah tindak lanjut" pada rekomendasi untuk menyusunnya.</div></td></tr>}
  </tbody></table></WorkspaceTableViewport>

  const display:readonly ReadTableColumn<Action>[]=[
    {id:'title',label:'Tindak lanjut',required:true,cell:a=><><b>{a.title}</b><small className="rmCellSmall">{a.recommendation_id?recTitle.get(a.recommendation_id)||'Induk tidak tersedia':'Tanpa rekomendasi induk'}</small>{a.progress_note&&<small className="rmCellSmall">Progres: {a.progress_note}</small>}<details className="govCycleDetails"><summary>Lihat siklus {a.improvement_method||'PDSA'}</summary><div><b>Plan</b><p>{a.cycle_plan||'Belum diisi'}</p><b>Do</b><p>{a.cycle_do||'Belum diisi'}</p><b>{a.improvement_method==='PDCA'?'Check':'Study'}</b><p>{a.cycle_study_check||'Belum diisi'}</p><b>Act</b><p>{a.cycle_act||'Belum diisi'}</p></div></details></>},
    {id:'method',label:'Metode',cell:a=><span className="govMethodTag">{a.improvement_method||'PDSA'}</span>},
    {id:'owner',label:'Penanggung jawab',required:true,cell:a=><>{LEVEL_LABEL[a.responsible_level]}{a.assigned_to_name&&<small className="rmCellSmall">{a.assigned_to_name}</small>}{a.room_name&&<small className="rmCellSmall">{a.room_name}</small>}</>},
    {id:'due',label:'Tenggat',required:true,cell:a=><>{fmtDate(a.due_date)}{overdue(a)&&<small className="rmCellSmall govOverdue">Lewat tenggat</small>}</>},
    {id:'status',label:'Status',required:true,cell:a=><span className={'govStatus '+a.status}>{STATUS_LABEL[a.status]||a.status}</span>},
    {id:'evaluation',label:'Evaluasi',cell:a=>a.last_evaluation?<><b>{a.last_evaluation.result.replace('_',' ')}</b><small className="rmCellSmall">{a.last_evaluation.decision} · {fmtDate(a.last_evaluation.evaluated_at)}</small></>:'-'},
    {id:'actions',label:'Aksi',required:true,cell:a=><div className="rmActions">
        {canUpdateProgress(a)&&!['terverifikasi','dibatalkan'].includes(a.status)&&<button type="button" className="rmIconButton" onClick={()=>setProgress({...a})}>Progres</button>}
        {canManage&&a.status!=='terverifikasi'&&<button type="button" className="rmIconButton" onClick={()=>openAction({...a})}>Edit</button>}
        {canEvaluate&&a.status==='selesai'&&<button type="button" className="rmIconButton" onClick={()=>{setEvalFor(a);setEvalForm({result:'efektif',decision:'ditutup',note:'',evidence_url:a.evidence_url||''})}}>Evaluasi</button>}
      </div>}
  ]
  const columns:readonly ReadGridColumn<Action>[]=[
    {id:'title',label:'Tindak lanjut',value:a=>a.title},{id:'method',label:'Metode',value:a=>a.improvement_method},{id:'owner',label:'Penanggung jawab',value:a=>[LEVEL_LABEL[a.responsible_level],a.assigned_to_name,a.room_name].filter(Boolean).join(' · ')},{id:'due',label:'Tenggat',value:a=>a.due_date,filter:{kind:'date'}},{id:'status',label:'Status',value:a=>STATUS_LABEL[a.status]||a.status,filter:{kind:'enum',options:Object.values(STATUS_LABEL)}}
  ]
  const selectedLabel=issuerFilter==='ALL'?'Semua pemberi rekomendasi':ISSUER_LABEL[issuerFilter]
  return <section className="rmPanel govWorkspace" aria-label="Rekomendasi dan rencana tindak lanjut">
    <div className="rmSectionHead"><div><h3>Rekomendasi dan Rencana Tindak Lanjut</h3><p>Satu daftar terpadu. Filter berdasarkan pihak pemberi rekomendasi; setiap tindak lanjut wajib memiliki siklus perbaikan PDCA atau PDSA.</p></div>
      <div className="govHeadTools">
        <label className="govYear">Pemberi rekomendasi <select value={issuerFilter} onChange={e=>setIssuerFilter(e.target.value as IssuerFilter)}><option value="ALL">Semua</option><option value="DEWAN_PENGAWAS">Dewan Pengawas</option><option value="DIREKTUR">Direktur</option><option value="KETUA_PMKP">Ketua PMKP</option><option value="KABID">Kepala Bidang</option></select></label>
        <label className="govYear">Tahun <select value={year} disabled={busy||!!recDraft||!!actDraft||!!progress||!!evalFor} onChange={e=>{setNotice('');setYear(Number(e.target.value))}}>{[0,1,2].map(d=>new Date().getFullYear()+1-d).map(y=><option key={y} value={y}>{y}</option>)}</select></label>
        {listVisible&&canManage&&<><button type="button" className="rmButton primary" onClick={()=>setRecDraft({source:'lainnya',issued_by_level:'KETUA_PMKP',priority:'sedang',program_year:year,given_at:new Date().toISOString().slice(0,10)})}>+ Rekomendasi</button><button type="button" className="rmButton" onClick={()=>openAction()}>+ Tindak lanjut</button></>}
      </div>
    </div>
    {error&&<div className="rmNotice error" role="alert"><span>Perlu perhatian</span><p>{error}</p></div>}
    {notice&&<div className="rmNotice" role="status"><span>Informasi</span><p>{notice}</p></div>}
    {loading?<div className="rmLoading"><span className="rmSpinner"/>Memuat…</div>:data&&<>
      <ContinuumSummary enabled={dataFirst} label="Ringkasan dan visual monitoring RTL"><div className="rmKpis">
        <div className="rmKpi"><span>Rekomendasi · {selectedLabel}</span><strong>{recommendations.length}</strong></div>
        <div className="rmKpi"><span>Rencana tindak lanjut</span><strong>{scopedActions.length}</strong></div>
        <div className="rmKpi"><span>Lewat tenggat</span><strong>{review.overdue}</strong></div>
        <div className="rmKpi"><span>Menunggu verifikasi</span><strong>{scopedActions.filter(a=>a.status==='selesai').length}</strong></div>
        <div className="rmKpi"><span>Terverifikasi efektif</span><strong>{scopedActions.filter(a=>a.status==='terverifikasi').length}</strong></div>
      </div>
      <section className="govVisualSummary" aria-label="Visual monitoring rekomendasi dan rencana tindak lanjut">
        <div className="govVisualHead"><div><span className="rmEyebrow">Monitoring pelaksanaan</span><h4>Alur penyelesaian rekomendasi</h4><p>Distribusi status RTL pada tahun dan filter pemberi rekomendasi yang sedang dipilih.</p></div><span className="govVisualTotal">{scopedActions.length} RTL</span></div>
        <div className="govVisualBars">{[
          ['Terbuka', 'terbuka'],['Berjalan','berjalan'],['Menunggu verifikasi','selesai'],['Terverifikasi efektif','terverifikasi'],['Dibatalkan','dibatalkan']
        ].map(([label,status])=>{const scoped=scopedActions;const n=scoped.filter(a=>a.status===status).length;const pct=scoped.length?n/scoped.length*100:0;return <div className="govVisualRow" key={status}><div><span>{label}</span><b>{n} · {pct.toFixed(1).replace('.',',')}%</b></div><div className="govVisualTrack"><i style={{width:pct+'%'}}/></div></div>})}
        </div>
        <div className="govVisualFoot"><span>Lewat tenggat: <b>{review.overdue}</b></span><span>Belum terhubung rekomendasi: <b>{orphanActions.length}</b></span><span>Metode: <b>PDSA / PDCA</b></span></div>
      </section></ContinuumSummary>
      {!dataFirst&&<div className="govHeadTools">
        <button type="button" className={'rmButton'+(showList?'':' primary')} onClick={()=>setShowList(!showList)}>{showList?'Kembali ke ringkasan RTL':'Lihat RTL'}</button>
      </div>}
      {dataFirst&&snapshot&&<details data-governance-review><summary>Skill · Tinjauan tindak lanjut</summary><p>Jumlah dari hasil RPC dan filter pemberi rekomendasi, termasuk RTL tanpa induk. Tidak menyimpulkan efektivitas atau mengubah status.</p><AggregateReportStudio key={snapshot+issuerFilter} report={{title:'Draf tinjauan tindak lanjut',source:'aureka_gov_program_list',scope:year+' · '+selectedLabel+' · termasuk tanpa induk',snapshot,method:'Hitung status tersimpan, tanggal tenggat Asia/Pontianak, dan kelengkapan empat tahap siklus.',limitation:'Kelengkapan teks bukan bukti efektivitas. Hanya RTL yang dimuat dan sesuai cakupan, termasuk tanpa induk. Tidak mengandung identitas atau rincian kasus.',metrics:[['RTL dalam cakupan',review.total],['Lewat tenggat',review.overdue],['Aktif tanpa tenggat',review.withoutDue],['Tanpa rekomendasi induk',review.unlinked],['Siklus belum lengkap',review.incompleteCycle]],details:[...review.status.map(s=>[STATUS_LABEL[s.status]||s.status,s.count] as const),['Status lain',review.other]]}}/></details>}
      {dataFirst&&listVisible&&snapshot&&!error&&<GovernanceWorkflowStudio key={snapshot+'|'+issuerFilter} actions={scopedActions} scope={year+' · '+selectedLabel} snapshot={snapshot} busy={busy||loading||!!recDraft||!!actDraft||!!progress||!!evalFor} canProgress={a=>canUpdateProgress(a)&&!['terverifikasi','dibatalkan'].includes(a.status)} canEdit={a=>canManage&&a.status!=='terverifikasi'} canEvaluate={a=>canEvaluate&&a.status==='selesai'} onProgress={a=>setProgress({...a})} onEdit={a=>openAction({...a})} onEvaluate={a=>{setEvalFor(a);setEvalForm({result:'efektif',decision:'ditutup',note:'',evidence_url:a.evidence_url||''})}}/>}
      {canManage&&listVisible&&<ImprovementSourcePanel key={year+'|'+issuerFilter} actions={scopedActions.map(a=>({id:a.id,title:a.title,status:a.status}))}/>}
      {listVisible&&<><div className="govRecList">
        {dataFirst&&<ContinuumReadGrid key={year+'|'+issuerFilter} rows={scopedActions} columns={columns} display={display} label="Register RTL terpadu">{(page,filtered,keys)=><WorkspaceTableViewport dataFirst label="Register RTL terpadu" className="rmTableWrap"><ContinuumReadTable rows={page} columns={display} keys={keys} rowKey={a=>a.id} className="rmTable" disableDomSort empty={filtered?'Tidak ada RTL sesuai pencarian.':'Belum ada RTL pada cakupan ini.'}/></WorkspaceTableViewport>}</ContinuumReadGrid>}
        {dataFirst&&<p>Daftar mencakup RTL tanpa rekomendasi induk. Rekomendasi induk tetap dapat dibuka di bawah.</p>}
        <ContinuumSummary enabled={dataFirst} label="Rekomendasi induk dan daftar per rekomendasi">
        {recommendations.length?recommendations.map(r=>{
          const kids=actions.filter(a=>a.recommendation_id===r.id)
          return <article key={r.id} className="govRec">
            <header><div><span className="govCode">{r.code}</span><h4>{r.title}</h4><small>{ISSUER_LABEL[r.issued_by_level]||r.issued_by_level} · {r.given_by_name||ISSUER_LABEL[r.issued_by_level]} · {fmtDate(r.given_at)} · {SOURCE_LABEL[r.source]||r.source} · Prioritas {r.priority}</small></div>
              {canManage&&<button type="button" className="rmIconButton" onClick={()=>setRecDraft({...r})}>Edit</button>}
            </header>
            {r.description&&<p>{r.description}</p>}
            {kids.length?actionTable(kids):<div className="rmEmptySmall">Belum ada rencana tindak lanjut untuk rekomendasi ini.{canManage&&<> <button type="button" className="textButton" onClick={()=>openAction({recommendation_id:r.id})}>Tambah tindak lanjut</button></>}</div>}
            {canManage&&kids.length>0&&<button type="button" className="textButton" onClick={()=>openAction({recommendation_id:r.id})}>+ Tambah tindak lanjut</button>}
          </article>
        }):<div className="rmEmptySmall">Belum ada rekomendasi untuk filter {selectedLabel.toLowerCase()} pada tahun {year}.</div>}
      </ContinuumSummary></div>
      {!dataFirst&&orphanActions.length>0&&<section className="govOrphanActions"><h4>Tindak lanjut tanpa rekomendasi induk</h4>{actionTable(orphanActions)}</section>}</>}
    </>}

    <AurekaModal open={Boolean(recDraft)} title={recDraft?.id?'Edit rekomendasi':'Rekomendasi baru'} subtitle="Pihak pemberi rekomendasi dan sumber masalah dicatat terpisah." closeDisabled={busy} onClose={()=>setRecDraft(null)}
      footer={<><button type="button" className="akBtn akBtnGhost" onClick={()=>setRecDraft(null)}>Batal</button><button type="button" className="akBtn akBtnPrimary" disabled={busy||!recDraft?.title||recDraft.title.trim().length<5} onClick={async()=>{if(await run(()=>aurekaSupabase.rpc('aureka_gov_save_recommendation',{p:recDraft}),'Rekomendasi tersimpan.'))setRecDraft(null)}}>{busy?'Menyimpan…':'Simpan'}</button></>}>
      {recDraft&&<div className="govForm">
        <label>Judul rekomendasi<input value={recDraft.title||''} onChange={e=>setRecDraft({...recDraft,title:e.target.value})} placeholder="Tuliskan rekomendasi atau masalah yang perlu ditangani"/></label>
        <label>Uraian / masalah yang diangkat<textarea rows={4} value={recDraft.description||''} onChange={e=>setRecDraft({...recDraft,description:e.target.value})}/></label>
        <div className="govFormRow">
          <label>Pemberi rekomendasi<select value={recDraft.issued_by_level||'KETUA_PMKP'} onChange={e=>setRecDraft({...recDraft,issued_by_level:e.target.value as Issuer})}><option value="DEWAN_PENGAWAS">Dewan Pengawas</option><option value="DIREKTUR">Direktur</option><option value="KETUA_PMKP">Ketua PMKP</option><option value="KABID">Kepala Bidang</option></select></label>
          <label>Kategori sumber<select value={recDraft.source||'ketua_pmkp'} onChange={e=>setRecDraft({...recDraft,source:e.target.value})}>{Object.entries(SOURCE_LABEL).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        </div>
        <div className="govFormRow">
          <label>Prioritas<select value={recDraft.priority||'sedang'} onChange={e=>setRecDraft({...recDraft,priority:e.target.value})}><option value="tinggi">Tinggi</option><option value="sedang">Sedang</option><option value="rendah">Rendah</option></select></label>
          <label>Nama pemberi rekomendasi<input value={recDraft.given_by_name||''} onChange={e=>setRecDraft({...recDraft,given_by_name:e.target.value})} placeholder={ISSUER_LABEL[(recDraft.issued_by_level||'KETUA_PMKP') as Issuer]}/></label>
        </div>
        <div className="govFormRow">
          <label>Tahun program<input type="number" value={recDraft.program_year||year} onChange={e=>setRecDraft({...recDraft,program_year:Number(e.target.value)})}/></label>
          <label>Tanggal rekomendasi<input type="date" value={recDraft.given_at||''} onChange={e=>setRecDraft({...recDraft,given_at:e.target.value})}/></label>
        </div>
        {recDraft.id&&<label>Status<select value={recDraft.status||'aktif'} onChange={e=>setRecDraft({...recDraft,status:e.target.value})}><option value="aktif">Aktif</option><option value="selesai">Selesai</option><option value="dibatalkan">Dibatalkan</option></select></label>}
      </div>}
    </AurekaModal>

    <AurekaModal open={Boolean(actDraft)} title={actDraft?.id?'Edit rencana tindak lanjut':'Rencana tindak lanjut baru'} subtitle="Pilih metode berdasarkan karakter masalah, lalu lengkapi empat tahap siklus." closeDisabled={busy} onClose={()=>setActDraft(null)}
      footer={<><button type="button" className="akBtn akBtnGhost" onClick={()=>setActDraft(null)}>Batal</button><button type="button" className="akBtn akBtnPrimary" disabled={busy||!actDraft?.title||actDraft.title.trim().length<5||(!actDraft.id&&![actDraft.cycle_plan,actDraft.cycle_do,actDraft.cycle_study_check,actDraft.cycle_act].every(x=>String(x||'').trim().length>=5))} onClick={async()=>{if(await run(()=>aurekaSupabase.rpc('aureka_gov_save_action',{p:actDraft}),'Rencana tindak lanjut tersimpan.'))setActDraft(null)}}>{busy?'Menyimpan…':'Simpan RTL'}</button></>}>
      {actDraft&&<div className="govForm">
        <label>Rekomendasi induk<select value={actDraft.recommendation_id||''} onChange={e=>{setMethodManuallySet(false);const rec=data?.recommendations.find(r=>r.id===e.target.value);setActDraft({...actDraft,recommendation_id:e.target.value||null,improvement_method:suggestMethod([rec?.title,rec?.description,actDraft.title,actDraft.description].filter(Boolean).join(' '))})}}><option value="">Tanpa rekomendasi</option>{(data?.recommendations??[]).map(r=><option key={r.id} value={r.id}>{r.code} · {r.title}</option>)}</select></label>
        <label>Rencana tindak lanjut<input value={actDraft.title||''} onChange={e=>setActDraft({...actDraft,title:e.target.value,...(!methodManuallySet?{improvement_method:suggestMethod([e.target.value,actDraft.description,data?.recommendations.find(r=>r.id===actDraft.recommendation_id)?.title,data?.recommendations.find(r=>r.id===actDraft.recommendation_id)?.description].filter(Boolean).join(' '))}:{})})} placeholder="Rumusan intervensi/perubahan yang akan dilakukan"/></label>
        <label>Uraian<textarea rows={3} value={actDraft.description||''} onChange={e=>setActDraft({...actDraft,description:e.target.value,...(!methodManuallySet?{improvement_method:suggestMethod([actDraft.title,e.target.value,data?.recommendations.find(r=>r.id===actDraft.recommendation_id)?.title,data?.recommendations.find(r=>r.id===actDraft.recommendation_id)?.description].filter(Boolean).join(' '))}:{})})}/></label>
        <div className="govFormRow">
          <label>Metode perbaikan<select value={actDraft.improvement_method||'PDSA'} onChange={e=>{setMethodManuallySet(true);setActDraft({...actDraft,improvement_method:e.target.value as Method})}}><option value="PDSA">PDSA · uji perubahan berbasis data</option><option value="PDCA">PDCA · kendali dan standardisasi proses</option></select></label>
          <label>Level penanggung jawab<select value={actDraft.responsible_level||'KABID'} onChange={e=>setActDraft({...actDraft,responsible_level:e.target.value as Level})}>{(Object.keys(LEVEL_LABEL) as Level[]).map(k=><option key={k} value={k}>{LEVEL_LABEL[k]}</option>)}</select></label>
        </div>
        <div className="rmNotice"><span>{actDraft.improvement_method==='PDCA'?'PDCA disarankan untuk standardisasi dan kendali proses.':'PDSA disarankan untuk uji perubahan, pembelajaran, dan pengukuran hasil.'}</span><p>{actDraft.improvement_method==='PDCA'?'Plan–Do–Check–Act: rencanakan standar, jalankan, periksa kesesuaian, lalu tindak lanjuti.':'Plan–Do–Study–Act: rumuskan hipotesis, uji perubahan, pelajari data, lalu adopsi/adaptasi/hentikan.'}</p></div>
        <label>Plan · Rencana dan prediksi hasil<textarea rows={3} value={actDraft.cycle_plan||''} onChange={e=>setActDraft({...actDraft,cycle_plan:e.target.value})} placeholder="Masalah, baseline, tujuan terukur, intervensi, hipotesis/prediksi, dan ukuran proses/outcome."/></label>
        <label>Do · Pelaksanaan uji perubahan<textarea rows={3} value={actDraft.cycle_do||''} onChange={e=>setActDraft({...actDraft,cycle_do:e.target.value})} placeholder="Siapa melakukan apa, kapan, di unit mana, dan bagaimana bukti pelaksanaan dicatat."/></label>
        <label>{actDraft.improvement_method==='PDCA'?'Check':'Study'} · Analisis hasil<textarea rows={3} value={actDraft.cycle_study_check||''} onChange={e=>setActDraft({...actDraft,cycle_study_check:e.target.value})} placeholder="Bandingkan data sebelum-sesudah dengan target; analisis variasi, hambatan, dan efek yang tidak diharapkan."/></label>
        <label>Act · Keputusan dan tindak lanjut<textarea rows={3} value={actDraft.cycle_act||''} onChange={e=>setActDraft({...actDraft,cycle_act:e.target.value})} placeholder="Adopsi, adaptasi, atau hentikan; tetapkan penanggung jawab, standardisasi, dan siklus berikutnya."/></label>
        <div className="govFormRow">
          <label>Nama penanggung jawab<input value={actDraft.assigned_to_name||''} onChange={e=>setActDraft({...actDraft,assigned_to_name:e.target.value})}/></label>
          <label>Unit<select value={actDraft.assigned_room_id??''} onChange={e=>setActDraft({...actDraft,assigned_room_id:e.target.value?Number(e.target.value):null})}><option value="">Rumah Sakit / lintas unit</option>{rooms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
        </div>
        <div className="govFormRow">
          <label>Tenggat<input type="date" value={actDraft.due_date||''} onChange={e=>setActDraft({...actDraft,due_date:e.target.value})}/></label>
          <label>Output yang diharapkan<input value={actDraft.expected_output||''} onChange={e=>setActDraft({...actDraft,expected_output:e.target.value})}/></label>
        </div>
      </div>}
    </AurekaModal>

    <AurekaModal open={Boolean(progress)} size="md" title="Perbarui progres" subtitle={progress?.title} closeDisabled={busy} onClose={()=>setProgress(null)}
      footer={<><button type="button" className="akBtn akBtnGhost" onClick={()=>setProgress(null)}>Batal</button><button type="button" className="akBtn akBtnPrimary" disabled={busy} onClick={async()=>{if(progress&&await run(()=>aurekaSupabase.rpc('aureka_gov_save_action',{p:{id:progress.id,status:progress.status,progress_note:progress.progress_note,evidence_url:progress.evidence_url}}),'Progres tersimpan.'))setProgress(null)}}>{busy?'Menyimpan…':'Simpan'}</button></>}>
      {progress&&<div className="govForm"><label>Status<select value={progress.status} onChange={e=>setProgress({...progress,status:e.target.value})}><option value="terbuka">Terbuka</option><option value="berjalan">Berjalan</option><option value="selesai">Selesai · ajukan verifikasi</option></select></label><label>Catatan progres<textarea rows={3} value={progress.progress_note} onChange={e=>setProgress({...progress,progress_note:e.target.value})}/></label><label>Tautan bukti<input value={progress.evidence_url||''} onChange={e=>setProgress({...progress,evidence_url:e.target.value})}/></label></div>}
    </AurekaModal>

    <AurekaModal open={Boolean(evalFor)} size="md" title="Evaluasi efektivitas" subtitle={evalFor?.title} closeDisabled={busy} onClose={()=>setEvalFor(null)}
      footer={<><button type="button" className="akBtn akBtnGhost" onClick={()=>setEvalFor(null)}>Batal</button><button type="button" className="akBtn akBtnPrimary" disabled={busy||evalForm.note.trim().length<10||(evalForm.decision==='ditutup'&&(evalForm.result!=='efektif'||!evalForm.evidence_url.trim()&&!evalFor?.evidence_url?.trim()||!evalFor?.expected_output?.trim()||![evalFor?.cycle_plan,evalFor?.cycle_do,evalFor?.cycle_study_check,evalFor?.cycle_act].every(x=>String(x||'').trim().length>=5)))} onClick={async()=>{if(evalFor&&await run(()=>aurekaSupabase.rpc('aureka_gov_evaluate_action',{p_action_id:evalFor.id,p_result:evalForm.result,p_decision:evalForm.decision,p_note:evalForm.note,p_evidence_url:evalForm.evidence_url||null}),'Evaluasi tersimpan.'))setEvalFor(null)}}>{busy?'Menyimpan…':'Simpan evaluasi'}</button></>}>
      <div className="govForm"><div className="govFormRow"><label>Hasil<select value={evalForm.result} onChange={e=>setEvalForm({...evalForm,result:e.target.value,decision:e.target.value==='efektif'?evalForm.decision:'dilanjutkan'})}><option value="efektif">Efektif</option><option value="sebagian">Efektif sebagian</option><option value="tidak_efektif">Tidak efektif</option></select></label><label>Keputusan<select value={evalForm.decision} onChange={e=>setEvalForm({...evalForm,decision:e.target.value})}><option value="ditutup" disabled={evalForm.result!=='efektif'}>Ditutup</option><option value="dilanjutkan">Dilanjutkan</option></select></label></div><label>Dasar penilaian (bukti, data sebelum–sesudah)<textarea rows={4} value={evalForm.note} onChange={e=>setEvalForm({...evalForm,note:e.target.value})}/></label><p>Penutupan hanya untuk hasil efektif, dengan output, siklus lengkap dan bukti. Jika relasi lintas modul tidak dapat diverifikasi, PMKP/Admin perlu merekonsiliasinya.</p><label>Tautan bukti (wajib untuk penutupan jika belum tersedia)<input value={evalForm.evidence_url} onChange={e=>setEvalForm({...evalForm,evidence_url:e.target.value})}/></label></div>
    </AurekaModal>
    <style jsx>{`
      .govCycleDetails{margin-top:7px;font-size:12px;color:var(--muted,#65756c)}
      .govCycleDetails summary{cursor:pointer;color:var(--accent,#26866a);font-weight:700}
      .govCycleDetails div{padding:8px 10px;margin-top:6px;border-radius:9px;background:var(--surface-soft,#f2f6f3);line-height:1.5}
      .govCycleDetails p{margin:2px 0 7px;white-space:pre-wrap}
      .govMethodTag{display:inline-block;padding:4px 7px;border-radius:7px;background:var(--surface-soft,#eef5f1);font-size:12px;font-weight:800}
      .govOrphanActions{margin-top:18px}
      .govOrphanActions h4{font-size:13px}
.govVisualSummary{margin:12px 0 18px;padding:16px 18px;border:1px solid var(--line,#dce5ef);border-radius:16px;background:var(--surface,#fff);color:var(--ink,#203247)}
.govVisualHead{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}.govVisualHead h4{margin:3px 0;font-size:16px}.govVisualHead p{margin:0;color:var(--muted);font-size:12px}.govVisualTotal{font-weight:850;font-size:18px;color:var(--accent2)}
.govVisualBars{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 22px;margin-top:15px}.govVisualRow>div:first-child{display:flex;justify-content:space-between;gap:8px;font-size:12px;margin-bottom:6px}.govVisualRow b{font-variant-numeric:tabular-nums}.govVisualTrack{height:9px;border-radius:20px;background:var(--surface-muted,#edf2f7);overflow:hidden}.govVisualTrack i{display:block;height:100%;border-radius:20px;background:linear-gradient(90deg,#3977b8,#6ca5d8)}.govVisualFoot{display:flex;flex-wrap:wrap;gap:8px 20px;margin-top:14px;padding-top:11px;border-top:1px solid var(--line);font-size:12px;color:var(--muted)}.govVisualFoot b{color:var(--ink)}
@media(max-width:640px){.govVisualBars{grid-template-columns:1fr}.govVisualSummary{padding:13px}.govVisualHead{display:block}.govVisualTotal{display:inline-block;margin-top:8px}}
    `}</style>
  </section>
}
