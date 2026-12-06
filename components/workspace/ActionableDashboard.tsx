'use client'
import PmkpPersonalValidation from '@/components/quality/PmkpPersonalValidation'
import {readWithDeadline} from '@/lib/ui/read-deadline'
import {useEffect,useMemo,useState,type ReactNode} from 'react'
import type {SupabaseClient} from '@supabase/supabase-js'
import {localDay,parsePicMonth,parseSafetySnapshot,picProgress,summarizePic,summarizeTargets,type DashboardTarget,type PicMonth,type SafetySnapshot} from '@/lib/aureka/actionable-dashboard'
import {readIndicatorResultDataset} from '@/lib/aureka/quality-result-dataset'
import {calculateIndicatorResultsForProfiles,type IndicatorResult} from '@/lib/aureka/quality-results-engine'
import {compareToTarget,usesContinuousAttainmentTarget} from '@/lib/aureka/indicator-engine'
import {parseBulkValidationPreview,type BulkValidationPreview} from '@/lib/aureka/bulk-validation'
import {missingPicAction,readyActionCounts,picReportingActive,dashboardActionView,dashboardActionStatus,type DashboardActionFilter} from '@/lib/aureka/actionable-dashboard'
import {parseOperationalSignals,type OperationalSignals} from '@/lib/aureka/operational-signals'
type Props={client:SupabaseClient;userId:string;roomId:number|null;roomName:string;canOpen:(t:DashboardTarget)=>boolean;onOpen:(t:DashboardTarget)=>void;onAskNara?:()=>void;tools?:ReactNode;ready:boolean;showPersonalValidation?:boolean;greetingName?:string}
type Source<T>={state:'loading'|'ready'|'error'|'hidden';data?:T}
const pending=<T,>(enabled:boolean):Source<T>=>({state:enabled?'loading':'hidden'})
const format=(v:number)=>v.toLocaleString('id-ID',{maximumFractionDigits:1})
const monthNames=['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des']
const time=(v:string|null)=>v?new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Pontianak'}).format(new Date(v)):'—'
const statusText=(s:Source<unknown>)=>s.state==='loading'?'Memuat…':s.state==='error'?'Belum tersedia':s.state==='hidden'?'Tidak tersedia untuk akses ini':'—'
const options=[['trend','Tren standar mutu'],['progress','Progres pelaporan PIC'],['actions','Perlu tindakan'],['activity','Aktivitas PIC terbaru']] as const
type Panel=typeof options[number][0]
const defaultPanels=options.map(x=>x[0])
const actionFilters=[['all','Semua'],['attention','Perlu tindakan'],['unknown','Belum tersedia'],['clear','Nihil']] as const
function useSource<T>(enabled:boolean,key:string,load:(signal:AbortSignal)=>Promise<T>):Source<T>{
 const [result,setResult]=useState<{key:string;source:Source<T>}|null>(null)
 useEffect(()=>{if(!enabled)return;const controller=new AbortController();void readWithDeadline(load,controller.signal).then(data=>{if(!controller.signal.aborted)setResult({key,source:{state:'ready',data}})}).catch(()=>{if(!controller.signal.aborted)setResult({key,source:{state:'error'}})});return()=>controller.abort()
 // load closes over scope encoded by key.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[enabled,key])
 return enabled&&result?.key===key?result.source:pending<T>(enabled)
}
function monthlyStatus(r:IndicatorResult,m:number){
 const x=r.monthly.find(v=>v.month===m);if(!x||!x.observations)return null
 const value=r.continuous?(usesContinuousAttainmentTarget(r.profile)?x.rate:x.mean):x.rate
 return compareToTarget(r.profile,value,r.kind==='door'||r.kind==='minutes'?'<=':'=')
}
function Graph({series,max,suffix='',onPoint}:{series:{label:string;value:number|null}[];max:number;suffix?:string;onPoint?:(i:number)=>void}){
 const y=(v:number)=>126-(v/Math.max(max,1))*100,x=(i:number)=>40+i*450/Math.max(1,series.length-1)
 const points=series.map((s,i)=>s.value===null?null:[x(i),y(s.value)] as const)
 const path=points.reduce((s,p,i)=>p?s+((i===0||points[i-1]===null)?' M':' L')+p.join(' '):s,'')
 return <><svg className="adGraph" viewBox="0 0 516 153" role="img" aria-label="Grafik tren. Nilai rinci tersedia di bawah.">
  {[0,.25,.5,.75,1].map(f=><g key={f}><line x1="40" x2="490" y1={y(max*f)} y2={y(max*f)} stroke="currentColor" opacity=".12"/><text x="34" y={y(max*f)+3} textAnchor="end" fill="currentColor" fontSize="10" opacity=".7">{format(max*f)}{suffix}</text></g>)}
  <path d={path} stroke="var(--ad-blue)" strokeWidth="2.5" fill="none" strokeLinejoin="round"/>
  {series.map((s,i)=><g key={i}>{points[i]&&<circle cx={x(i)} cy={y(s.value!)} r="3" fill="var(--ad-blue)"><title>{s.label}: {format(s.value!)}{suffix}</title></circle>}{(series.length<=12||i===0||i===series.length-1||(i+1)%5===0)&&<text x={x(i)} y="144" textAnchor="middle" fontSize="10" fill="currentColor" opacity=".7">{s.label}</text>}</g>)}
 </svg><div className="adGraphLinks" aria-label="Rincian grafik">{series.filter((_,i)=>series.length<=12||i===0||i===series.length-1||(i+1)%5===0).map(s=>{const i=series.indexOf(s);return onPoint?<button key={i} type="button" disabled={s.value===null} onClick={()=>onPoint(i)}>{s.label} <b>{s.value===null?'—':format(s.value)+suffix}</b></button>:<span key={i}>{s.label} <b>{s.value===null?'—':format(s.value)+suffix}</b></span>})}</div>{series.length>12&&<details className="adGraphDetails"><summary>Lihat seluruh nilai ({series.length})</summary><dl>{series.map((s,i)=><div key={i}><dt>Tanggal {s.label}</dt><dd>{s.value===null?'Belum tersedia':format(s.value)+suffix}</dd></div>)}</dl></details>}</>
}
export default function ActionableDashboard({client,userId,roomId,roomName,canOpen,onOpen,onAskNara,tools:extraTools,ready,showPersonalValidation,greetingName}:Props){
 const today=localDay(),year=Number(today.slice(0,4)),month=today.slice(0,7)+'-01',monthIndex=Number(today.slice(5,7))
 const monthLabel=new Intl.DateTimeFormat('id-ID',{month:'long',year:'numeric',timeZone:'Asia/Pontianak'}).format(new Date(month+'T00:00:00+07:00'))
 const [revision,setRevision]=useState(0),[preview,setPreview]=useState(false),[setting,setSetting]=useState(false),[panels,setPanels]=useState<Panel[]>(defaultPanels)
 const [actionFilter,setActionFilter]=useState<DashboardActionFilter>('all')
 const prefKey='aureka-actionable-dashboard:'+userId
 useEffect(()=>{try{const saved=JSON.parse(localStorage.getItem(prefKey)||'null');if(Array.isArray(saved))setPanels(defaultPanels.filter(x=>saved.includes(x)))}catch{}},[prefKey])
 function savePanels(next:Panel[]){setPanels(next);try{localStorage.setItem(prefKey,JSON.stringify(next))}catch{}}
 const allowed=(module:string,section:string)=>ready&&canOpen({module,section})
 const picAccess=allowed('quality','pic-performance'),picActive=picReportingActive(month),picAllowed=picAccess&&picActive,qualityAllowed=allowed('quality','result-unit'),safetyAllowed=allowed('safety','incidents'),fmeaAllowed=allowed('safety','fmea-reactive')
 const key=JSON.stringify([userId,roomId,year,month,revision])
 const pic=useSource<PicMonth>(picAllowed,key,async signal=>{const r=await client.rpc('aureka_actionable_pic_month',{p_month:month,p_room:roomId}).abortSignal(signal);if(r.error)throw r.error;return parsePicMonth(r.data,month,roomId)})
 const quality=useSource<IndicatorResult[]>(qualityAllowed,key+':'+preview,async signal=>{const d=await readIndicatorResultDataset(client,year,roomId,signal,false,preview?'ready-and-validated':'validated');return calculateIndicatorResultsForProfiles(d.profiles,d.rows,year,preview)})
 const safety=useSource<SafetySnapshot>(safetyAllowed,key+':'+fmeaAllowed,async signal=>{const r=await client.rpc('aureka_actionable_safety',{p_year:year,p_room:roomId,p_include_fmea:fmeaAllowed}).abortSignal(signal);if(r.error)throw r.error;return parseSafetySnapshot(r.data,year)})
 const signals=useSource<OperationalSignals>(ready&&panels.includes('actions'),key,async signal=>{const r=await client.rpc('aureka_operational_signals',{p_year:year,p_room:roomId}).abortSignal(signal);if(r.error)throw r.error;return parseOperationalSignals(r.data,year,roomId)})
 const reconciliationAllowed=allowed('quality','quality-reconciliation')
 const readiness=useSource<BulkValidationPreview>(Boolean(showPersonalValidation&&reconciliationAllowed&&panels.includes('actions')),key,async signal=>{const r=await client.rpc('aureka_superadmin_validation_preview',{p_year:year,p_room:roomId}).abortSignal(signal);if(r.error)throw r.error;return parseBulkValidationPreview(r.data,year,roomId)})
 const readinessCounts=readyActionCounts(signals.data?.quality?.ready,readiness.data??null)
 const validationTarget:DashboardTarget=reconciliationAllowed?{module:'quality',section:'quality-reconciliation'}:{module:'quality',section:'audit-indicators'}
 const people=useMemo(()=>pic.data?summarizePic(pic.data.rows):null,[pic.data])
 const scores=useMemo(()=>quality.data?summarizeTargets(quality.data.map(r=>r.targetMet)):null,[quality.data])
 const monthly=useMemo(()=>monthNames.map((label,i)=>({label,value:i+1>monthIndex||!quality.data?null:summarizeTargets(quality.data.map(r=>monthlyStatus(r,i+1))).percentage})),[quality.data,monthIndex])
 const progress=useMemo(()=>pic.data?picProgress(pic.data.rows,month,today):[],[pic.data,month,today])
 const latest=safety.data?.latest
 const qualityTarget=(status:'all'|'met'|'miss'|'unknown'='all',m?:number):DashboardTarget=>({module:'quality',section:'result-unit',qualityFocus:{year,month:m,status,preview}})
 const actionItems:{label:string;count:number|null|undefined;target:DashboardTarget;note?:string}[]=[
  {label:'PIC belum melapor',count:missingPicAction(pic.data?.scope_complete,people),note:people?.total===0?'Belum ada akun PIC dengan penugasan':undefined,target:{module:'quality',section:'pic-performance',picFilter:'missing'}},
  {label:'Logbook menunggu validasi',count:signals.data?.quality?.ready,note:'Status siap; belum tentu lolos pemeriksaan teknis',target:validationTarget},
  ...(showPersonalValidation&&reconciliationAllowed?[
   {label:'Logbook layak validasi massal',count:readinessCounts.eligible,note:'Lolos pemeriksaan teknis server',target:validationTarget},
   {label:'Logbook siap tetapi perlu rekonsiliasi',count:readinessCounts.blocked,note:'Review sumber, respons atau profil',target:validationTarget},
  ]:[]),
  {label:'Indikator belum memenuhi standar',count:scores?.miss,target:qualityTarget('miss')},
  {label:'Indikator belum dapat dinilai',count:scores?.unknown,target:qualityTarget('unknown')},
  {label:'IKP masih draf',count:safety.data?.draft_count,note:'Tahun '+year+' · belum dikirim',target:{module:'safety',section:'incidents',incidentFilter:{status:'draft',year}}},
  {label:'Mitigasi aktif lewat tenggat',count:signals.data?.risk?.mitigation_due,target:{module:'risk',section:'mitigation'}},
  {label:'RTL menunggu evaluasi',count:signals.data?.program?.awaiting_evaluation,target:{module:'analytics',section:'recommendations'}},
  {label:'Audit Clinical Pathway diajukan',count:signals.data?.quality?.submitted_audits,target:{module:'clinical',section:'audit-pathway'}}
 ]
 const actions=actionItems.filter(a=>allowed(a.target.module,a.target.section)&&(a.target.section!=='pic-performance'||picActive))
 const actionView=dashboardActionView(actions,actionFilter)
 const activity=people?.people.filter(x=>x.last).sort((a,b)=>Date.parse(b.last!)-Date.parse(a.last!)).slice(0,5)||[]
 const card=(label:string,value:ReactNode,note:ReactNode,target:DashboardTarget,link:string,extra?:ReactNode)=><article className="adCard"><button className="adCardAction" type="button" onClick={()=>onOpen(target)}><span className="adLabel">{label}</span><strong className="adValue">{value}</strong><span className="adNote">{note}</span>{extra}<span className="adLink">{link}<span aria-hidden="true">→</span></span></button></article>
 const rate=people&&people.total&&pic.data?.scope_complete?100*people.reported/people.total:null
 const namedSources=[{label:'Pelaporan PIC',source:pic},{label:'Capaian indikator',source:quality},{label:'Keselamatan pasien',source:safety},{label:'Antrean operasional',source:signals},{label:'Kelayakan validasi',source:readiness}].filter(x=>x.source.state!=='hidden')
 const sourceStates=namedSources.map(x=>x.source),complete=sourceStates.filter(s=>s.state==='ready').length
 const loadingCount=sourceStates.filter(s=>s.state==='loading').length,errorCount=sourceStates.filter(s=>s.state==='error').length

 /* Beranda berbasis tugas untuk HP: sapaan, aksi utama sesuai hak akses, dan tugas tertunda. Desktop menyembunyikannya lewat CSS. */
 const hour=new Date().getHours()
 const greeting=hour<11?'Selamat pagi':hour<15?'Selamat siang':hour<18?'Selamat sore':'Selamat malam'
 const taskActions=([
  ['incident','Lapor insiden','IKP, KTD, KNC',{module:'safety',section:'incidents'}],
  ['logbook','Isi logbook','Indikator mutu unit',{module:'quality',section:'audit-indicators'}],
  ['result','Lihat capaian','Hasil per unit',{module:'quality',section:'result-unit'}],
  ['risk','Catat risiko','Daftar risiko',{module:'risk',section:'register'}],
  ['validate','Validasi data','Rekonsiliasi mutu',{module:'quality',section:'quality-reconciliation'}],
  ['plan','Program & RTL','Rencana tindak lanjut',{module:'analytics',section:'recommendations'}],
 ] as const).filter(([, , ,t])=>allowed(t.module,t.section)).slice(0,4)
 const pendingTasks:{id:string;label:string;tone:'warn'|'alert';target:DashboardTarget}[]=[]
 if(safetyAllowed&&safety.data?.draft_count)pendingTasks.push({id:'drafts',label:format(safety.data.draft_count)+' draf insiden belum dilaporkan',tone:'alert',target:{module:'safety',section:'incidents',incidentFilter:{status:'draft',year}}})
 if(picAllowed&&people&&pic.data?.scope_complete&&people.missing>0)pendingTasks.push({id:'pic',label:format(people.missing)+' PIC belum melapor bulan ini',tone:'warn',target:{module:'quality',section:'pic-performance',picFilter:'missing'}})
 return <section className="adDashboard" data-actionable-dashboard>
 <section className="adTaskHome" aria-label="Beranda tugas">
  <div className="adTaskGreeting"><span>{greeting},</span><strong>{greetingName||'Selamat datang'}</strong></div>
  {taskActions.length>0&&<><h2 className="adTaskTitle">Mau ngapain hari ini?</h2><div className="adTaskGrid">{taskActions.map(([id,label,hint,target])=><button key={id} type="button" data-task={id} onClick={()=>onOpen(target)}><span className="adTaskIcon" aria-hidden="true"/><strong>{label}</strong><small>{hint}</small></button>)}</div></>}
  <h2 className="adTaskTitle">Tugas saya</h2>
  <div className="adTaskList">{pendingTasks.length?pendingTasks.map(task=><button key={task.id} type="button" data-tone={task.tone} onClick={()=>onOpen(task.target)}><span className="adTaskDot" aria-hidden="true"/><span>{task.label}</span><span aria-hidden="true">›</span></button>):<p>Tidak ada tugas tertunda. Ringkasan lengkap ada di bawah.</p>}</div>
 </section>
 <header className="adHead"><div className="adHeadline"><p className="adKicker">Mutu dan keselamatan pasien</p><h1>Dashboard mutu &amp; keselamatan pasien</h1><p className="adScopeLine"><span>{roomName}</span><span>{monthLabel}</span><span>Tahun profil {year}</span></p></div><div className="adControls">{allowed('insights','')&&<button type="button" onClick={()=>onOpen({module:'insights',section:''})}>Analitik lengkap</button>}{onAskNara&&<button type="button" onClick={onAskNara}>NARA</button>}<button type="button" onClick={()=>setSetting(v=>!v)} aria-expanded={setting}>Atur dashboard</button><button type="button" className="adPrimaryAction" onClick={()=>setRevision(v=>v+1)}>Segarkan data</button></div></header>
 {setting&&<section className="adPanel adSettings"><h2>Panel tambahan</h2><div>{options.map(([id,label])=><label key={id}><input type="checkbox" checked={panels.includes(id)} onChange={e=>savePanels(e.target.checked?[...panels,id]:panels.filter(x=>x!==id))}/>{label}</label>)}</div><button type="button" onClick={()=>savePanels(defaultPanels)}>Pulihkan default</button></section>}
 <section className="adOverview" style={!(picAllowed||qualityAllowed||safetyAllowed||fmeaAllowed)?{display:"none"}:undefined} hidden={!(picAllowed||qualityAllowed||safetyAllowed||fmeaAllowed)} aria-labelledby="ad-overview-heading"><div className="adSectionHeading"><h2 id="ad-overview-heading">Ringkasan kinerja</h2><span>{year}{qualityAllowed?(preview?' · Indikator: sementara':' · Indikator: tervalidasi'):''}</span></div>
 <div className="adKpis">
 {picAllowed&&card('PIC sudah melapor',people?(people.total?format(people.reported)+' / '+format(people.total):'Belum ada akun PIC'):statusText(pic),people?(pic.data?.scope_complete?(people.total?format(people.missing)+' belum melapor · '+format(people.partial)+' parsial':'Belum ada akun PIC aktif dengan unit penugasan'):'Cakupan penugasan hanya sebagian'): 'Bukti logbook siap/tervalidasi bulan berjalan',{module:'quality',section:'pic-performance'},'Monitoring PIC',rate!==null?<span className="adProgress"><i style={{width:rate+'%'}}/></span>:null)}
 {qualityAllowed&&card('Indikator memenuhi standar',scores?(scores.percentage===null?'Belum dinilai':format(scores.percentage)+'%'):statusText(quality),scores?<>{format(scores.met)} / {format(scores.total)} profil aktif<span className="adKpiBreakdown"><span data-status="met">{format(scores.met)} tercapai</span><span data-status="miss">{format(scores.miss)} belum tercapai</span><span data-status="unknown">{format(scores.unknown)} belum dinilai</span></span></>:preview?'Pratinjau siap validasi':'Hasil tervalidasi tahun berjalan',qualityTarget(),'Lihat capaian',scores?.total?<span className="adProgress segmented"><i style={{width:100*scores.met/scores.total+'%'}}/><i style={{width:100*scores.miss/scores.total+'%'}}/><i style={{width:100*scores.unknown/scores.total+'%'}}/></span>:null)}
 {safetyAllowed&&card('IKP terbaru',latest?(latest.case_category||latest.incident_type||latest.incident_code):safety.state==='ready'?'Belum ada kasus':statusText(safety),latest?<>{latest.incident_code} · {latest.unit_name}<br/>{latest.incident_type} · {latest.status==='draft'?'Draf · belum dilaporkan':latest.status} · {latest.incident_date||'Tanggal belum tercatat'}</>:'Register insiden tahun berjalan',{module:'safety',section:'incidents',incidentId:latest?.id},latest?'Buka detail kasus':'Buka register')}
 {fmeaAllowed&&card('Kandidat FMEA Reaktif',safety.data?.fmea_candidates!=null?format(safety.data.fmea_candidates):statusText(safety),safety.data?format(safety.data.submitted_count)+' insiden dilaporkan · '+format(safety.data.draft_count)+' draf tidak dihitung':'Insiden dilaporkan tanpa analisis tertaut',{module:'safety',section:'fmea-reactive',fmeaYear:year},'Buka antrean FMEA')}
 </div>
 {qualityAllowed&&<div className="adMode"><label><input type="checkbox" checked={preview} onChange={e=>setPreview(e.target.checked)}/> Tampilkan capaian sementara (termasuk siap validasi)</label><span>{preview?'Pratinjau, bukan capaian resmi.':'Capaian resmi hanya memakai data tervalidasi.'}</span></div>}
 </section>
 <div className="adDeck">
 {panels.includes('actions')&&<section className="adPanel adActionPanel"><div className="adPanelHead"><div><h2>Perlu tindakan</h2><p>Antrean pekerjaan · {year} · {roomName}</p></div></div>{actions.length>0&&<><div className="adActionFilters" role="group" aria-label="Filter antrean pekerjaan">{actionFilters.map(([id,label])=><button key={id} type="button" aria-pressed={actionFilter===id} onClick={()=>setActionFilter(id)}>{label} <b>{actionView.counts[id]}</b></button>)}</div><small>Jumlah pada filter adalah kategori pekerjaan, bukan jumlah kasus gabungan.</small></>}<div className="adList">{actionView.items.length?actionView.items.map(a=><button key={a.label} type="button" data-action-status={dashboardActionStatus(a.count)} onClick={()=>onOpen(a.target)}><span><strong>{a.label}</strong>{a.note&&<small>{a.note}</small>}</span><span className="adActionResult"><b className={a.count&&a.count>0?'adAttention':''} aria-label={a.count==null?'Belum dapat ditentukan':format(a.count)}>{a.count==null?'—':format(a.count)}</b><small>{a.count==null?'Belum tersedia':a.count>0?'Perlu tindakan':'Nihil'}</small></span><span aria-hidden="true">›</span></button>):<p className="adEmpty">{actions.length?'Tidak ada kategori pada filter ini.':'Tidak ada tujuan yang tersedia untuk akses ini.'}</p>}</div></section>}
 {qualityAllowed&&panels.includes('trend')&&<section className="adPanel adTrendPanel"><div className="adPanelHead"><div><h2>Tren pemenuhan standar mutu</h2><p>Persentase dari seluruh profil indikator aktif · {year}</p></div><button type="button" onClick={()=>onOpen(qualityTarget())}>Hasil capaian →</button></div>{quality.state==='ready'&&monthly.some(x=>x.value!==null)?<Graph series={monthly} max={100} suffix="%" onPoint={i=>onOpen(qualityTarget('all',i+1))}/>:<div className="adEmpty">{quality.state==='ready'?'Belum ada hasil yang dapat dinilai untuk grafik ini.':statusText(quality)}</div>}<small>Bulan tanpa nilai ditampilkan sebagai celah; setiap indikator memakai targetnya sendiri.</small></section>}
 {picAllowed&&panels.includes('progress')&&<section className="adPanel"><div className="adPanelHead"><div><h2>Progres pelaporan PIC</h2><p>{monthLabel} · PIC unik</p></div><button type="button" onClick={()=>onOpen({module:'quality',section:'pic-performance'})}>Monitoring →</button></div>{people&&people.total&&pic.data?.scope_complete?<Graph series={progress} max={people.total}/>:<div className="adEmpty">{pic.state==='ready'?'Belum ada basis penugasan lengkap untuk grafik.':statusText(pic)}</div>}<small>Kurva berdasarkan tanggal input pertama logbook periode ini yang saat ini siap/tervalidasi; bukan waktu perubahan status.</small></section>}

 {picAllowed&&panels.includes('activity')&&<section className="adPanel"><div className="adPanelHead"><div><h2>Pelaporan PIC terbaru</h2><p>Logbook periode berjalan yang siap/tervalidasi</p></div><button type="button" onClick={()=>onOpen({module:'quality',section:'pic-performance',picFilter:'reported'})}>Lihat semua →</button></div><div className="adList">{activity.length?activity.map(a=><button type="button" key={a.id} onClick={()=>onOpen({module:'quality',section:'pic-performance',picFilter:'reported'})}><span><strong>{a.name}</strong><small>{a.rooms} · {format(a.records)} logbook</small></span><small>{time(a.last)}</small><span aria-hidden="true">›</span></button>):<div className="adEmpty">{pic.state==='ready'?'Belum ada aktivitas pelaporan yang memenuhi definisi.':statusText(pic)}</div>}</div></section>}
 </div>
 {(Boolean(showPersonalValidation&&ready&&userId)||picAccess&&!picActive)&&<section className="adAdministration" aria-labelledby="ad-administration-heading"><div className="adSectionHeading"><h2 id="ad-administration-heading">Pengelolaan mutu</h2><span>Validasi dan pelaporan</span></div>
 {showPersonalValidation&&ready&&userId&&<PmkpPersonalValidation key={userId} client={client} userId={userId} defaultYear={year} onCompleted={()=>setRevision(v=>v+1)}/>}
 {picAccess&&!picActive&&<section className="adPanel" data-pmkp-transition aria-label="Masa transisi pelaporan PIC"><div className="adPanelHead"><div><h2>Pelaporan terpusat oleh Superadmin</h2><p>Periode 2026 · Statistisi PMKP mengelola pelaporan seluruh unit. Monitoring kewajiban PIC individual mulai Januari 2027.</p></div><button type="button" onClick={()=>onOpen({module:'quality',section:'pic-performance'})}>Persiapan PIC →</button></div><small>Belum ada kewajiban pelaporan PIC individual pada masa transisi. Data logbook tetap diperiksa dan disahkan melalui alur validasi yang berlaku.</small></section>}
 </section>}
 {namedSources.length>0&&<section className="adSourceStatus" aria-label="Ketersediaan data dashboard"><div className="adSourceSummary"><div><strong>Status sumber data</strong><p role="status">{complete} dari {sourceStates.length} sumber tersedia{loadingCount?' · '+loadingCount+' memuat':''}{errorCount?' · '+errorCount+' gagal dibaca':''}</p></div>{errorCount>0&&<button type="button" onClick={()=>setRevision(v=>v+1)}>Coba lagi</button>}</div><details><summary>Rincian sumber data</summary><ul>{namedSources.map(({label,source})=><li key={label}><span>{label}</span><strong data-state={source.state}>{source.state==='ready'?'Tersedia':source.state==='loading'?'Memuat…':'Gagal dibaca'}</strong></li>)}</ul></details></section>}
 <footer className="adFooter"><span role="status">{complete}/{sourceStates.length} sumber berhasil dibaca{sourceStates.some(x=>x.state==='error')?' · Sebagian sumber belum tersedia':''} · Data sesuai kewenangan</span><span>— = belum tersedia, bukan nol</span></footer>
 {extraTools}
 </section>
}
