'use client'
import {useEffect,useState} from 'react'
import {publicFeedRequest,type LivePublicFeed} from '@/lib/aureka/public-live-feed'
import {aurekaSupabase} from '@/lib/aureka/supabase'
import WorkspaceTableViewport from '@/components/workspace/WorkspaceTableViewport'
type Archive={id:string;domain:string;period:string;status:string;created_at:string;published_at:string|null}
const domains=[['inm','Indikator Nasional Mutu'],['safety','Keselamatan Pasien'],['risk','Manajemen Risiko']] as const
export default function PublicPublicationDesk({role,dataFirst=false}:{role:string|null;userId:string;dataFirst?:boolean}){
 const allowed=['ADMIN','PMKP','DIREKTUR','MANAGEMENT'].includes(role||'')
 const [feed,setFeed]=useState<LivePublicFeed|null>(null)
 const [archive,setArchive]=useState<Archive[]>([])
 const [attempt,setAttempt]=useState(0)
 const [loading,setLoading]=useState(true)
 const [error,setError]=useState(false)
 const [registerError,setRegisterError]=useState(false)
 useEffect(()=>{
  if(!allowed)return
  let active=true
  setLoading(true);setError(false);setRegisterError(false)
  publicFeedRequest.load().then(data=>{if(active){setFeed(data);setLoading(false)}},()=>{if(active){setError(true);setLoading(false)}})
  void aurekaSupabase.rpc('aureka_manage_public_portal_snapshots').then(({data,error})=>{
   if(!active)return
   if(error||!Array.isArray(data)){setArchive([]);setRegisterError(true);return}
   setArchive(data.map(({id,domain,period,status,created_at,published_at}:Archive)=>({id,domain,period,status,created_at,published_at})))
  })
  return()=>{active=false}
 },[allowed,attempt])
 if(!allowed)return null
 return <section className="aurekaPublishDesk" data-continuum-publication={dataFirst||undefined} aria-label="Konsol publikasi publik">
  <div className="aurekaPublishIntro"><h2>Data publik AUREKA</h2><p>Landing page membaca agregat sumber secara langsung. Tidak ada draf, jadwal sinkronisasi, atau input tambahan. Sertifikat diperiksa melalui kode verifikasi resmi.</p></div>
  <div className="aurekaPublishGrid">
   <div className="aurekaPublishPanel"><div className="aurekaPublishReviewTitle"><h3>Status sumber publik</h3><button type="button" className="aurekaPublishGhost" disabled={loading} onClick={()=>setAttempt(v=>v+1)}>Muat ulang</button></div>
    {loading?<p role="status">Memeriksa data publik…</p>:error?<p role="alert">Sumber publik belum dapat dibaca.</p>:<div className="aurekaPublishHistory">{domains.map(([key,title])=><article key={key}><strong>{title}</strong><p>{feed?.unavailable.includes(key)?'Sumber belum dapat diperiksa':feed?.[key]?.period||'Belum ada data yang memenuhi syarat'}</p></article>)}<article><strong>Verifikasi sertifikat</strong><p>Register resmi berdasarkan kode; tidak ada daftar penerima publik.</p></article></div>}
    <p className="aurekaPublishNote">Data mentah, identitas, dan kelompok kecil tidak ditampilkan. Tidak ada modul tambahan yang dipublikasikan.</p>
   </div>
   <div className="aurekaPublishPanel"><h3>Arsip snapshot lama (baca-saja)</h3><p className="aurekaPublishNote">Riwayat lama disimpan, tetapi tidak menjadi sumber landing page.</p>
    {registerError?<p role="alert">Arsip belum dapat dibaca.</p>:archive.length===0?<p>Belum ada snapshot terdaftar.</p>:<WorkspaceTableViewport label="Register snapshot publikasi" dataFirst={dataFirst}><table className="aurekaPublicationTable"><thead><tr><th scope="col">Domain / periode</th><th scope="col">Status historis</th><th scope="col">Tanggal dibuat</th></tr></thead><tbody>{archive.map(item=><tr key={item.id}><td>{domains.find(([key])=>key===item.domain)?.[1]||item.domain}<small>{item.period}</small></td><td>{item.status}</td><td>{new Date(item.created_at).toLocaleDateString('id-ID')}</td></tr>)}</tbody></table></WorkspaceTableViewport>}
   </div>
  </div>
 </section>
}
