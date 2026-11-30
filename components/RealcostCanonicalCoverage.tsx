'use client'
import {useEffect,useState} from 'react'
import type {SupabaseClient} from '@supabase/supabase-js'
import {toUserFacingError} from '@/lib/ui/error-feedback'
import {CANONICAL_COST_STATES,parseRealcostCanonicalCoverage,type RealcostCanonicalCoverage as Coverage} from '@/lib/aureka/realcost-canonical-coverage'
const num=(n:number)=>n.toLocaleString('id-ID')
export default function RealcostCanonicalCoverage({sb,importId}:{sb:SupabaseClient;importId:string}){
 const [open,setOpen]=useState(false)
 const [revision,setRevision]=useState(0)
 const [result,setResult]=useState<{key:string;data?:Coverage;error?:string}|null>(null)
 const key=JSON.stringify([importId,revision])
 const current=result?.key===key?result:undefined
 useEffect(()=>{if(!open)return;const c=new AbortController();void(async()=>{try{
  const {data,error}=await sb.rpc('aureka_realcost_canonical_coverage',{p_import_id:importId}).abortSignal(c.signal)
  if(error)throw error
  if(!c.signal.aborted)setResult({key,data:parseRealcostCanonicalCoverage(data,importId)})
 }catch(e){if(!c.signal.aborted)setResult({key,error:toUserFacingError(e,{fallback:'Rekonsiliasi encounter dan biaya belum dapat dibaca.'})})}})();return()=>c.abort()},[sb,importId,key,open])
 const d=current?.data
 return <section style={{display:'grid',gap:8}}>
  <h4>Rekonsiliasi dengan encounter kanonik</h4>
  <p>No. RM ternormalisasi harus menunjuk satu Patient ID, tanggal masuk dan keluar sama, kunci dalam impor tunggal, dan encounter telah disetujui secara independen.</p>
  <button type="button" className="rmButton" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Tutup rekonsiliasi':'Periksa kandidat encounter kanonik'}</button>
  {open&&<>{!current?<p role="status">Memeriksa encounter…</p>:current.error?<p role="alert">{current.error}</p>:d&&<>
    <p>{num(d.episodes)} episode pada impor selesai ini.</p>
    {d.episodes===0?<p>Belum ada episode impor untuk direkonsiliasi.</p>:CANONICAL_COST_STATES.map(([k,label])=>{const n=d.states.find(s=>s.state===k)?.count??0;return <div key={k} style={{display:'grid',gap:4}}><div style={{display:'flex',justifyContent:'space-between',gap:8}}><span>{label}</span><b>{num(n)}</b></div><progress style={{width:'100%'}} max={d.episodes} value={n} aria-label={label}/></div>})}
    <small>Kecocokan persis tetap kandidat biaya, bukan bukti SEP atau encounter SIMRS yang sama. Tidak ada link yang ditulis, nilai tarif ditampilkan, atau identitas dikembalikan oleh analitik ini. Tidak menggantikan analisis Clinical Pathway.</small>
  </>}
  <button type="button" className="rmButton" disabled={!current} onClick={()=>setRevision(n=>n+1)}>Hitung ulang cakupan</button></>}
 </section>
}
