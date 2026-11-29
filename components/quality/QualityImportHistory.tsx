'use client'
import {useEffect,useState} from 'react'
import {aurekaSupabase} from '@/lib/aureka/supabase'
import {parseQualityImportHistory,qualityImportProgress,type QualityImportOperation} from '@/lib/aureka/quality-import-operation-history'
import {toUserFacingError} from '@/lib/ui/error-feedback'
const labels={staging:'Belum tervalidasi',validated:'Tervalidasi, belum commit',committed:'Commit selesai',cancelled:'Dibatalkan'} as const
export default function QualityImportHistory({roomId,year,role,busy}:{roomId:number;year:number;role:string|null;busy:boolean}){
 const [open,setOpen]=useState(false)
 const [revision,setRevision]=useState(0)
 const [filter,setFilter]=useState<'all'|QualityImportOperation['status']>('all')
 const [result,setResult]=useState<{key:string;rows?:QualityImportOperation[];error?:string;at?:string}|null>(null)
 const allowed=role!==null&&['ADMIN','PMKP','PIC'].includes(role)&&Number.isSafeInteger(roomId)&&roomId>0
 const key=JSON.stringify([roomId,year,role,revision,busy])
 const current=result?.key===key?result:null
 useEffect(()=>{
  if(!open||!allowed)return
  const c=new AbortController()
  void(async()=>{
   try{
    const {data,error}=await aurekaSupabase.schema('aureka_quality').rpc('quality_import_operation_history',{p_room_id:roomId,p_year:year}).abortSignal(c.signal)
    if(error)throw error
    const rows=parseQualityImportHistory(data,roomId,year)
    if(!c.signal.aborted)setResult({key,rows,at:new Date().toISOString()})
   }catch(e){if(!c.signal.aborted)setResult({key,error:toUserFacingError(e,{fallback:'Riwayat batch impor tidak dapat dimuat sesuai kewenangan.'})})}
  })()
  return()=>c.abort()
 },[open,allowed,key,roomId,year])
 if(!allowed)return null
 const rows=current?.rows?.filter(r=>filter==='all'||r.status===filter)
 return <section aria-label="Riwayat operasi impor mutu" style={{border:'1px solid var(--aureka-dialog-edge)',borderRadius:9,padding:12,display:'grid',gap:8}}>
  <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}><strong>Riwayat batch impor mutu</strong><button type="button" className="workspaceSecondaryButton" aria-expanded={open} onClick={()=>{if(!open)setRevision(v=>v+1);setOpen(v=>!v)}}>{open?'Tutup riwayat':'Tampilkan riwayat'}</button></div>
  {open&&<>
   <p>50 batch terakhir milik akun ini pada unit dan tahun {year} yang dipilih. Progres staging bukan progres commit. Batch belum selesai belum tentu sedang berjalan. Data workbook, nama file, dan detail kesalahan tidak ditampilkan.</p>
   <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}><label>Status <select value={filter} onChange={e=>setFilter(e.target.value as typeof filter)}><option value="all">Semua</option>{Object.entries(labels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><button type="button" className="workspaceSecondaryButton" onClick={()=>setRevision(v=>v+1)}>Muat ulang</button></div>
   {!current?<p role="status">Memuat status server…</p>:current.error?<p role="alert">{current.error}</p>:<>
    <small>Snapshot: {current.at?new Date(current.at).toLocaleString('id-ID'):'—'}</small>
    {!rows?.length?<p role="status">Tidak ada batch pada hasil dan filter ini.</p>:<div style={{overflowX:'auto'}}><table className="rmTable"><thead><tr><th>Mulai</th><th>Status</th><th>Baris staging / target</th><th>Progres staging</th><th>Terakhir diperbarui</th></tr></thead><tbody>{rows.map(row=>{const p=qualityImportProgress(row);return <tr key={row.id}><td>{new Date(row.created_at).toLocaleString('id-ID')}</td><td>{labels[row.status]}</td><td>{row.staged_rows===null?'Tidak tersedia':row.staged_rows.toLocaleString('id-ID')} / {row.expected_rows.toLocaleString('id-ID')}</td><td>{p===null?'Tidak tersedia':<><progress max={100} value={p} aria-label="Progres staging"/> {p}%</>}</td><td>{new Date(row.updated_at).toLocaleString('id-ID')}</td></tr>})}</tbody></table></div>}
   </>}
  </>}
 </section>
}
