'use client'
import {useEffect,useState} from 'react'
import {aurekaSupabase} from '@/lib/aureka/supabase'
import {toUserFacingError} from '@/lib/ui/error-feedback'
import {aurekaConfirm} from '@/components/ui/aurekaConfirm'
import {parseMeetingEvidence,parseMeetingLink,type MeetingEvidence,type MeetingLinkPreview} from '@/lib/aureka/meeting-evidence'
export default function MeetingEvidencePanel({meetingId}:{meetingId:string}){
 const [open,setOpen]=useState(false)
 const [revision,setRevision]=useState(0)
 const [result,setResult]=useState<{key:string;data?:MeetingEvidence;error?:string}|null>(null)
 const [attendanceId,setAttendanceId]=useState('')
 const [code,setCode]=useState('')
 const [preview,setPreview]=useState<MeetingLinkPreview|null>(null)
 const [busy,setBusy]=useState(false)
 const [notice,setNotice]=useState('')
 const key=JSON.stringify([meetingId,revision])
 const current=result?.key===key?result:undefined
 const d=current?.data
 const row=d?.rows.find(x=>x.id===attendanceId)
 useEffect(()=>{if(!open)return;const c=new AbortController();void(async()=>{try{
  const {data,error}=await aurekaSupabase.rpc('aureka_meeting_evidence',{p_meeting_id:meetingId}).abortSignal(c.signal)
  if(error)throw error
  if(!c.signal.aborted)setResult({key,data:parseMeetingEvidence(data,meetingId)})
 }catch(e){if(!c.signal.aborted)setResult({key,error:toUserFacingError(e,{fallback:'Bukti rapat belum dapat dibaca sesuai kewenangan.'})})}})();return()=>c.abort()},[meetingId,open,key])
 async function reconcile(confirm:boolean){
  if(!row||!code.trim()||busy||row.attendance_status!=='hadir'||!row.attendance_at||confirm&&!preview)return
  if(confirm&&!(await aurekaConfirm('Saya telah memeriksa daftar hadir sumber dan identitas staf yang ditampilkan. Tautan ini bukan pembuktian independen kehadiran.',{title:'Konfirmasi Staff ID',confirmLabel:'Tautkan'})))return
  setBusy(true);setNotice('')
  try{
   const {data,error}=await aurekaSupabase.rpc('aureka_link_meeting_attendance_staff',{p_meeting_id:meetingId,p_attendance_id:row.id,p_employee_code:code.trim(),p_expected_staff:confirm?preview!.staff_id:null,p_expected_digest:confirm?preview!.source_digest:null})
   if(error)throw error
   const parsed=parseMeetingLink(data,row.id,code.trim(),confirm)
   if(confirm){if(parsed.staff_id!==preview!.staff_id)throw new Error('Identitas tautan tidak sesuai.');setPreview(null);setCode('');setNotice('Tautan kehadiran tersimpan.');setRevision(v=>v+1)}
   else setPreview(parsed)
  }catch(e){setPreview(null);setNotice(toUserFacingError(e,{fallback:'Rekonsiliasi belum berhasil.'}))}
  finally{setBusy(false)}
 }
 async function unlink(){
  if(!row?.staff_id||busy||!(await aurekaConfirm('Tarik tautan staf ini? Record daftar hadir tidak dihapus.',{title:'Koreksi identitas kehadiran',confirmLabel:'Tarik tautan',danger:true})))return
  setBusy(true);setNotice('')
  try{const {data,error}=await aurekaSupabase.rpc('aureka_unlink_meeting_attendance_staff',{p_meeting_id:meetingId,p_attendance_id:row.id});if(error)throw error;if(data!==true)throw new Error('Koreksi tidak dikonfirmasi.');setPreview(null);setCode('');setNotice('Tautan ditarik.');setRevision(v=>v+1)}
  catch(e){setNotice(toUserFacingError(e,{fallback:'Tautan belum dapat ditarik.'}))}finally{setBusy(false)}
 }
 return <section style={{display:'grid',gap:10,padding:12,border:'1px solid var(--line)',borderRadius:12}}>
 <h3>Bukti pelaksanaan rapat dan tindak lanjut</h3>
 <p>Undangan, kehadiran aktual, notulen final, dan RTL adalah sumber yang berbeda. Hanya tautan Staff ID eksplisit ditampilkan di profil staf.</p>
 <button type="button" className="secSecondaryButton" disabled={busy} aria-expanded={open} onClick={()=>setOpen(x=>!x)}>{open?'Tutup bukti rapat':'Periksa bukti rapat'}</button>
 {open&&<>{!current?<p role="status">Memuat bukti…</p>:current.error?<p role="alert">{current.error}</p>:d&&<>
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:8}}>
 {([['Undangan nonbatal',d.invited],['Undangan diterima',d.accepted],['Record kehadiran aktual',d.present_records],['Undangan dengan kehadiran tercatat',d.present_invitees],['Record tertaut Staff ID',d.linked_staff_records],['Tautan perlu diperiksa ulang',d.stale_links],['RTL terkait',d.actions],['RTL terverifikasi',d.verified_actions]] as [string,number][]).map(([label,n])=><div key={label} style={{border:'1px solid var(--line)',padding:8,borderRadius:8}}><small>{label}</small><div><strong>{n}</strong></div></div>)}
 </div><p>Notulen terstruktur: <strong>{d.finalized_minutes?'Final':'Belum final / belum tersedia'}</strong>. Berkas unggahan bukan otomatis notulen final.</p>
 <label>Record daftar hadir ({d.rows.length} dari {d.attendance_records})<select disabled={busy} value={attendanceId} onChange={e=>{setAttendanceId(e.target.value);setPreview(null);setCode('');setNotice('')}}><option value="">Pilih record kehadiran</option>{d.rows.map(a=><option key={a.id} value={a.id}>{a.attendee_name} · {a.attendance_status} · {a.live?'Tertaut':a.staff_id?'Perlu review':'Belum tertaut'}</option>)}</select></label>
 {row&&<>{row.staff_id&&<button type="button" className="secSecondaryButton" disabled={busy} onClick={()=>void unlink()}>Tarik tautan staf</button>}
 {row.attendance_status==='hadir'&&row.attendance_at&&<><label>Kode pegawai persis<input value={code} disabled={busy} onChange={e=>{setCode(e.target.value);setPreview(null)}} placeholder="Kode dari Master Staff"/></label><button type="button" className="secSecondaryButton" disabled={busy||!code.trim()} onClick={()=>void reconcile(false)}>Periksa identitas</button>
 {preview&&<div><p>Daftar hadir: <strong>{preview.attendee_name}</strong>. Staf: <strong>{preview.display_name} · {preview.employee_code}</strong></p><button type="button" className="secPrimaryButton" disabled={busy} onClick={()=>void reconcile(true)}>Konfirmasi tautan Staff ID</button></div>}</>}</>}
 {notice&&<p role="status">{notice}</p>}
 <small>Record kehadiran tidak dihitung sebagai orang unik. Perubahan record sumber membuat tautan lama tidak berlaku hingga diperiksa ulang. Tidak ada pencocokan nama otomatis.</small>
 </>}<button type="button" className="secSecondaryButton" disabled={busy||!current} onClick={()=>{setPreview(null);setRevision(v=>v+1)}}>Muat ulang</button></>}
 </section>
}
