'use client'
import {useEffect,useRef,useState} from 'react'
import type {SupabaseClient} from '@supabase/supabase-js'
import {parseImportSummaryJobs,importSummaryCsv,type ImportSummaryJob} from '@/lib/aureka/import-summary-jobs'
import {toUserFacingError} from '@/lib/ui/error-feedback'
const labels={queued:'Dalam antrean',completed:'Selesai',failed:'Gagal',cancelled:'Dibatalkan'} as const
export default function ImportSummaryJobs({sb,roomId,year}:{sb:SupabaseClient;roomId:number;year:number}){
 const [open,setOpen]=useState(false)
 const [revision,setRevision]=useState(0)
 const [state,setState]=useState<{revision:number;rows?:ImportSummaryJob[];error?:string}|null>(null)
 const [busy,setBusy]=useState(false)
 const [notice,setNotice]=useState('')
 const request=useRef<string|null>(null)
 const operation=useRef<AbortController|null>(null)
 const current=state?.revision===revision?state:null
 useEffect(()=>()=>operation.current?.abort(),[])
 useEffect(()=>{
  if(!open)return
  const controller=new AbortController()
  let timer:ReturnType<typeof setTimeout>|undefined
  void(async()=>{
   try{
    const {data,error}=await sb.schema('aureka_quality').rpc('list_import_summary_jobs',{p_room_id:roomId,p_year:year}).abortSignal(controller.signal)
    if(error)throw error
    const rows=parseImportSummaryJobs(data,roomId,year)
    if(controller.signal.aborted)return
    setState({revision,rows})
    if(rows.some(r=>r.status==='queued'))timer=setTimeout(()=>setRevision(v=>v+1),15000)
   }catch(e){if(!controller.signal.aborted)setState({revision,error:toUserFacingError(e,{fallback:'Status pekerjaan tidak dapat dimuat.'})})}
  })()
  return()=>{controller.abort();clearTimeout(timer)}
 },[sb,roomId,year,open,revision])
 const execute=async(action:'enqueue'|'cancel'|'download',id?:string)=>{
  if(operation.current||!open)return
  const c=new AbortController();operation.current=c;setBusy(true);setNotice('')
  try{
   if(action==='enqueue'){
    request.current??=crypto.randomUUID()
    const {error}=await sb.schema('aureka_quality').rpc('enqueue_import_summary_job',{p_room_id:roomId,p_year:year,p_request_id:request.current}).abortSignal(c.signal)
    if(error)throw error
    request.current=null
    if(!c.signal.aborted)setNotice('Permintaan diterima server. Hasil belum tersedia sampai worker menyelesaikannya.')
   }else if(action==='cancel'){
    const {data,error}=await sb.schema('aureka_quality').rpc('cancel_import_summary_job',{p_job_id:id}).abortSignal(c.signal)
    if(error)throw error
    if(!c.signal.aborted)setNotice(data===true?'Pekerjaan dibatalkan.':'Pekerjaan tidak lagi berada dalam antrean.')
   }else{
    // Reauthorize on every download; no cached result after permission changes.
    const {data,error}=await sb.schema('aureka_quality').rpc('list_import_summary_jobs',{p_room_id:roomId,p_year:year}).abortSignal(c.signal)
    if(error)throw error
    const row=parseImportSummaryJobs(data,roomId,year).find(r=>r.id===id&&r.status==='completed')
    if(!row?.result)throw new Error('Hasil tidak tersedia untuk kewenangan saat ini.')
    if(c.signal.aborted)return
    const url=URL.createObjectURL(new Blob(['\ufeff',importSummaryCsv(row.result,roomId,year)],{type:'text/csv;charset=utf-8'}))
    const link=document.createElement('a');link.href=url;link.download='ringkasan-impor-mutu-'+roomId+'-'+year+'.csv'
    document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)
    setNotice('Unduhan CSV diminta.')
   }
  }catch(e){if(!c.signal.aborted)setNotice(toUserFacingError(e,{fallback:'Permintaan gagal. Untuk pengiriman yang tidak pasti, tombol antrekan menggunakan ID permintaan yang sama.'}))}
  finally{if(operation.current===c)operation.current=null;if(!c.signal.aborted){setBusy(false);setRevision(v=>v+1)}}
 }
 return <section data-arctic-import-summary-jobs aria-label="Pekerjaan server ringkasan impor" style={{border:'1px solid var(--aureka-dialog-edge)',borderRadius:9,padding:12,display:'grid',gap:8}}>
 <div style={{display:'flex',flexWrap:'wrap',justifyContent:'space-between',alignItems:'center',gap:8}}><strong>Pekerjaan server · Ringkasan impor mutu</strong><button type="button" className="rmButton" disabled={busy} aria-expanded={open} onClick={()=>{if(!open)setRevision(v=>v+1);setOpen(v=>!v)}}>{open?'Tutup pekerjaan server':'Buka pekerjaan server'}</button></div>
 {open&&<>
 <p>Ekspor agregat maksimum 50 batch terakhir milik akun ini, unit {roomId}, tahun {year}. Worker server berjalan independen dari tab browser; tidak mengimpor ulang atau membaca isi workbook. Hasil dibatasi sesuai izin saat diproses dan saat diunduh.</p>
 <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button type="button" className="rmButton" disabled={busy} onClick={()=>void execute('enqueue')}>Antrekan ringkasan baru</button><button type="button" className="rmButton" disabled={busy} onClick={()=>setRevision(v=>v+1)}>Muat ulang pekerjaan</button></div>
 {notice&&<p role="status">{notice}</p>}
 {!current?<p role="status">Memuat pekerjaan server…</p>:current.error?<p role="alert">{current.error}</p>:!current.rows?.length?<p role="status">Belum ada pekerjaan pada cakupan ini.</p>:<div style={{overflowX:'auto'}}><table className="rmTable"><thead><tr><th>Diminta</th><th>Status server</th><th>Selesai</th><th>Ringkasan</th><th>Aksi</th></tr></thead><tbody>{current.rows.map(row=><tr key={row.id}><td>{new Date(row.created_at).toLocaleString('id-ID')}</td><td>{labels[row.status]}</td><td>{row.finished_at?new Date(row.finished_at).toLocaleString('id-ID'):'—'}</td><td>{row.result?row.result.sample_count+' batch':row.status==='completed'?'Tidak tersedia pada akses saat ini':'—'}</td><td>{row.status==='queued'?<button type="button" className="rmButton" disabled={busy} onClick={()=>void execute('cancel',row.id)}>Batalkan</button>:row.result?<button type="button" className="rmButton" disabled={busy} onClick={()=>void execute('download',row.id)}>Unduh CSV</button>:row.status==='failed'?<button type="button" className="rmButton" disabled={busy} onClick={()=>void execute('enqueue')}>Antrekan percobaan baru</button>:'—'}</td></tr>)}</tbody></table></div>}
 <small>Daftar 30 pekerjaan terakhir. Maksimum 3 antrean aktif dan 10 permintaan baru per 24 jam. Status diperiksa setiap 15 detik saat ada antrean dan panel terbuka. Tidak ada persentase kemajuan buatan.</small>
 </>}
 </section>
}
