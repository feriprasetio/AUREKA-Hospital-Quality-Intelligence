'use client'
import {useEffect,useState} from 'react'
import type {SupabaseClient} from '@supabase/supabase-js'
import QualityImportHistory from '@/components/quality/QualityImportHistory'
import ImportSummaryJobs from '@/components/workspace/ImportSummaryJobs'
import RealcostImportMonitor from '@/components/RealcostImportMonitor'
import {toUserFacingError} from '@/lib/ui/error-feedback'
type Room={id:number;name:string}
type Props={sb:SupabaseClient;role:string;roomId:number|null;rooms:Room[];canOpenRealcost:boolean}
export default function OperationsCenter({sb,role,roomId,rooms,canOpenRealcost}:Props){
 const [open,setOpen]=useState(false)
 const [revision,setRevision]=useState(0)
 const [selectedRoom,setSelectedRoom]=useState('')
 const [year,setYear]=useState(()=>Number(new Intl.DateTimeFormat('en-US',{year:'numeric',timeZone:'Asia/Pontianak'}).format(new Date())))
 const [permission,setPermission]=useState<{revision:number;allowed:boolean;error?:string}|null>(null)
 const qualityRole=['ADMIN','PMKP','PIC'].includes(role)
 const selected=roomId??(rooms.some(r=>String(r.id)===selectedRoom)?Number(selectedRoom):null)
 const allowRoomChoice=roomId===null&&['ADMIN','PMKP'].includes(role)
 const validYear=Number.isInteger(year)&&year>=2000&&year<=2100
 const realcost=permission?.revision===revision?permission:null
 useEffect(()=>{
  if(!open||!canOpenRealcost)return
  const c=new AbortController()
  void(async()=>{
   try{
    const results=await Promise.all(['realcost.read.aggregate','realcost.import'].map(p_permission=>sb.rpc('aureka_has_permission',{p_permission}).abortSignal(c.signal)))
    if(results.some(r=>r.error))throw new Error('Hak akses Realcost belum dapat diperiksa.')
    if(!c.signal.aborted)setPermission({revision,allowed:results.every(r=>r.data===true)})
   }catch(e){if(!c.signal.aborted)setPermission({revision,allowed:false,error:toUserFacingError(e,{fallback:'Pemeriksaan akses gagal.'})})}
  })()
  return()=>c.abort()
 },[sb,open,canOpenRealcost,revision])
 if(!qualityRole&&!canOpenRealcost)return null
 return <section className="ccSection" aria-label="Pusat operasi impor AUREKA" data-arctic-operations-center>
  <div className="ccSectionHead" style={{display:'flex',flexWrap:'wrap',justifyContent:'space-between',alignItems:'center',gap:8}}><h2>Pusat operasi impor</h2><button className="rmButton" type="button" aria-expanded={open} onClick={()=>{if(!open)setRevision(v=>v+1);setOpen(v=>!v)}}>{open?'Tutup pusat operasi':'Buka pusat operasi'}</button></div>
  {open&&<div className="ccPanel" style={{display:'grid',gap:12,padding:12}}>
   <p style={{margin:0}}>Pantau status batch milik akun ini dari sumber server. Impor tetap dikirim oleh browser. Ekspor ringkasan mutu dapat dijalankan oleh worker server tanpa membuka ulang tab.</p>
   {qualityRole&&<section style={{display:'grid',gap:8}}>
    <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
     {allowRoomChoice?<label>Unit <select value={selectedRoom} onChange={e=>setSelectedRoom(e.target.value)}><option value="">Pilih unit</option>{rooms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>:<span>Unit aktif: {rooms.find(r=>r.id===roomId)?.name||'Belum ditetapkan'}</span>}
     <label>Tahun <input type="number" min={2000} max={2100} value={Number.isFinite(year)?year:''} onChange={e=>setYear(e.target.valueAsNumber)}/></label>
    </div>
    {selected!==null&&validYear?<QualityImportHistory key={JSON.stringify([selected,year,role,revision])} roomId={selected} year={year} role={role} busy={false}/>:<p>Pilih unit yang sah dan tahun profil untuk membaca riwayat impor mutu.</p>}
    {selected!==null&&validYear&&<ImportSummaryJobs key={JSON.stringify([selected,year,role,revision])} sb={sb} roomId={selected} year={year}/>}
   </section>}
   {canOpenRealcost&&(!realcost?<p role="status">Memeriksa izin impor Realcost…</p>:realcost.error?<p role="alert">{realcost.error}</p>:realcost.allowed?<RealcostImportMonitor key={revision} sb={sb} refreshKey={String(revision)}/>:<p>Riwayat impor Realcost tidak tersedia untuk kewenangan akun ini.</p>)}
   <button type="button" className="rmButton" onClick={()=>setRevision(v=>v+1)}>Periksa ulang akses dan data</button>
  </div>}
 </section>
}
