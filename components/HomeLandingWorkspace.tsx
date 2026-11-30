'use client'

import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { NavigateFn } from '@/lib/aureka/focus'
import HomeKpis from '@/components/HomeKpis'
import OperationalSignalsPanel from '@/components/governance/OperationalSignalsPanel'
import OperationsCenter from '@/components/workspace/OperationsCenter'
import {resolveDashboardRole,type DashboardDestination} from '@/lib/aureka/dashboard-role'

type Room = { id: number; name: string }
type Props = {
  supabase: SupabaseClient
  userName: string
  userId: string
  rooms: Room[]
  isAdmin: boolean
  roomId: number | null
  roomName: string | null
  manager: boolean
  scopeToRoom?: boolean
  continuum?: boolean
  dashboardRole?: string|null
  canOpenDestination?: (destination:DashboardDestination)=>boolean
  onOpenDestination?: (destination:DashboardDestination)=>void
  onNavigate: NavigateFn
  availableModules: string[]
  operations?: {scopeKey:string;role:string;roomId:number|null;canOpenRealcost:boolean}
  onReminderRead?: () => void
  onAskNara?: (prompt: string, pageContext: string) => void
}

export default function HomeLandingWorkspace({
  supabase,userName,userId,rooms,isAdmin,roomId,roomName,manager,scopeToRoom=false,continuum=false,dashboardRole,canOpenDestination,onOpenDestination,onNavigate,availableModules,onReminderRead,onAskNara,operations
}:Props) {
  // Pengingat aktif hanya ditampilkan sampai pengguna menandainya sudah dibaca.
  // Status baca disimpan per akun di database; pesan asli pada Chat Komite PMKP tetap utuh.
  const [refreshKey,setRefreshKey]=useState(0)
  const [reminders,setReminders] = useState<{id:string;at:string;body:string;sent?:number}[]>([])
  // Admin: pengingat yang sudah dikirim bisa disembunyikan dari Beranda (disimpan per akun di perangkat ini).
  const hiddenKey='aureka-reminder-hidden:'+userId
  const [hiddenReminder,setHiddenReminder]=useState<string|null>(null)
  useEffect(()=>{try{setHiddenReminder(localStorage.getItem(hiddenKey))}catch{setHiddenReminder(null)}},[hiddenKey])
  const hideReminder=(id:string)=>{setHiddenReminder(id);try{localStorage.setItem(hiddenKey,id)}catch{/* abaikan */}}
  const [reminderSaving,setReminderSaving] = useState<string|null>(null)
  useEffect(()=>{
    if(!userId){setReminders([]);return}
    let cancelled=false
    if(manager||roomId==null){
      // Pengelola / cakupan semua ruangan: tampilkan pengingat terakhir yang dikirim Komite PMKP (digabung per isi pesan).
      ;(async()=>{
        const sys=supabase.schema('aureka_system')
        const {data:convs,error}=await sys.from('support_conversations')
          .select('id,created_at')
          .eq('subject','Pengingat Komite PMKP')
          .gt('created_at',new Date(Date.now()-30*86400000).toISOString())
          .order('created_at',{ascending:false})
          .limit(200)
        if(error||cancelled||!convs?.length){if(!cancelled)setReminders([]);return}
        const ids=(convs as any[]).map(c=>String(c.id))
        const {data:msgs}=await sys.from('support_messages').select('conversation_id,body,created_at').in('conversation_id',ids).order('created_at',{ascending:true})
        if(cancelled)return
        const first=new Map<string,string>()
        for(const m of (msgs??[]) as any[]){const k=String(m.conversation_id);if(!first.has(k))first.set(k,String(m.body||''))}
        const latest=(convs as any[])[0]
        const body=first.get(String(latest.id))||''
        const sent=(convs as any[]).filter(c=>(first.get(String(c.id))||'')===body).length
        setReminders([{id:String(latest.id),at:String(latest.created_at),body,sent}])
      })().catch(()=>{if(!cancelled)setReminders([])})
      return()=>{cancelled=true}
    }
    ;(async()=>{
      const sys=supabase.schema('aureka_system')
      const {data:convs,error}=await sys.from('support_conversations')
        .select('id,created_at')
        .eq('subject','Pengingat Komite PMKP')
        .eq('room_id',roomId)
        .gt('created_at',new Date(Date.now()-30*86400000).toISOString())
        .order('created_at',{ascending:false})
        .limit(20)
      if(error)throw error
      if(cancelled||!convs?.length){if(!cancelled)setReminders([]);return}
      const conversationIds=(convs as any[]).map(c=>String(c.id))
      const {data:reads,error:readError}=await sys.from('support_reminder_reads')
        .select('conversation_id')
        .eq('user_id',userId)
        .in('conversation_id',conversationIds)
      if(readError)throw readError
      if(cancelled)return
      const readIds=new Set((reads??[]).map((row:any)=>String(row.conversation_id)))
      const unreadConversations=(convs as any[]).filter(c=>!readIds.has(String(c.id))).slice(0,5)
      if(!unreadConversations.length){setReminders([]);return}
      const unreadIds=unreadConversations.map(c=>String(c.id))
      const {data:msgs,error:messageError}=await sys.from('support_messages')
        .select('conversation_id,body,created_at')
        .in('conversation_id',unreadIds)
        .order('created_at',{ascending:true})
      if(messageError)throw messageError
      if(cancelled)return
      setReminders(unreadConversations.map(c=>({
        id:String(c.id),
        at:String(c.created_at),
        body:String((msgs??[]).find((m:any)=>m.conversation_id===c.id)?.body||'')
      })))
    })().catch(()=>{
      if(!cancelled)setReminders([])
    })
    return()=>{cancelled=true}
  },[supabase,roomId,manager,userId,refreshKey])

  const markReminderRead=async(reminderId:string)=>{
    if(!userId||reminderSaving===reminderId)return
    setReminderSaving(reminderId)
    try{
      const {error}=await supabase.schema('aureka_system').from('support_reminder_reads')
        .insert({conversation_id:reminderId,user_id:userId})
      // Duplicate requests are idempotent: the original read timestamp remains unchanged.
      if(error&&error.code!=='23505')throw error
      setReminders(current=>current.filter(item=>item.id!==reminderId))
      onReminderRead?.()
    }catch{
      window.dispatchEvent(new CustomEvent('aureka:notification',{detail:{
        message:'Pengingat belum dapat ditandai sudah dibaca. Periksa koneksi dan coba kembali.',
        kind:'error',
        module:'Pengingat Komite PMKP'
      }}))
    }finally{
      setReminderSaving(current=>current===reminderId?null:current)
    }
  }

  const activityKey=JSON.stringify([userId,scopeToRoom,roomId,roomName,refreshKey])
  const [activityResult,setActivity] = useState<{key:string;lastAt:string|null;pending:{label:string;count:number;module:string}[];partial:boolean}>({key:'',lastAt:null,pending:[],partial:false})
  const activityLoading=activityResult.key!==activityKey
  const activity=activityLoading?{lastAt:null,pending:[],partial:false}:activityResult
  useEffect(() => {
    let cancelled=false
    if(!userId){setActivity({key:activityKey,lastAt:null,pending:[],partial:true});return}
    if(scopeToRoom&&roomId==null){setActivity({key:activityKey,lastAt:null,pending:[],partial:true});return}
    const q=(schema:string,table:string)=>supabase.schema(schema).from(table)
    const scoped=(query:any,column:string,value:unknown)=>scopeToRoom&&value!=null?query.eq(column,value):query
    ;(async()=>{
      const jobs=await Promise.all([
        scoped(q('aureka_quality','quality_records').select('updated_at').eq('entered_by',userId),'room_id',roomId).order('updated_at',{ascending:false}).limit(1),
        scoped(q('aureka_quality','quality_records').select('id',{count:'exact',head:true}).eq('entered_by',userId).in('status',['draft','reopened']),'room_id',roomId),
        scoped(q('aureka_quality','clinical_pathway_audits').select('updated_at').or('created_by.eq.'+userId+',updated_by.eq.'+userId),'room_id',roomId).order('updated_at',{ascending:false}).limit(1),
        scoped(q('aureka_quality','clinical_pathway_audits').select('id',{count:'exact',head:true}).eq('created_by',userId).in('status',['draft','reopened']),'room_id',roomId),
        scoped(q('aureka_quality','clinical_death_audits').select('updated_at').or('created_by.eq.'+userId+',updated_by.eq.'+userId),'room_id',roomId).order('updated_at',{ascending:false}).limit(1),
        scoped(q('aureka_quality','clinical_death_audits').select('id',{count:'exact',head:true}).eq('created_by',userId).in('status',['draft','reopened']),'room_id',roomId),
        scoped(q('aureka_patient_safety','incidents').select('updated_at').eq('created_by',userId),'unit_name',roomName).order('updated_at',{ascending:false}).limit(1),
        scoped(q('aureka_patient_safety','incidents').select('id',{count:'exact',head:true}).eq('created_by',userId).in('status',['draft','submitted','under_review','investigation']),'unit_name',roomName),
        scoped(q('aureka_risk','risk_register').select('updated_at').or('created_by.eq.'+userId+',updated_by.eq.'+userId),'unit_id',roomId).order('updated_at',{ascending:false}).limit(1),
        scoped(q('aureka_risk','risk_register').select('id',{count:'exact',head:true}).eq('created_by',userId).neq('status','Controlled').neq('status','Accepted'),'unit_id',roomId),
        scoped(q('aureka_risk','mitigation_plans').select('updated_at').eq('created_by',userId),'owner_room_id',roomId).order('updated_at',{ascending:false}).limit(1),
        scoped(q('aureka_risk','mitigation_plans').select('id',{count:'exact',head:true}).eq('created_by',userId).in('status',['pending_kabid','pending_director','pending_board','in_progress']),'owner_room_id',roomId),
      ])
      if(cancelled)return
      const [qualityLast,quality,cpLast,cp,deathLast,death,incidentLast,incidents,riskLast,risks,planLast,plans]=jobs
      const dates=[qualityLast,cpLast,deathLast,incidentLast,riskLast,planLast].flatMap(result=>(result.data??[]).map((row:any)=>String(row.updated_at??''))).filter(Boolean).sort()
      const lastAt=dates.at(-1)||null
      const pending=[
        {label:'Catatan indikator mutu yang belum selesai',count:quality.count??0,module:'Indikator Mutu'},
        {label:'Audit Clinical Pathway yang masih draf/perbaikan',count:cp.count??0,module:'Peningkatan Kinerja Klinis'},
        {label:'Telaah klinis/kematian yang masih draf/perbaikan',count:death.count??0,module:'Peningkatan Kinerja Klinis'},
        {label:'Laporan insiden yang masih dalam proses',count:incidents.count??0,module:'Keselamatan Pasien'},
        {label:'Risiko yang masih memerlukan pengendalian',count:risks.count??0,module:'Manajemen Risiko'},
        {label:'Rencana mitigasi yang masih berjalan/menunggu persetujuan',count:plans.count??0,module:'Manajemen Risiko'},
      ].filter(item=>item.count>0)
      setActivity({key:activityKey,lastAt,pending,partial:jobs.some(result=>Boolean(result.error))||[quality,cp,death,incidents,risks,plans].some(result=>result.count==null)})
    })().catch(()=>{if(!cancelled)setActivity({key:activityKey,lastAt:null,pending:[],partial:true})})
    return()=>{cancelled=true}
  },[supabase,userId,scopeToRoom,roomId,roomName,refreshKey])

  const roleProfile=continuum&&canOpenDestination&&onOpenDestination?resolveDashboardRole(dashboardRole,canOpenDestination):null
  const firstName = userName.trim().split(/\s+/)[0] || 'Pengguna'
  const greeting = (() => {
    const h = Number(new Intl.DateTimeFormat('en-US',{hour:'2-digit',hour12:false,timeZone:'Asia/Pontianak'}).format(new Date()))
    return h<4?'Selamat malam':h<11?'Selamat pagi':h<15?'Selamat siang':h<18?'Selamat sore':'Selamat malam'
  })()
  const dateLabel = new Intl.DateTimeFormat('id-ID',{weekday:'long',day:'2-digit',month:'long',year:'numeric',timeZone:'Asia/Pontianak'}).format(new Date())

  const lastActivityLabel = activity.lastAt
    ? new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Pontianak'}).format(new Date(activity.lastAt))
    : activityLoading?'Memuat aktivitas…':activity.partial?'Aktivitas belum dapat dipastikan':'Belum ada aktivitas tercatat'

  const pendingSection=<section className="ccSection ccPrioritySection" aria-label="Antrean pekerjaan">
        <div className="ccSectionHead"><div><h2>Perlu tindak lanjut</h2>{continuum&&<p className="ccSectionSub">Catatan yang terkait dengan akun ini</p>}</div><span className="ccSectionMeta" role="status">{activityLoading?'Memuat…':activity.partial?(activity.pending.length?'Sebagian · '+activity.pending.reduce((sum,item)=>sum+item.count,0)+' item':'Belum tersedia'):activity.pending.reduce((sum,item)=>sum+item.count,0)+' item'}</span></div>
        <div className="ccPanel">
          {activityLoading?<div className="ccEmpty" role="status">Memuat antrean pekerjaan…</div>:activity.pending.length ? <div className="ccWorkList">{activity.pending.map(item=><button type="button" className="ccWorkItem" key={item.module+item.label} onClick={()=>onNavigate(item.module==='Keselamatan Pasien'?'safety':item.module==='Manajemen Risiko'?'risk':item.module==='Peningkatan Kinerja Klinis'?'clinical':'quality')}>
            <span className="ccWorkText"><strong>{item.label}</strong><small>{item.module}</small></span><span className="ccWorkCount">{item.count}</span>
          </button>)}</div> : <div className="ccEmpty" role="status">{activity.partial?'Antrean belum dapat dimuat sepenuhnya.':'Tidak ada pekerjaan tertunda.'}</div>}
          {activity.partial&&activity.pending.length>0&&<p className="ccNotice">Sebagian pekerjaan belum dapat dimuat.</p>}
        </div>
      </section>
  const operationSection=operations&&<OperationsCenter key={operations.scopeKey} sb={supabase} role={operations.role} roomId={operations.roomId} rooms={rooms} canOpenRealcost={operations.canOpenRealcost}/>
  const signalsSection=<OperationalSignalsPanel key={JSON.stringify([userId,roomId,refreshKey])} client={supabase} roomId={roomId} year={Number(new Intl.DateTimeFormat("en-US",{year:"numeric",timeZone:"Asia/Pontianak"}).format(new Date()))} availableModules={availableModules} onNavigate={onNavigate} onAskNara={onAskNara}/>

  return <section className="commandCentre" data-continuum-dashboard={continuum||undefined}>
    <style>{`
      .commandCentre{display:grid;gap:var(--aureka-canvas-section-gap);color:var(--aureka-color-foreground);min-width:0}
      .ccHero{position:relative;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:16px;align-items:start;padding:clamp(12px,3vw,24px) 0 20px;border-bottom:1px solid var(--aureka-canvas-divider-strong)}
      .ccHero h1{margin:8px 0 5px;color:var(--aureka-color-foreground);font-size:calc(clamp(24px,3vw,36px) * var(--aureka-canvas-heading-scale));font-weight:800;letter-spacing:-.045em;line-height:1.12}
      .ccHero p{margin:0;color:#637c91;font-size:13px;line-height:1.6}
      .ccHeroMeta{display:grid;gap:7px;justify-items:end;text-align:right}
      .ccDate{color:var(--aureka-color-foreground-secondary);font-size:12px;font-weight:750}
      .ccScope{color:var(--aureka-canvas-muted);font-size:12px;overflow-wrap:anywhere}
      .ccHeroActions{display:flex;gap:8px;flex-wrap:wrap;margin-top:15px}
      .ccActionBtn{min-height:44px;padding:9px 13px;border:1px solid var(--aureka-control-edge);border-radius:10px;background:var(--aureka-control-surface);color:var(--aureka-color-foreground);font-size:12px;font-weight:750;cursor:pointer}
      .ccActionBtn.primary{border-color:transparent;background:var(--aureka-color-primary);color:var(--aureka-color-on-primary)}
      .ccActionBtn:hover{background:var(--aureka-header-hover)}
      .ccActionBtn.primary:hover{background:var(--aureka-color-primary-hover);color:var(--aureka-color-on-primary)}
      .ccSection{display:grid;gap:12px;min-width:0}
      .ccSectionHead{display:flex;justify-content:space-between;align-items:flex-end;gap:12px}
      .ccSectionHead h2{margin:0;color:var(--aureka-color-foreground);font-size:calc(18px * var(--aureka-canvas-heading-scale));font-weight:850;letter-spacing:-.015em}
      .ccSectionHead p{margin:4px 0 0;color:#7b90a2;font-size:11px;line-height:1.5}
      .ccSectionMeta{color:var(--aureka-color-foreground-secondary);font-size:12px;text-align:right}
      .ccPanel{min-width:0;padding:0}
      .ccWorkList{display:grid;gap:8px}
      .ccWorkItem{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;padding:12px;border:1px solid var(--aureka-canvas-divider);border-radius:10px;background:transparent;color:var(--aureka-color-foreground);text-align:left;cursor:pointer}
      .ccWorkItem:hover{border-color:var(--aureka-control-edge);background:var(--aureka-header-hover)}
      .ccWorkText{display:grid;gap:4px;min-width:0}
      .ccWorkText strong{color:var(--aureka-color-foreground);font-size:12px;font-weight:750;line-height:1.4}
      .ccWorkText small{color:var(--aureka-canvas-muted);font-size:12px}
      .ccWorkCount{display:grid;place-items:center;flex:0 0 34px;width:34px;height:34px;border:1px solid var(--aureka-canvas-divider-strong);border-radius:10px;background:var(--aureka-header-control);color:var(--aureka-color-foreground);font-size:14px;font-weight:850;font-variant-numeric:tabular-nums}
      .ccEmpty{padding:12px 0;border-top:1px solid var(--aureka-canvas-divider);color:var(--aureka-color-foreground-secondary);font-size:13px;line-height:1.6;text-align:center}
      .ccFoot{display:flex;justify-content:space-between;gap:12px;align-items:center;padding:12px 0;border-top:1px solid var(--aureka-canvas-divider);color:var(--aureka-color-foreground-secondary);font-size:11px}
      .ccFoot strong{color:var(--aureka-color-foreground);font-weight:750}
      .ccReminder{display:flex;align-items:flex-start;gap:12px;padding:13px 15px;border:1px solid var(--aureka-canvas-divider-strong);border-radius:12px;background:var(--aureka-header-control);flex-wrap:wrap}
      .ccReminderMark{flex:0 0 8px;width:8px;height:8px;margin-top:5px;border-radius:50%;background:#7c9db8}
      .ccReminderBody{display:grid;gap:4px;min-width:0;flex:1}
      .ccReminderBody strong{color:var(--aureka-color-foreground);font-size:13px}
      .ccReminderBody span{color:var(--aureka-canvas-muted);font-size:13px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}
      .ccReminderActions{display:flex;gap:7px;flex-wrap:wrap}
      .ccMiniBtn{min-height:44px;padding:7px 10px;border:1px solid var(--aureka-control-edge);border-radius:10px;background:transparent;color:var(--aureka-color-foreground);font-size:10px;font-weight:750;cursor:pointer}
      .ccNotice{padding:10px 12px;border:1px solid #e5d9c5;border-radius:9px;background:#fbf8f2;color:#806b4d;font-size:11px;line-height:1.5}
      @media(max-width:900px){.ccHero{grid-template-columns:minmax(0,1fr)}.ccHeroMeta{display:flex;flex-wrap:wrap;justify-items:start;text-align:left}.ccFoot{flex-wrap:wrap}}
      /* S020: executive presentation only. Source counts and existing actions remain unchanged. */
      .commandCentre[data-continuum-dashboard]{gap:var(--aureka-canvas-section-gap)}
      [data-continuum-dashboard] .ccHero{padding:12px 0 16px;align-items:center;gap:12px}
      [data-continuum-dashboard] .ccHero h1{font-size:calc(clamp(20px,2.4vw,28px) * var(--aureka-canvas-heading-scale));letter-spacing:-.03em;margin:5px 0}
      [data-continuum-dashboard] .ccEyebrow{font-size:var(--aureka-canvas-small-size);color:var(--aureka-canvas-muted);font-weight:650}
      [data-continuum-dashboard] .ccHeroActions{margin-top:10px;gap:6px}
      [data-continuum-dashboard] .ccActionBtn{border-radius:8px;padding:7px 12px}
      [data-continuum-dashboard] .ccExecutiveDeck{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:var(--aureka-canvas-section-gap);align-items:start;min-width:0}
      [data-continuum-dashboard] .ccExecutiveTools{display:grid;gap:var(--aureka-canvas-section-gap);min-width:0}
      [data-continuum-dashboard] .ccExecutiveDeck>.ccSection,[data-continuum-dashboard] .ccExecutiveTools>.ccSection{background:var(--aureka-dialog-surface);border:1px solid var(--aureka-canvas-divider);border-radius:10px;padding:var(--aureka-canvas-block-pad);min-width:0}
      [data-continuum-dashboard] .ccSectionHead{align-items:center;flex-wrap:wrap}
      [data-continuum-dashboard] .ccSectionHead h2{font-size:calc(16px * var(--aureka-canvas-heading-scale));font-weight:750}
      [data-continuum-dashboard] .ccSectionHead .ccSectionSub{color:var(--aureka-canvas-muted);font-size:var(--aureka-canvas-small-size)}
      [data-continuum-dashboard] .ccWorkList{gap:0}
      [data-continuum-dashboard] .ccWorkItem{border:0;border-top:1px solid var(--aureka-canvas-divider);border-radius:0;padding:12px 4px}
      [data-continuum-dashboard] .ccWorkItem:last-child{border-bottom:1px solid var(--aureka-canvas-divider)}
      [data-continuum-dashboard] .ccWorkCount{border:0;border-radius:6px;background:var(--aureka-dialog-muted)}
      [data-continuum-dashboard] .ccNotice{background:var(--aureka-dialog-muted);border-color:var(--aureka-canvas-divider);color:var(--aureka-color-foreground)}
      [data-continuum-dashboard] .ccReminder{border-radius:8px}
      .ccRoleLinks{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(190px,100%),1fr));gap:8px}
      .ccRoleLink{display:grid;gap:4px;text-align:left;min-width:0;min-height:68px;background:var(--aureka-dialog-surface);color:var(--aureka-color-foreground);border:1px solid var(--aureka-canvas-divider);border-radius:8px;padding:12px;cursor:pointer}
      .ccRoleLink:hover{border-color:var(--aureka-color-primary)}
      .ccRoleLink small{color:var(--aureka-canvas-muted);line-height:1.4;overflow-wrap:anywhere}
      .ccRoleLink:focus-visible{outline:2px solid var(--aureka-color-primary);outline-offset:2px}
      @media(max-width:950px){[data-continuum-dashboard] .ccExecutiveDeck{grid-template-columns:minmax(0,1fr)}}
      @media(max-width:520px){[data-continuum-dashboard] .ccHeroActions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}[data-continuum-dashboard] .ccActionBtn{white-space:normal;overflow-wrap:anywhere;min-width:0}}
    `}</style>

    <header className="ccHero">
      <div>

        {continuum&&<p className="ccEyebrow">Dashboard · {roleProfile?.label||'Ringkasan operasional'}</p>}
        <h1>{greeting}, {firstName}.</h1>
        <div className="ccHeroActions">
          {availableModules.includes('quality')&&<button type="button" className="ccActionBtn primary" onClick={()=>onNavigate('logbook')}>Buka logbook</button>}
          <button type="button" className="ccActionBtn" onClick={()=>setRefreshKey(value=>value+1)}>Perbarui data</button>
          {availableModules.includes('safety')&&<button type="button" className="ccActionBtn" onClick={()=>onNavigate('safety',{tab:'incidents',newReport:true})}>Laporkan insiden</button>}
          {onAskNara&&<button type="button" className="ccActionBtn" onClick={()=>onAskNara('Tinjau kondisi operasional berdasarkan data AUREKA yang dapat saya akses. Sajikan temuan, prioritas, keterbatasan data, dan rekomendasi tindak lanjut.','Command Centre · '+(roomName||'Cakupan akun'))}>Analisis dengan NARA</button>}
        </div>
      </div>
      <div className="ccHeroMeta">
        <span className="ccDate">{dateLabel}</span>
        <span className="ccScope">{roomName||'Cakupan akun'}</span>
      </div>
    </header>

    {reminders.length>0 && !(reminders[0].sent && hiddenReminder===reminders[0].id) && (()=>{const r=reminders[0];const when=new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'short',timeZone:'Asia/Pontianak'}).format(new Date(r.at));return <section className="ccReminder" role="region" aria-label="Pengingat Komite PMKP">
      <span className="ccReminderMark" aria-hidden="true"/>
      <div className="ccReminderBody"><strong>Pengingat Komite PMKP · {r.sent?r.sent+' unit':reminders.length+' belum dibaca'} · {when}</strong><span>{r.body||'Buka percakapan untuk membaca pengingat.'}</span></div>
      <div className="ccReminderActions">
        <button type="button" className="ccMiniBtn" onClick={()=>window.dispatchEvent(new CustomEvent('aureka-open-support',{detail:{id:r.id}}))}>{r.sent?'Buka pesan':'Balas'}</button>
        {!r.sent&&<button type="button" className="ccMiniBtn" disabled={reminderSaving===r.id} onClick={()=>void markReminderRead(r.id)}>{reminderSaving===r.id?'Menyimpan…':'Tandai sudah dibaca'}</button>}
        {r.sent&&<button type="button" className="ccMiniBtn" onClick={()=>hideReminder(r.id)}>Sembunyikan</button>}
      </div>
    </section>})()}

    <section className="ccSection ccPerformanceSection" aria-label="Ringkasan operasional">
      <div className="ccSectionHead"><h2>Ringkasan kinerja</h2></div>
      <div className="ccPanel"><HomeKpis key={JSON.stringify([userId,roomId,isAdmin,manager,refreshKey,rooms.map(r=>[r.id,r.name])])} supabase={supabase} rooms={rooms} isAdmin={isAdmin||manager} roomId={roomId} showSafety={isAdmin||manager} onNavigate={onNavigate}/></div>
    </section>

    {roleProfile&&roleProfile.destinations.length>0&&<section className="ccSection" aria-label="Prioritas workspace sesuai peran" data-dashboard-role-workspace={dashboardRole}>
      <div className="ccSectionHead"><div><h2>{roleProfile.label}</h2><p>{roleProfile.description}</p></div></div>
      <div className="ccRoleLinks">{roleProfile.destinations.map(destination=><button key={destination.module+':'+destination.section} type="button" className="ccRoleLink" data-dashboard-destination={destination.module+':'+destination.section} onClick={()=>onOpenDestination?.(destination)}><strong>{destination.label}</strong><small>{destination.description}</small></button>)}</div>
    </section>}
    {continuum?<div className="ccExecutiveDeck" data-continuum-executive-deck>
      {pendingSection}
      <div className="ccExecutiveTools">{signalsSection}{operationSection}</div>
    </div>:<>{operationSection}{signalsSection}{pendingSection}</>}

    <footer className="ccFoot">
      <span><strong>Aktivitas terakhir:</strong> {lastActivityLabel}</span>
      <span>Ruang lingkup: {roomName||'Mengikuti kewenangan akun'}</span>
    </footer>
  </section>
}
