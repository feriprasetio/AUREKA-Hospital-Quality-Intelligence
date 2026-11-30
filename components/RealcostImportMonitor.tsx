'use client'
import {useEffect,useState} from 'react'
import type {SupabaseClient} from '@supabase/supabase-js'
import {parseRealcostImportOperations,importOperationProgress,type RealcostImportOperation} from '@/lib/aureka/realcost-import-operations'
import {toUserFacingError} from '@/lib/ui/error-feedback'
const labels={processing:'Belum selesai',completed:'Selesai',failed:'Gagal'} as const
export default function RealcostImportMonitor({sb,refreshKey}:{sb:SupabaseClient;refreshKey:string}){
 const [open,setOpen]=useState(false)
 const [revision,setRevision]=useState(0)
 const [result,setResult]=useState<{key:string;rows?:RealcostImportOperation[];error?:string;at?:string}|null>(null)
 const [filter,setFilter]=useState<'all'|RealcostImportOperation['status']>('all')
 const key=JSON.stringify([refreshKey,revision])
 const current=result?.key===key?result:null
 useEffect(()=>{
  if(!open)return
  const controller=new AbortController()
  void(async()=>{
   try{
    const {data:auth,error:authError}=await sb.auth.getUser()
    if(authError||!auth.user)throw new Error('Sesi pengguna tidak tersedia.')
    if(controller.signal.aborted)return
    const {data,error}=await sb.schema('aureka_quality').from('realcost_imports').select('id,status,source_rows,imported_rows,created_at,completed_at').eq('imported_by',auth.user.id).order('created_at',{ascending:false}).limit(50).abortSignal(controller.signal)
    if(error)throw error
    const rows=parseRealcostImportOperations(data)
    if(!controller.signal.aborted)setResult({key,rows,at:new Date().toISOString()})
   }catch(cause){if(!controller.signal.aborted)setResult({key,error:toUserFacingError(cause,{fallback:'Riwayat operasi tidak dapat dibaca sesuai kewenangan.'})})}
  })()
  return()=>controller.abort()
 },[sb,open,key])
 const rows=current?.rows?.filter(r=>filter==='all'||r.status===filter)
 return <section aria-label="Monitor operasi impor Realcost" style={{border:'1px solid var(--line,#dbe4ec)',borderRadius:12,padding:14,display:'grid',gap:10}}>
  <div style={{display:'flex',justifyContent:'space-between',flexWrap:'wrap',gap:8,alignItems:'center'}}><h3 style={{margin:0,fontSize:15}}>Riwayat operasi impor Realcost</h3><button type="button" className="rmButton" aria-expanded={open} onClick={()=>{if(!open)setRevision(v=>v+1);setOpen(v=>!v)}}>{open?'Tutup riwayat':'Tampilkan riwayat'}</button></div>
  {open&&<>
   <p>Metadata 50 impor terakhir milik akun ini, dibaca dari server dengan RLS existing. Status belum selesai tidak membuktikan proses masih berjalan; impor masih dikirim oleh browser. Tidak ada retry otomatis.</p>
   <div style={{display:'flex',flexWrap:'wrap',gap:8,alignItems:'center'}}><label>Status <select value={filter} onChange={e=>setFilter(e.target.value as typeof filter)}><option value="all">Semua</option>{Object.entries(labels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><button type="button" className="rmButton" onClick={()=>setRevision(v=>v+1)}>Muat ulang status</button></div>
   {!current?<p role="status">Memuat status server…</p>:current.error?<p role="alert">{current.error}</p>:<>
    <small>Snapshot: {current.at?new Date(current.at).toLocaleString('id-ID'):'—'}</small>
    {!rows?.length?<p role="status">Tidak ada operasi pada hasil dan filter ini.</p>:<div className="rmTableWrap"><table className="rmTable"><thead><tr><th>Mulai</th><th>Status</th><th>Baris tersimpan / sumber</th><th>Progres penyimpanan</th><th>Selesai</th></tr></thead><tbody>{rows.map(row=>{const progress=importOperationProgress(row);return <tr key={row.id}><td>{new Date(row.created_at).toLocaleString('id-ID')}</td><td>{labels[row.status]}</td><td>{row.imported_rows.toLocaleString('id-ID')} / {row.source_rows.toLocaleString('id-ID')}</td><td>{progress===null?'Tidak tersedia':<><progress max={100} value={progress} aria-label="Persentase baris tersimpan"/> {progress}%</>}</td><td>{row.completed_at?new Date(row.completed_at).toLocaleString('id-ID'):'—'}</td></tr>})}</tbody></table></div>}
   </>}
  </>}
 </section>
}
