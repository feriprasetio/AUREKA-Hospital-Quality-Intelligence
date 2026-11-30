'use client'
import {useEffect,useState} from 'react'
import {aurekaSupabase} from '@/lib/aureka/supabase'
import {toUserFacingError} from '@/lib/ui/error-feedback'
import {parseStaffLearningEvidence,type StaffLearningEvidence as Evidence} from '@/lib/aureka/staff-learning-evidence'
export default function StaffLearningEvidence({staffId}:{staffId:string}){
 const [open,setOpen]=useState(false)
 const [attempt,setAttempt]=useState(0)
 const [result,setResult]=useState<{key:string;data?:Evidence;error?:string}|null>(null)
 const key=JSON.stringify([staffId,attempt])
 const current=result?.key===key?result:undefined
 useEffect(()=>{if(!open)return;const c=new AbortController();void(async()=>{try{
  const {data,error}=await aurekaSupabase.rpc('aureka_staff_learning_evidence',{p_staff_id:staffId}).abortSignal(c.signal)
  if(error)throw error
  if(!c.signal.aborted)setResult({key,data:parseStaffLearningEvidence(data,staffId)})
 }catch(e){if(!c.signal.aborted)setResult({key,error:toUserFacingError(e,{fallback:'Bukti pembelajaran belum dapat dibaca sesuai kewenangan.'})})}})();return()=>c.abort()},[staffId,open,key])
 const d=current?.data
 return <section className="scProfileCard"><h3>Asesmen dan tindak lanjut OPPE / FPPE</h3>
 <button className="scProfileClose" type="button" aria-expanded={open} onClick={()=>setOpen(x=>!x)}>{open?'Tutup bukti pembelajaran':'Lihat bukti pembelajaran'}</button>
 {open&&<>{!current?<p role="status">Memuat bukti pembelajaran…</p>:current.error?<p role="alert">{current.error}</p>:d&&<>
 <p className="scProfileMeta">{d.rows.length} dari {d.total} kegiatan berizin.</p>
 {d.rows.length===0?<p>Belum ada kegiatan yang terhubung dengan Staff ID ini dalam cakupan akses.</p>:<div className="scProfileList">{d.rows.map(r=><div className="scProfileItem" key={r.participant_id}><strong>{r.title}</strong><span className="scProfileMeta">{r.event_type} · {r.end_at?new Date(r.end_at).toLocaleDateString('id-ID',{timeZone:'Asia/Pontianak'}):'Tanggal akhir belum tercatat'}</span>
 <div>Asesmen tercatat: {r.assessments} · Lulus: {r.passed_assessments} · Tidak lulus: {r.not_passed_assessments} · Belum ada keputusan: {r.assessments-r.passed_assessments-r.not_passed_assessments}</div>
 {r.end_at?<div>Evaluasi tervalidasi berikutnya (180 hari): OPPE {r.later_oppe} · FPPE {r.later_fppe}</div>:<div>Jendela tindak lanjut belum dapat ditentukan.</div>}
 </div>)}</div>}
 <p className="scProfileMeta">Asesmen adalah jumlah catatan, bukan jumlah peserta unik. Evaluasi berikutnya berarti periode dimulai setelah kegiatan, dalam 180 hari dan sesuai akses unit. Evaluasi yang sama dapat muncul pada beberapa kegiatan. Ini bukan bukti dampak pelatihan, kompetensi atau hubungan sebab akibat.</p>
 </>}
 <button className="scProfileClose" type="button" disabled={!current} onClick={()=>setAttempt(x=>x+1)}>Muat ulang</button></>}
 </section>
}
