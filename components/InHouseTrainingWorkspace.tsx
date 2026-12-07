'use client'
import SourceLinkedActionsPanel from '@/components/governance/SourceLinkedActionsPanel'
import AggregateReportStudio from '@/components/workspace/AggregateReportStudio'

import { useCallback,useEffect,useMemo,useRef,useState } from 'react'
import { createPortal } from 'react-dom'
import { useAccessibleDialog } from '@/components/layout/useAccessibleDialog'
import WorkspaceModuleHeader from '@/components/workspace/WorkspaceModuleHeader'
import WorkspaceTableViewport from '@/components/workspace/WorkspaceTableViewport'
import StaffDirectoryPicker from '@/components/StaffDirectoryPicker'
import {readAllPages} from '@/lib/aureka/pagination'
import CertificateTemplateEditor from '@/components/CertificateTemplateEditor'
import { loadCertificateLayout, normalizeCertificateLayout, pdfPoint, type CertificateLayout, type CertificateElementId } from '@/lib/aureka/certificate-template'
import { aurekaSupabase } from '@/lib/aureka/supabase'
import { qrPdfCommands, certificateVerificationUrl } from '@/lib/aureka/qr-code'
import { validateTrainingDetail, matchesTrainingSnapshot } from '@/lib/aureka/training-detail-scope'

type Room={id:number;name:string}
type EventRow={id:string;event_code:string;title:string;topic:string;organizer:string;room_id:number|null;start_at:string;end_at:string|null;venue:string;instructor_json:string[];learning_objectives:string[];status:string}
type Staff={id:string;employee_code:string;display_name:string;profession_group:string;position_title:string;source_unit:string;staff_group:string}
type Participant={id:string;event_id:string;participant_type:string;staff_id:string|null;full_name:string;participant_code:string;profession_or_program:string;room_id:number|null;status:string}
type Certificate={id:string;event_id:string;participant_id:string;certificate_number:string;verification_code:string;issue_date:string;object_path:string|null;revoked_at:string|null;render_snapshot?:{kind:string;layout:CertificateLayout;data:{event:EventRow;participant:Participant}}|null}
const education=()=>aurekaSupabase.schema('aureka_system')
const BASE_PATH=process.env.NEXT_PUBLIC_BASE_PATH||''
const managers=['ADMIN','PMKP','MANAGEMENT','KABID']
const dateLabel=(v:string)=>new Date(v).toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Pontianak'})
const clean=(v:string)=>v.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^\x20-\x7e]/g,' ')
const esc=(v:string)=>clean(v).replace(/\\/g,'\\\\').replace(/\(/g,'\\(').replace(/\)/g,'\\)')
const filename=(v:string)=>clean(v).replace(/[^A-Za-z0-9._-]+/g,'-')
async function digest(blob:Blob){const hash=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());return Array.from(new Uint8Array(hash)).map(v=>v.toString(16).padStart(2,'0')).join('')}
function makePdf(event:EventRow,p:Participant,num:string,code:string,layout:CertificateLayout,issueDate:string){
 const point=(id:CertificateElementId,fallback:{x:number;y:number})=>pdfPoint(layout,id,fallback)
 const text=(id:CertificateElementId,value:string,size:number,color:string,fallback:{x:number;y:number},font='F1',align:'left'|'center'='center',offsetY=0)=>{
  const safe=esc(value),pos=point(id,fallback),width=clean(value).length*size*0.25
  const x=align==='center'?pos.x-width:pos.x
  return 'BT /'+font+' '+size+' Tf '+color+' rg '+x.toFixed(1)+' '+(pos.y+offsetY)+' Td ('+safe+') Tj ET'
 }
 const logo=(id:'logo_pemkot'|'logo_rsud',label:string,fallback:{x:number;y:number})=>{
  const pos=point(id,fallback)
  return [
   '0.08 0.22 0.36 RG 1.4 w '+(pos.x-22)+' '+(pos.y-18)+' 44 36 re S',
   text(id,label,7,'0.08 0.22 0.36',fallback)
  ]
 }
 const signature=(id:'signature_left'|'signature_right',label:string,fallback:{x:number;y:number})=>{
  const pos=point(id,fallback)
  return [
   '0.18 0.29 0.40 RG 0.7 w '+(pos.x-76)+' '+(pos.y+18)+' m '+(pos.x+76)+' '+(pos.y+18)+' l S',
   text(id,label,10,'0 0 0',fallback)
  ]
 }
 const rows=[
  '0.08 0.22 0.36 RG 2.2 w 24 24 794 547 re S',
  '0.39 0.68 0.82 RG 0.8 w 34 34 774 527 re S',
  ...logo('logo_pemkot','PEMKOT',{x:10,y:13}),
  ...logo('logo_rsud','RSUD',{x:90,y:13}),
  text('institution','DINAS KESEHATAN KOTA PONTIANAK',12,'0.08 0.22 0.36',{x:50,y:12},'F1','center',8),
  text('institution','UPT RSUD SULTAN SYARIF MOHAMAD ALKADRIE KOTA PONTIANAK',10,'0.08 0.22 0.36',{x:50,y:12},'F1','center',-9),
  text('title','SERTIFIKAT',30,'0.08 0.22 0.36',{x:50,y:25},'F2'),
  text('subtitle','IN HOUSE TRAINING',13,'0.08 0.22 0.36',{x:50,y:31}),
  text('recipient_label','Diberikan kepada',12,'0 0 0',{x:50,y:38}),
  text('recipient_name',p.full_name,24,'0.08 0.22 0.36',{x:50,y:45}),
  text('role','Sebagai Peserta',12,'0 0 0',{x:50,y:52}),
  text('activity','Atas partisipasi dalam kegiatan '+event.title,12,'0 0 0',{x:50,y:59}),
  text('details','Topik: '+(event.topic||'-')+'  |  Penyelenggara: '+event.organizer,10,'0 0 0',{x:50,y:65}),
  text('details',event.venue||'UPT RSUD Sultan Syarif Mohamad Alkadrie Kota Pontianak',9,'0 0 0',{x:50,y:65},'F1','center',-14),
  text('issue_date','Pontianak, '+new Intl.DateTimeFormat('id-ID',{dateStyle:'long',timeZone:'Asia/Pontianak'}).format(new Date(issueDate+'T00:00:00+07:00')),10,'0 0 0',{x:77,y:79}),
  ...signature('signature_left','Direktur',{x:24,y:86}),
  ...signature('signature_right','Pejabat yang berwenang',{x:76,y:86}),
  text('verification','Nomor: '+num+'  |  Kode verifikasi: '+code,8,'0.18 0.29 0.40',{x:91,y:91}),
  text('footer','AUREKA DOCUMENT INTELLIGENCE',8,'0.08 0.22 0.36',{x:50,y:96}),
  ...qrPdfCommands(certificateVerificationUrl(code,BASE_PATH),716,364,104),
  'BT /F1 7 Tf 0.08 0.22 0.36 rg 721 353 Td (SCAN QR VERIFIKASI) Tj ET'
 ]
 const stream=rows.join('\n')
 const objects=[
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 4 0 R /F2 6 0 R >> >> /Contents 5 0 R >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  '<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold >>'
 ]
 let pdf='%PDF-1.4\n';const offsets=[0]
 objects.forEach((o,i)=>{offsets.push(pdf.length);pdf+=(i+1)+' 0 obj\n'+o+'\nendobj\n'})
 const xref=pdf.length
 pdf+='xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n'
 for(let i=1;i<offsets.length;i++)pdf+=String(offsets[i]).padStart(10,'0')+' 00000 n \n'
 pdf+='trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF'
 return new Blob([pdf],{type:'application/pdf'})
}

export default function InHouseTrainingWorkspace({role,userId,rooms=[],initialRoomId=null,lockRoomScope=false,dataFirst=false}:{
 role:string|null;userId:string;rooms?:Room[];initialRoomId?:number|null;lockRoomScope?:boolean;dataFirst?:boolean
}){
 const canManage=managers.includes(role||'')
 const [view,setView]=useState<'overview'|'list'|'detail'>(dataFirst?'list':'overview')
 useEffect(()=>{setView(previous=>previous==='detail'?previous:dataFirst?'list':'overview')},[dataFirst])
 const [events,setEvents]=useState<EventRow[]>([])
 const [staff,setStaff]=useState<Staff[]>([])
 const [participants,setParticipants]=useState<Participant[]>([])
 const [certificates,setCertificates]=useState<Certificate[]>([])
 const [active,setActive]=useState<EventRow|null>(null)
 const detailRequest=useRef<AbortController|null>(null)
 const listRequest=useRef<AbortController|null>(null)
 const mounted=useRef(true)
 const activeEventId=useRef<string|null>(null)
 const mutation=useRef(false)
 const [loadedEventId,setLoadedEventId]=useState<string|null>(null)
 const detailReady=!!active&&loadedEventId===active.id
 const [loading,setLoading]=useState(true)
 const [reportSnapshot,setReportSnapshot]=useState('')
 const [working,setWorking]=useState(false)
 const [error,setError]=useState('')
 const [notice,setNotice]=useState('')
 const [showForm,setShowForm]=useState(false)
 const [title,setTitle]=useState('')
 const [topic,setTopic]=useState('')
 const [organizer,setOrganizer]=useState('Komite PMKP')
 const [start,setStart]=useState('')
 const [end,setEnd]=useState('')
 const [room,setRoom]=useState(initialRoomId==null?'':String(initialRoomId))
 const [venue,setVenue]=useState('UPT RSUD Sultan Syarif Mohamad Alkadrie Kota Pontianak')
 const [instructors,setInstructors]=useState('')
 const [selectedStaff,setSelectedStaff]=useState('')
 const [search,setSearch]=useState('')
 const [participantSearch,setParticipantSearch]=useState('')
 const [participantStatus,setParticipantStatus]=useState('all')
 const [certificateFilter,setCertificateFilter]=useState('all')
 const [busyId,setBusyId]=useState('')
 const [showTemplateEditor,setShowTemplateEditor]=useState(false)

 const load=useCallback(async()=>{
  if(!mounted.current)return
  listRequest.current?.abort()
  const request=new AbortController();listRequest.current=request
  setLoading(true);setError('');setReportSnapshot('');setEvents([]);setStaff([])
  try{
   const data=await readAllPages<EventRow>((from,to)=>{let q=education().from('education_events').select('id,event_code,title,topic,organizer,room_id,start_at,end_at,venue,instructor_json,learning_objectives,status').eq('event_type','in_house_training');if(lockRoomScope&&initialRoomId!==null)q=q.or('room_id.eq.'+initialRoomId+',room_id.is.null');return q.order('start_at',{ascending:false}).order('id').range(from,to).abortSignal(request.signal)})
   if(request.signal.aborted)return
   if(!Array.isArray(data))throw new Error('Register IHT belum dapat dimuat.')
   setEvents(data as EventRow[]);setReportSnapshot(new Date().toISOString())
   if(canManage){
    const people=await readAllPages<Staff>((from,to)=>aurekaSupabase.schema('aureka_quality').from('staff_directory').select('id,employee_code,display_name,profession_group,position_title,source_unit,staff_group').eq('directory_status','available').order('display_name').order('id').range(from,to).abortSignal(request.signal))
    if(request.signal.aborted)return
    if(!Array.isArray(people))throw new Error('Direktori tenaga kerja belum dapat dimuat.')
    setStaff(people as Staff[])
   }
  }catch(err){if(!request.signal.aborted)setError(err instanceof Error?err.message:'Register IHT belum dapat dimuat.')}
  finally{if(!request.signal.aborted)setLoading(false)}
 },[canManage,lockRoomScope,initialRoomId])
 useEffect(()=>{mounted.current=true;void load();return()=>{mounted.current=false;listRequest.current?.abort();detailRequest.current?.abort();activeEventId.current=null}},[load])
 const leaveDetail=()=>{
  if(mutation.current)return
  detailRequest.current?.abort();activeEventId.current=null;setLoadedEventId(null);setActive(null);setParticipants([]);setCertificates([]);setSelectedStaff('');setWorking(false);setError('');setNotice('');setView('list')
 }
 const openEvent=async(event:EventRow)=>{
  if(!mounted.current)return
  detailRequest.current?.abort()
  const request=new AbortController();detailRequest.current=request
  if(activeEventId.current!==event.id){setParticipantSearch('');setParticipantStatus('all');setCertificateFilter('all')}
  activeEventId.current=event.id
  setLoadedEventId(null);setParticipants([]);setCertificates([]);setSelectedStaff('')
  setActive(event);setView('detail');setWorking(true);setError('');setNotice('')
  try{
   const [p,c]=await Promise.all([
    readAllPages<Participant>((from,to)=>education().from('education_participants').select('id,event_id,participant_type,staff_id,full_name,participant_code,profession_or_program,room_id,status').eq('event_id',event.id).neq('status','cancelled').order('full_name').order('id').range(from,to).abortSignal(request.signal)).then(data=>({data,error:null})),
    readAllPages<Certificate>((from,to)=>education().from('education_certificates').select('id,event_id,participant_id,certificate_number,verification_code,issue_date,object_path,revoked_at,render_snapshot').eq('event_id',event.id).is('revoked_at',null).order('id').range(from,to).abortSignal(request.signal)).then(data=>({data,error:null}))
   ])
   if(request.signal.aborted||activeEventId.current!==event.id)return
   if(p.error||c.error)throw new Error('Detail peserta atau sertifikat belum dapat diverifikasi. Muat ulang kegiatan.')
   if(!validateTrainingDetail(event.id,p.data,c.data))throw new Error('Respons peserta atau sertifikat tidak sesuai kegiatan aktif.')
   setParticipants(p.data as Participant[]);setCertificates(c.data as Certificate[]);setLoadedEventId(event.id)
  }catch(err){if(!request.signal.aborted&&activeEventId.current===event.id)setError(err instanceof Error?err.message:'Detail kegiatan belum dapat dimuat.')}
  finally{if(!request.signal.aborted&&activeEventId.current===event.id)setWorking(false)}
 }
 const create=async()=>{
  if(!canManage||working)return
  if(!title.trim()||!organizer.trim()||!start){setError('Nama kegiatan, penyelenggara, dan tanggal mulai wajib diisi.');return}
  const s=new Date(start+'+07:00'),e=end?new Date(end+'+07:00'):null
  if(Number.isNaN(s.getTime())||(e&&(Number.isNaN(e.getTime())||e<s))){setError('Rentang tanggal kegiatan tidak valid.');return}
  setWorking(true);setError('');setNotice('')
  const {data:auth,error:authError}=await aurekaSupabase.auth.getUser()
  if(authError||!auth.user||auth.user.id!==userId||!mounted.current){setWorking(false);setError('Sesi autentikasi tidak tersedia atau telah berubah.');return}
  const {data,error:saveError}=await education().from('education_events').insert({
   event_type:'in_house_training',title:title.trim(),topic:topic.trim(),organizer:organizer.trim(),room_id:room?Number(room):null,
   start_at:s.toISOString(),end_at:e?.toISOString()||null,venue:venue.trim(),
   instructor_json:instructors.split(/\r?\n|,/).map(x=>x.trim()).filter(Boolean),
   status:'published',certificate_template:{title:'SERTIFIKAT IN HOUSE TRAINING',page:'A4-landscape'}
  }).select('id,event_code,title,topic,organizer,room_id,start_at,end_at,venue,instructor_json,learning_objectives,status').single()
  setWorking(false)
  if(saveError||!data){setError('Kegiatan gagal disimpan: '+(saveError?.message||'respons kosong'));return}
  setShowForm(false);setNotice('Kegiatan IHT berhasil disimpan.');setTitle('');setTopic('')
  await load();void openEvent(data as EventRow)
 }
 const addStaff=async()=>{
  if(!canManage||!active||!detailReady||!selectedStaff||working||busyId||mutation.current)return
  mutation.current=true
  try{
  const p=staff.find(x=>x.id===selectedStaff);if(!p){setError('Tenaga kerja tidak ditemukan.');return}
  setWorking(true);setError('')
  const matched=rooms.find(x=>x.name.trim().toLowerCase()===(p.source_unit||'').trim().toLowerCase())
  const {error:e}=await education().from('education_participants').upsert({
   event_id:active.id,participant_type:'staff',staff_id:p.id,participant_code:p.id,full_name:p.display_name,
   institution:'UPT RSUD Sultan Syarif Mohamad Alkadrie Kota Pontianak',profession_or_program:p.profession_group||p.position_title||'',
   room_id:matched?.id??active.room_id,status:'registered'
  },{onConflict:'event_id,participant_type,participant_code',ignoreDuplicates:true})
  setWorking(false);if(e){setError('Peserta gagal ditambahkan: '+e.message);return}
  setNotice('Peserta ditambahkan dari Direktori Tenaga Kerja.');setSelectedStaff('');await openEvent(active)
  }catch(err){setError(err instanceof Error?err.message:'Operasi kegiatan gagal. Muat ulang status sebelum mencoba lagi.');setWorking(false);setBusyId('')}
  finally{mutation.current=false}

 }
 const markPresent=async(p:Participant)=>{
  if(!canManage||!active||!detailReady||p.event_id!==active.id||!participants.some(x=>x.id===p.id)||busyId||working||mutation.current)return
  mutation.current=true
  try{
  setBusyId(p.id);setError('')
  const {data:auth,error:authError}=await aurekaSupabase.auth.getUser()
  if(authError||!auth.user||auth.user.id!==userId||!mounted.current||activeEventId.current!==active.id){setBusyId('');setError('Sesi autentikasi tidak tersedia atau telah berubah.');return}
  const {data:confirmed,error:e}=await education().rpc('confirm_iht_attendance',{p_event_id:active.id,p_participant_id:p.id})
  setBusyId('');if(e||!confirmed?.success){setError('Presensi gagal disimpan: '+(e?.message||'respons belum terkonfirmasi'));return}
  if(!mounted.current||activeEventId.current!==active.id)return
  setNotice('Kehadiran peserta telah dicatat.');await openEvent(active)
  }catch(err){setError(err instanceof Error?err.message:'Operasi kegiatan gagal. Muat ulang status sebelum mencoba lagi.');setWorking(false);setBusyId('')}
  finally{mutation.current=false}

 }
 const issueCertificate=async(p:Participant)=>{
  if(!canManage||!active||!detailReady||p.event_id!==active.id||!participants.some(x=>x.id===p.id)||p.status!=='completed'||busyId||working||mutation.current)return
  mutation.current=true
  try{
  const preview=window.open('about:blank','_blank')
  if(!preview){setError('Izinkan jendela browser untuk menampilkan sertifikat.');return}
  setBusyId(p.id);setError('')
  try{
   const layout=await loadCertificateLayout('in_house_training')
   if(!mounted.current||activeEventId.current!==active.id)throw new Error('Konteks kegiatan berubah.')
   const {data,error:e}=await education().rpc('reserve_in_house_training_certificate',{p_event_id:active.id,p_participant_id:p.id})
   if(e)throw e
   const reservation=(Array.isArray(data)?data[0]:data) as any
   const number=String(reservation?.certificate_number||''),code=String(reservation?.verification_code||'')
   if(!number||!code||!reservation?.id||!reservation?.issue_date)throw new Error('Identitas sertifikat belum lengkap dari server.')
   const proposedSnapshot={kind:'in_house_training',event_id:active.id,participant_id:p.id,
    layout,data:{event:active,participant:p}}
   if(!mounted.current||activeEventId.current!==active.id)throw new Error('Konteks kegiatan berubah; muat ulang status sertifikat.')
   const {data:frozen,error:freezeError}=await education().rpc('freeze_browser_certificate_snapshot',{
    p_certificate_id:String(reservation.id),p_snapshot:proposedSnapshot
   })
   if(freezeError)throw freezeError
   if(!matchesTrainingSnapshot(frozen?.snapshot,active.id,p.id))throw new Error('Snapshot server tidak sesuai kegiatan dan peserta. PDF tidak dibuat.')
   if(!mounted.current||activeEventId.current!==active.id)throw new Error('Konteks kegiatan berubah.')
   const snapshot=frozen.snapshot as typeof proposedSnapshot
   const pdf=makePdf(snapshot.data.event,snapshot.data.participant,number,code,normalizeCertificateLayout(snapshot.layout,'in_house_training'),String(reservation.issue_date))
   const url=URL.createObjectURL(pdf)
   preview.location.href=url
   window.setTimeout(()=>URL.revokeObjectURL(url),60_000)
   await openEvent(active)
   setNotice('Sertifikat '+number+' diterbitkan sebagai data nomor/verifikasi; PDF dibuat sementara di browser tanpa Storage.')
  }catch(err){preview.close();setError('Sertifikat gagal diterbitkan: '+(err instanceof Error?err.message:'Kesalahan tidak diketahui.'))}
  finally{setBusyId('')}
  }catch(err){setError(err instanceof Error?err.message:'Operasi kegiatan gagal. Muat ulang status sebelum mencoba lagi.');setWorking(false);setBusyId('')}
  finally{mutation.current=false}

 }
 const download=async(c:Certificate)=>{
  if(!active||!detailReady||c.event_id!==active.id||!certificates.some(x=>x.id===c.id)||busyId||working){setError('Detail sertifikat belum terverifikasi untuk kegiatan aktif.');return}
  const participant=participants.find(p=>p.id===c.participant_id)
  if(!participant){setError('Peserta sertifikat tidak dapat ditemukan.');return}
  const preview=window.open('about:blank','_blank')
  if(!preview){setError('Izinkan jendela browser untuk membuka PDF.');return}
  try{
   if(!mounted.current||activeEventId.current!==active.id)throw new Error('Konteks kegiatan berubah.')
   const frozen=c.render_snapshot
   if(!frozen||!matchesTrainingSnapshot(frozen,active.id,participant.id))throw new Error('Sertifikat belum final atau snapshot tidak sesuai. Lanjutkan penerbitan terlebih dahulu.')
   const pdf=makePdf(frozen.data.event,frozen.data.participant,c.certificate_number,c.verification_code,normalizeCertificateLayout(frozen.layout,'in_house_training'),c.issue_date)
   const url=URL.createObjectURL(pdf)
   preview.location.href=url
   window.setTimeout(()=>URL.revokeObjectURL(url),60_000)
  }catch(err){preview.close();setError(err instanceof Error?err.message:'PDF gagal dibangun.')}
 }
 const countUpcoming=useMemo(()=>events.filter(x=>new Date(x.start_at).getTime()>=Date.now()&&x.status!=='cancelled').length,[events])
 const countDone=useMemo(()=>events.filter(x=>x.status==='completed').length,[events])
 const filtered=useMemo(()=>events.filter(x=>(x.title+' '+x.event_code+' '+x.topic).toLowerCase().includes(search.toLowerCase())),[events,search])
 const certFor=(participantId:string)=>detailReady?certificates.find(x=>x.event_id===active?.id&&x.participant_id===participantId&&!x.revoked_at)||null:null
 const participantStatuses=Array.from(new Set(participants.map(p=>p.status))).sort()
 const visibleParticipants=detailReady?participants.filter(p=>{const cert=certFor(p.id);return (participantStatus==='all'||p.status===participantStatus)&&(certificateFilter==='all'||(certificateFilter==='issued'?!!cert?.render_snapshot:!cert?.render_snapshot))&&[p.full_name,p.participant_code,p.profession_or_program,rooms.find(r=>r.id===p.room_id)?.name,cert?.certificate_number].filter(Boolean).join(' ').toLocaleLowerCase('id-ID').includes(participantSearch.trim().toLocaleLowerCase('id-ID'))}):[]

 const trainingDialogRef = useAccessibleDialog<HTMLElement>({open:showForm,onClose:()=>{if(!working)setShowForm(false)},closeOnEscape:!working,lockScroll:true})
 return <section className="ihtWorkspace">
  <WorkspaceModuleHeader title="In House Training"/>
  <p className="diklatVerificationNote">QR sertifikat memverifikasi register AUREKA, bukan tanda tangan elektronik tersertifikasi. Area tanda tangan pada PDF belum memuat aset pejabat terotorisasi.</p>
  {canManage&&<div className="ihtActions"><button type="button" onClick={()=>setShowTemplateEditor(true)}>Atur template sertifikat</button></div>}
  {showTemplateEditor&&<CertificateTemplateEditor templateKey="in_house_training" role={role} onClose={()=>setShowTemplateEditor(false)}/>} 
  {error&&<div className="ihtNotice error" role="alert">{error}</div>}{notice&&<div className="ihtNotice" role="status">{notice}</div>}
  {dataFirst&&view!=='detail'&&!loading&&!working&&!error&&reportSnapshot&&<AggregateReportStudio key={reportSnapshot} report={{title:'Draf tinjauan register IHT',source:'education_events · in_house_training',scope:'Kegiatan yang dimuat dan diizinkan RLS, tanpa filter pencarian',snapshot:reportSnapshot,method:'Hitungan status kegiatan existing.',limitation:'Kegiatan sesuai cakupan RLS yang berhasil dimuat; bukan capaian kompetensi. Tidak memuat nama, peserta, atau sertifikat.',metrics:[['Kegiatan dimuat',events.length],['Selesai',countDone],['Dibatalkan',events.filter(x=>x.status==='cancelled').length],['Status lain',events.filter(x=>x.status!=='completed'&&x.status!=='cancelled').length]]}}/>}
  {view==='overview'&&<>
   <div className="ihtMetrics"><div><span>Total Kegiatan</span><b>{events.length}</b></div><div><span>Kegiatan Selesai</span><b>{countDone}</b></div><div><span>Kegiatan Terjadwal</span><b>{countUpcoming}</b></div></div>
   <div className="ihtCard"><h3>Ringkasan pelatihan</h3><button type="button" disabled={loading} onClick={()=>setView('list')}>Lihat In House Training</button>{canManage&&<button type="button" onClick={()=>setShowForm(true)}>＋ Tambah Kegiatan</button>}</div>
  </>}
  {view==='list'&&<>
   <div className="ihtActions"><button type="button" onClick={()=>setView('overview')}>Kembali ke ringkasan</button><button type="button" disabled={loading} onClick={()=>void load()}>Muat ulang</button><input aria-label="Cari kegiatan IHT" placeholder="Cari kegiatan…" value={search} onChange={e=>setSearch(e.target.value)}/>{canManage&&<button type="button" onClick={()=>setShowForm(true)}>＋ Tambah Kegiatan</button>}</div>
   {loading?<div className="ihtCard">Memuat register…</div>:filtered.length===0?<div className="ihtCard">{error?'Register belum dapat dipastikan lengkap.':events.length?'Tidak ada kegiatan yang cocok dengan pencarian.':'Belum ada kegiatan In House Training.'}</div>:<div className="ihtCard"><WorkspaceTableViewport label="Register kegiatan IHT" className="ihtTableWrap" dataFirst={dataFirst}><table><thead><tr><th scope="col">Kode</th><th scope="col">Kegiatan</th><th scope="col">Jadwal</th><th scope="col">Unit</th><th scope="col">Status</th><th scope="col">Tindakan</th></tr></thead><tbody>{filtered.map(x=><tr key={x.id}><td>{x.event_code}</td><td><b>{x.title}</b><small>{x.topic}</small></td><td>{dateLabel(x.start_at)}</td><td>{rooms.find(y=>y.id===x.room_id)?.name||'Seluruh RS'}</td><td>{x.status}</td><td><button type="button" onClick={()=>void openEvent(x)}>Lihat Detail</button></td></tr>)}</tbody></table></WorkspaceTableViewport></div>}
  </>}
  {view==='detail'&&active&&<>
   <div className="ihtActions"><button type="button" disabled={!!busyId||mutation.current} onClick={leaveDetail}>← Kembali ke Register</button><button type="button" disabled={working||!!busyId} onClick={()=>void openEvent(active)}>Muat Ulang</button></div>
   <div className="ihtCard"><b>{active.event_code} · {active.status}</b><h3>{active.title}</h3><p>{active.topic} · {dateLabel(active.start_at)} · {active.venue}</p><p>Penyelenggara: {active.organizer} · Narasumber: {(active.instructor_json||[]).join(', ')||'-'}</p></div>
   {(role==='ADMIN'||role==='PMKP')&&<SourceLinkedActionsPanel sourceKind="education" sourceId={active.id}/>}
   {canManage&&<div className="ihtCard"><h4>Tambah Peserta Tenaga Kerja</h4><div className="ihtActions"><div className="ihtStaffPicker"><StaffDirectoryPicker candidates={staff.filter(s=>!participants.some(p=>p.staff_id===s.id))} selectedId={selectedStaff} onSelect={setSelectedStaff} disabled={working||!!busyId||!detailReady}/></div><button type="button" disabled={!selectedStaff||working||!detailReady||!!busyId} onClick={()=>void addStaff()}>Tambah Peserta</button></div></div>}
   <div className="ihtCard"><h4>Daftar Peserta · {detailReady?participants.length:'—'}</h4>{detailReady&&!working&&<div className="ihtActions" style={{marginBlock:12}}><input type="search" aria-label="Cari peserta IHT" placeholder="Cari peserta, profesi, unit, sertifikat…" value={participantSearch} onChange={e=>setParticipantSearch(e.target.value)}/><select aria-label="Filter status peserta" value={participantStatus} onChange={e=>setParticipantStatus(e.target.value)}><option value="all">Semua status peserta</option>{participantStatuses.map(status=><option key={status} value={status}>{status}</option>)}</select><select aria-label="Filter status sertifikat" value={certificateFilter} onChange={e=>setCertificateFilter(e.target.value)}><option value="all">Semua sertifikat</option><option value="issued">Terbit</option><option value="unissued">Belum terbit</option></select><span>{visibleParticipants.length} dari {participants.length} peserta</span></div>}{working?<p role="status">Memuat peserta…</p>:!detailReady?<p role="status">Detail belum terverifikasi. Muat ulang untuk melanjutkan.</p>:participants.length===0?<p>Belum ada peserta.</p>:visibleParticipants.length===0?<p role="status">Tidak ada peserta sesuai filter.</p>:<WorkspaceTableViewport label="Register peserta dan presensi IHT" className="ihtTableWrap" dataFirst={dataFirst}><table><thead><tr><th scope="col">Nama</th><th scope="col">Profesi / Unit</th><th scope="col">Status</th><th scope="col">Sertifikat</th><th scope="col">Aksi</th></tr></thead><tbody>{visibleParticipants.map(p=>{const c=certFor(p.id);return <tr key={p.id}><td>{p.full_name}</td><td>{p.profession_or_program||'-'} · {rooms.find(x=>x.id===p.room_id)?.name||'-'}</td><td>{p.status}</td><td>{c?.render_snapshot?c.certificate_number:c?'Nomor tersedia · belum final':'Belum diterbitkan'}</td><td><div className="ihtActions">{canManage&&p.status!=='completed'&&<button type="button" disabled={!!busyId||working||!detailReady||new Date(active.start_at).getTime()>Date.now()||active.status==='cancelled'} onClick={()=>void markPresent(p)}>Konfirmasi Hadir</button>}{c?.render_snapshot?<button type="button" disabled={!!busyId||working||!detailReady} onClick={()=>void download(c)}>Unduh PDF</button>:canManage&&p.status==='completed'?<button type="button" disabled={!!busyId||working||!detailReady} onClick={()=>void issueCertificate(p)}>{c?'Lanjutkan penerbitan':'Terbitkan Sertifikat PDF'}</button>:null}</div></td></tr>})}</tbody></table></WorkspaceTableViewport>}</div>
  </>}
  {showForm&&typeof document!=='undefined'&&createPortal(<div className="ihtWorkspace" style={{display:'contents'}}><div className="ihtBackdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget&&!working)setShowForm(false)}}><section ref={trainingDialogRef} tabIndex={-1} className="ihtCard ihtDialog" role="dialog" aria-modal="true" aria-labelledby="iht-create-title"><h3 id="iht-create-title">Tambah Kegiatan In House Training</h3>
   <label>Nama kegiatan *<input value={title} onChange={e=>setTitle(e.target.value)}/></label><label>Topik / materi<input value={topic} onChange={e=>setTopic(e.target.value)}/></label><label>Penyelenggara *<input value={organizer} onChange={e=>setOrganizer(e.target.value)}/></label><label>Unit<select value={room} disabled={lockRoomScope} onChange={e=>setRoom(e.target.value)}><option value="">Seluruh Rumah Sakit</option>{rooms.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label><label>Mulai (WIB) *<input type="datetime-local" value={start} onChange={e=>setStart(e.target.value)}/></label><label>Selesai (WIB)<input type="datetime-local" value={end} onChange={e=>setEnd(e.target.value)}/></label><label>Tempat<input value={venue} onChange={e=>setVenue(e.target.value)}/></label><label>Narasumber (pisahkan dengan koma)<textarea value={instructors} onChange={e=>setInstructors(e.target.value)}/></label>
   <div className="ihtActions"><button type="button" onClick={()=>setShowForm(false)} disabled={working}>Batal</button><button type="button" onClick={()=>void create()} disabled={working}>{working?'Menyimpan…':'Simpan Kegiatan'}</button></div></section></div></div>,document.body)}
  <style>{".ihtWorkspace{display:grid;gap:14px;color:var(--text,inherit)}.ihtMetrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.ihtMetrics>div,.ihtCard{border:1px solid var(--line,rgba(80,100,120,.2));border-radius:14px;background:var(--surface,var(--bg-surface));padding:14px}.ihtMetrics span{display:block;color:var(--muted);font-size:12px}.ihtMetrics b{font-size:25px}.ihtCard p,.ihtCard small{font-size:12px;color:var(--muted)}.ihtWorkspace button{padding:8px 12px;border-radius:9px;border:1px solid var(--line,rgba(80,100,120,.25));background:var(--surface,white);color:var(--text,inherit);font:inherit;font-size:12px;font-weight:750;cursor:pointer}.ihtActions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.ihtActions input,.ihtActions select,.ihtDialog input,.ihtDialog select,.ihtDialog textarea{min-height:36px;padding:8px 10px;border:1px solid var(--line,rgba(80,100,120,.25));border-radius:8px;background:var(--surface,white);color:var(--text,inherit);font:inherit}.ihtTableWrap{overflow:auto}.ihtTableWrap table{width:100%;border-collapse:collapse;min-width:780px;font-size:12px}.ihtTableWrap th,.ihtTableWrap td{text-align:left;padding:9px;border-bottom:1px solid var(--line,rgba(80,100,120,.15))}.ihtTableWrap small{display:block}.ihtNotice{padding:10px;border-radius:10px;background:color-mix(in srgb, rgb(30 115 160) 10%, var(--bg-surface));font-size:12px}.ihtNotice.error{background:color-mix(in srgb, rgb(180 40 40) 10%, var(--bg-surface))}.ihtBackdrop{position:fixed;inset:0;z-index:var(--aureka-z-dialog,2147483500);display:grid;place-items:center;background:rgba(10,20,30,.5);padding:16px}.ihtDialog{width:min(650px,100%);max-height:90vh;overflow:auto}.ihtDialog label{display:grid;gap:5px;margin:9px 0;font-size:12px;font-weight:750}.ihtDialog input,.ihtDialog select,.ihtDialog textarea{width:100%;box-sizing:border-box}.ihtDialog textarea{min-height:60px}"}</style>
 </section>
}
