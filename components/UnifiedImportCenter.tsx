'use client'
import {useEffect,useState} from 'react'
import AurekaModal from '@/components/ui/AurekaModal'
import {aurekaSupabase} from '@/lib/aureka/supabase'
import dynamic from 'next/dynamic'
const OperationsCenter=dynamic(()=>import('@/components/workspace/OperationsCenter'),{ssr:false})
type Destination={module:string;section:string;title:string;description:string;icon:string}
const destinations:Destination[]=[
 {module:'quality',section:'audit-indicators',title:'Indikator Mutu / Logbook',description:'Data pengukuran dan logbook unit',icon:'activity'},
 {module:'quality',section:'spm',title:'Standar Pelayanan Minimal',description:'Pengukuran dan capaian SPM',icon:'clipboard'},
 {module:'safety',section:'incidents',title:'Register Insiden',description:'Data insiden keselamatan pasien',icon:'shield'},
 {module:'risk',section:'register',title:'Manajemen Risiko',description:'Risk register dan risiko prioritas',icon:'risk'},
 {module:'clinical',section:'audit-pathway',title:'Clinical Pathway',description:'Audit kepatuhan alur klinis',icon:'path'},
 {module:'clinical',section:'realcost',title:'Real Cost',description:'Data biaya pelayanan',icon:'cost'},
 {module:'staff',section:'oppe',title:'OPPE',description:'Evaluasi kinerja tenaga medis',icon:'users'},
 {module:'staff',section:'student-orientation',title:'Orientasi Mahasiswa',description:'Data peserta orientasi',icon:'education'},
 {module:'staff',section:'training',title:'In House Training',description:'Kegiatan dan peserta pelatihan',icon:'training'},
]
type History={id:string;module_key:string;profile_year:number;room_id:number|null;status:string;expected_rows:number;created_at:string;committed_at:string|null}
const labels:Record<string,string>={staging:'Belum disimpan',validated:'Siap disimpan',committed:'Berhasil',cancelled:'Dibatalkan'}
const glyphs:Record<string,string>={
 upload:'M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6',
 activity:'M3 12h4l3-7 4 14 3-7h4',
 clipboard:'M9 5H5v16h14V5h-4M9 3h6v4H9zM8 13l3 3 5-5',
 shield:'M12 3 4 6v6c0 5 4 8 8 10 4-2 8-5 8-10V6zM8 12l3 3 5-5',
 risk:'M12 3 2 21h20zM12 9v5m0 3v.1',
 path:'M5 3h6v6H5zM13 15h6v6h-6zM8 9v5h8v1',
 cost:'M5 3h14v18H5zM8 7h8M8 11h2m4 0h2m-8 4h2m4 0h2m-8 3h2m4 0h2',
 users:'M16 21v-3a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v3M9 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8M17 3a4 4 0 0 1 0 7m5 11v-3a4 4 0 0 0-3-4',
 education:'M2 9l10-5 10 5-10 5zM6 11v6q6 5 12 0v-6',
 training:'M4 4h16v12H4zM12 16v5m-4 0h8M8 12l3-3 3 2 3-4',
 history:'M3 12a9 9 0 1 1 3 7M3 5v7h7M12 7v5l3 2',
 refresh:'M20 7a9 9 0 0 0-15 2L3 12m0-6v6h6M4 17a9 9 0 0 0 15-2l2-3m0 6v-6h-6',
 arrow:'m9 6 6 6-6 6',
 info:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 8v5m0-8v.1',
}
function ImportIcon({name}:{name:string}){return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={glyphs[name]??glyphs.upload}/></svg>}
export default function UnifiedImportCenter({role,canOpen,onOpen,rooms,roomId=null,canOpenRealcost=false}:{role:string|null;canOpen:(target:Destination)=>boolean;onOpen:(target:Destination)=>void;rooms:{id:number;name:string}[];roomId?:number|null;canOpenRealcost?:boolean}){
 const [open,setOpen]=useState(false),[revision,setRevision]=useState(0)
 const [tab,setTab]=useState<'modules'|'history'|'operations'>('modules')
 const [state,setState]=useState<{rows:History[];error:string}|null>(null)
 const operationsAllowed=Boolean(role&&(['ADMIN','PMKP','PIC'].includes(role)||canOpenRealcost))
 const allowed=['ADMIN','PMKP','PIC','MANAGEMENT','KABID','DIREKTUR'].includes(role??'')
 useEffect(()=>{
  if(!open||!allowed||tab!=='history')return
  const controller=new AbortController()
  setState(null)
  void(async()=>{try{
   const {data,error}=await aurekaSupabase.schema('aureka_quality').rpc('unified_import_history').abortSignal(controller.signal)
   if(error)throw error
   if(!Array.isArray(data))throw new Error('Format riwayat impor tidak valid.')
   if(!controller.signal.aborted)setState({rows:data as History[],error:''})
  }catch(e){if(!controller.signal.aborted)setState({rows:[],error:String((e as any)?.message??e)})}})()
  return()=>controller.abort()
 },[open,revision,allowed,tab])
 if(!allowed)return null
 const rows=state?.rows??[]
 const available=destinations.filter(canOpen)
 const committed=rows.filter(r=>r.status==='committed')
 const pending=rows.filter(r=>['staging','validated'].includes(r.status))
 return <>
  <button type="button" className="workspaceHeaderIcon workspaceGlobalServiceButton workspaceImportButton" title="Pusat Impor AUREKA" aria-label="Pusat Impor AUREKA" aria-haspopup="dialog" aria-expanded={open} onClick={()=>{setTab('modules');setOpen(true)}}><ImportIcon name="upload"/></button>
  <AurekaModal open={open} title="Pusat Impor AUREKA" subtitle="Pilih tujuan impor atau periksa riwayat transaksi." onClose={()=>setOpen(false)} size="xl">
   <div className="aic">
    <nav className="aicTabs" aria-label="Navigasi pusat impor">
     <button type="button" aria-pressed={tab==='modules'} onClick={()=>setTab('modules')}><ImportIcon name="upload"/>Impor data</button>
     <button type="button" aria-pressed={tab==='history'} onClick={()=>setTab('history')}><ImportIcon name="history"/>Riwayat impor</button>
     {operationsAllowed&&<button type="button" aria-pressed={tab==='operations'} onClick={()=>setTab('operations')}><ImportIcon name="history"/>Operasi impor</button>}
    </nav>
    {tab==='operations'&&open&&operationsAllowed&&role?<OperationsCenter key={JSON.stringify([role,roomId])} sb={aurekaSupabase} role={role} roomId={roomId} rooms={rooms} canOpenRealcost={canOpenRealcost}/>:tab==='modules'?<section className="aicSection" aria-label="Pilih modul impor">
     <div className="aicHeading"><div><h4>Pilih modul tujuan</h4><p>Pilih modul, lalu gunakan tombol impor pada halaman tersebut.</p></div></div>
     {available.length?<div className="aicGrid">{available.map(t=><button key={t.module+':'+t.section} type="button" className="aicDestination" onClick={()=>{setOpen(false);onOpen(t)}}><span className="aicIcon"><ImportIcon name={t.icon}/></span><span className="aicDestinationText"><strong>{t.title}</strong><small>{t.description}</small></span><ImportIcon name="arrow"/></button>)}</div>:<div className="aicEmpty">Tidak ada modul impor yang tersedia untuk akun ini.</div>}
     <div className="aicNote"><ImportIcon name="info"/><p>Tombol impor tetap tersedia pada setiap modul. Akses mengikuti kewenangan akun dan unit kerja.</p></div>
    </section>:<section className="aicSection" aria-label="Riwayat transaksi">
     <div className="aicHeading"><div><h4>Riwayat transaksi akun ini</h4><p>Hingga 100 transaksi terakhir dari Indikator Mutu dan SPM.</p></div><button type="button" className="aicRefresh" onClick={()=>setRevision(v=>v+1)}><ImportIcon name="refresh"/>Muat ulang</button></div>
     {!state?<div className="aicEmpty" role="status">Memuat riwayat transaksi…</div>:state.error?<div className="aicEmpty" role="alert">{state.error}</div>:<>
      <div className="aicStats"><div><span>Transaksi tercatat</span><strong>{rows.length.toLocaleString('id-ID')}</strong></div><div><span>Berhasil</span><strong>{committed.length.toLocaleString('id-ID')}</strong></div><div><span>Belum disimpan</span><strong>{pending.length.toLocaleString('id-ID')}</strong></div></div>
      {!rows.length?<div className="aicEmpty">Belum ada transaksi dalam cakupan riwayat ini.</div>:<div className="aicHistory" role="list" aria-label="Daftar transaksi">
       <div className="aicHistoryRow aicHistoryHead" aria-hidden="true"><span>Modul / Unit</span><span>Target baris</span><span>Status</span><span>Waktu</span></div>
       {rows.map(r=><article className="aicHistoryRow" role="listitem" key={r.id}><div><strong>{r.module_key==='spm'?'Standar Pelayanan Minimal':'Indikator Mutu'}</strong><small>{r.room_id!=null?(rooms.find(x=>x.id===r.room_id)?.name??'Unit '+r.room_id)+' · ':''}{r.profile_year}</small></div><div><strong>{r.expected_rows.toLocaleString('id-ID')}</strong><small>baris target</small></div><span className="aicStatus" data-status={r.status}>{labels[r.status]??r.status}</span><time dateTime={r.committed_at??r.created_at}>{new Date(r.committed_at??r.created_at).toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Pontianak'})} WIB</time></article>)}
      </div>}
      <p>Riwayat modul lain masih tersedia pada modul masing-masing. Identitas pasien tidak ditampilkan di sini.</p>
     </>}
    </section>}
   </div>
  </AurekaModal>
 </>
}
