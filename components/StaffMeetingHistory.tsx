'use client'
import {useEffect,useState} from 'react'
import {aurekaSupabase} from '@/lib/aureka/supabase'
import {toUserFacingError} from '@/lib/ui/error-feedback'
import {parseStaffMeetingHistory,type StaffMeetingHistory as History} from '@/lib/aureka/meeting-evidence'
export default function StaffMeetingHistory({staffId}:{staffId:string}){
 const [open,setOpen]=useState(false)
 const [revision,setRevision]=useState(0)
 const [result,setResult]=useState<{key:string;data?:History;error?:string}|null>(null)
 const key=JSON.stringify([staffId,revision])
 const current=result?.key===key?result:undefined
 useEffect(()=>{if(!open)return;const c=new AbortController();void(async()=>{try{
  const {data,error}=await aurekaSupabase.rpc('aureka_staff_meeting_history',{p_staff_id:staffId}).abortSignal(c.signal)
  if(error)throw error
  if(!c.signal.aborted)setResult({key,data:parseStaffMeetingHistory(data,staffId)})
 }catch(e){if(!c.signal.aborted)setResult({key,error:toUserFacingError(e,{fallback:'Riwayat rapat belum dapat dibaca sesuai kewenangan.'})})}})();return()=>c.abort()},[staffId,key,open])
 return <section className="scProfileCard"><h3>Riwayat rapat · kehadiran tertaut</h3><button type="button" className="scProfileClose" aria-expanded={open} onClick={()=>setOpen(x=>!x)}>{open?'Tutup riwayat':'Lihat riwayat rapat'}</button>
 {open&&<>{!current?<p role="status">Memuat riwayat…</p>:current.error?<p role="alert">{current.error}</p>:current.data&&<><p>{current.data.rows.length} dari {current.data.total} rapat berizin.</p>{current.data.rows.length===0?<p>Belum ada kehadiran aktual dengan Staff ID yang telah direkonsiliasi.</p>:<div className="scProfileList">{current.data.rows.map(r=><div key={r.id} className="scProfileItem"><strong>{r.title}</strong><span className="scProfileMeta">{r.meeting_code} · {r.meeting_date}</span></div>)}</div>}<p className="scProfileMeta">Undangan bukan kehadiran. Hanya record aktual yang tertaut dan masih sesuai sumber; rapat yang sama dihitung satu kali.</p></>}
 <button type="button" className="scProfileClose" disabled={!current} onClick={()=>setRevision(x=>x+1)}>Muat ulang</button></>}
 </section>
}
