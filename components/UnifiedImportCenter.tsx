'use client'
import {useEffect,useState} from 'react'
import AurekaModal from '@/components/ui/AurekaModal'
import {aurekaSupabase} from '@/lib/aureka/supabase'
type Destination={module:string;section:string;title:string}
const destinations:Destination[]=[
 {module:'quality',section:'audit-indicators',title:'Indikator Mutu / Logbook'},
 {module:'quality',section:'spm',title:'Standar Pelayanan Minimal'},
 {module:'safety',section:'incidents',title:'Register Insiden'},
 {module:'risk',section:'register',title:'Manajemen Risiko'},
 {module:'clinical',section:'audit-pathway',title:'Clinical Pathway'},
 {module:'clinical',section:'realcost',title:'Real Cost'},
 {module:'staff',section:'oppe',title:'OPPE'},
 {module:'staff',section:'student-orientation',title:'Orientasi Mahasiswa'},
 {module:'staff',section:'training',title:'In House Training'},
]
type History={id:string;module_key:string;profile_year:number;room_id:number|null;status:string;expected_rows:number;created_at:string;committed_at:string|null}
const labels:Record<string,string>={staging:'Staging / belum commit',validated:'Tervalidasi / belum commit',committed:'Commit selesai',cancelled:'Dibatalkan'}
export default function UnifiedImportCenter({role,canOpen,onOpen,rooms}:{role:string|null;canOpen:(target:Destination)=>boolean;onOpen:(target:Destination)=>void;rooms:{id:number;name:string}[]}){
 const [open,setOpen]=useState(false),[revision,setRevision]=useState(0)
 const [state,setState]=useState<{rows:History[];error:string}|null>(null)
 const allowed=['ADMIN','PMKP','PIC','MANAGEMENT','KABID','DIREKTUR'].includes(role??'')
 useEffect(()=>{
  if(!open||!allowed)return
  const controller=new AbortController()
  setState(null)
  void(async()=>{try{
   const {data,error}=await aurekaSupabase.schema('aureka_quality').rpc('unified_import_history').abortSignal(controller.signal)
   if(error)throw error
   if(!Array.isArray(data))throw new Error('Format riwayat impor tidak valid.')
   if(!controller.signal.aborted)setState({rows:data as History[],error:''})
  }catch(e){if(!controller.signal.aborted)setState({rows:[],error:String((e as any)?.message??e)})}})()
  return()=>controller.abort()
 },[open,revision,allowed])
 if(!allowed)return null
 const rows=state?.rows??[]
 return <>
  <button type="button" className="workspaceHeaderIcon" title="Pusat Impor AUREKA" aria-label="Pusat Impor AUREKA" aria-haspopup="dialog" onClick={()=>setOpen(true)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg></button>
  <AurekaModal open={open} title="Pusat Impor AUREKA" subtitle="Pilih modul tujuan; tombol impor tetap tersedia di setiap modul." onClose={()=>setOpen(false)} size="xl">
   <div style={{display:'grid',gap:16}}>
    <section><h4>Impor berdasarkan modul</h4><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(145px,1fr))',gap:8}}>{destinations.filter(canOpen).map(t=><button key={t.module+':'+t.section} type="button" className="workspaceSecondaryButton" style={{minHeight:48,textAlign:'left',whiteSpace:'normal'}} onClick={()=>{setOpen(false);onOpen(t)}}>{t.title}</button>)}</div></section>
    <section style={{border:'1px solid var(--aureka-dialog-edge)',borderRadius:10,padding:12}}>
     <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}><h4>Riwayat transaksi akun ini</h4><button type="button" className="workspaceSecondaryButton" onClick={()=>setRevision(v=>v+1)}>Muat ulang</button></div>
     <p>Riwayat server untuk batch staging Indikator Mutu dan transaksi atomik SPM. Modul lain masih menggunakan riwayat masing-masing; data pasien tidak ditampilkan.</p>
     {!state?<p role="status">Memuat riwayat…</p>:state.error?<p role="alert">{state.error}</p>:!rows.length?<p>Belum ada transaksi dalam cakupan riwayat ini.</p>:<div style={{overflowX:'auto'}}><table className="rmTable"><thead><tr><th>Modul / Unit</th><th>Tahun</th><th>Target baris</th><th>Status</th><th>Waktu</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td>{r.module_key==='spm'?'SPM':'Indikator Mutu'}{r.room_id!=null?' · '+(rooms.find(x=>x.id===r.room_id)?.name??r.room_id):''}</td><td>{r.profile_year}</td><td>{r.expected_rows.toLocaleString('id-ID')}</td><td>{labels[r.status]??r.status}</td><td>{new Date(r.committed_at??r.created_at).toLocaleString('id-ID')}</td></tr>)}</tbody></table></div>}
    </section>
   </div>
  </AurekaModal>
 </>
}
