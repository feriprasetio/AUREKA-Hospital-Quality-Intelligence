'use client'
import { useAccessibleDialog } from '@/components/layout/useAccessibleDialog'
import {useCallback,useEffect,useMemo,useRef,useState} from 'react'
import dynamic from 'next/dynamic'
import {createPortal,flushSync} from 'react-dom'
import AsyncStatePanel from '@/components/AsyncStatePanel'
import WorkspaceSkeleton from '@/components/WorkspaceSkeleton'
import AdaptiveWorkspaceShell from '@/components/workspace/AdaptiveWorkspaceShell'
import {sanitizeNotificationText,toUserFacingError} from '@/lib/ui/error-feedback'
import {readWithDeadline} from '@/lib/ui/read-deadline'
import {parseAuthCallbackError} from '@/lib/aureka/auth-callback'
import {resolveAdminWorkspaceRoomId} from '@/lib/aureka/workspace-scope'
import {type SupabaseClient} from '@supabase/supabase-js'
import {aurekaSupabase} from '@/lib/aureka/supabase'
import {requestUsernameAuth} from '@/lib/aureka/username-auth'
import type {RiskFocus,SafetyFocus} from '@/lib/aureka/focus'
import {localDay,type DashboardTarget} from '@/lib/aureka/actionable-dashboard'
import DashboardTools from '@/components/workspace/DashboardTools'
import {LiquidGlass} from '@/components/LiquidGlass'
import PublicLandingPage from '@/components/PublicLandingPage'
import { AUREKA_PRIMARY_NAV, AUREKA_NAVIGATION_GROUPS, type AurekaRole, type AurekaNavigationGroup, type SecretariatSection } from '@/lib/aureka/module-registry'
import TableSortEnhancer from '@/components/TableSortEnhancer'
import FormSpeedEnhancer from '@/components/FormSpeedEnhancer'
import type {GeneralSettingsSection} from '@/components/GeneralSettings'
import { setAurekaMode, useAurekaMode } from '@/lib/ui/aureka-mode'
import { readWorkspaceHash } from '@/lib/aureka/workspace-route'
import { resolveContinuumWorkspace } from '@/lib/aureka/continuum-workspace'
import { clearContinuumSession } from '@/lib/aureka/continuum-session'
import UnifiedModuleNavigation from '@/components/navigation/UnifiedModuleNavigation'
import ArcticCategoryNavigation from '@/components/navigation/ArcticCategoryNavigation'
import MobileMaterialNavigation from '@/components/navigation/MobileMaterialNavigation'
import ArcticQuickNavigation from '@/components/navigation/ArcticQuickNavigation'
import CorakInsang from '@/components/ui/CorakInsang'
import SpatialNavigationSettings from '@/components/navigation/SpatialNavigationSettings'
import AurekaModal from '@/components/ui/AurekaModal'
import UnifiedImportCenter from '@/components/UnifiedImportCenter'
import { DEFAULT_SPATIAL, SPATIAL_NAV_KEY, readSpatialPreferences, saveSpatialPreferences, cycleSpatialMode, effectiveSpatialMode, effectiveSpatialPreferences, type SpatialPreferences } from '@/lib/ui/spatial-navigation'
import ModuleErrorBoundary from '@/components/layout/ModuleErrorBoundary'
import {useIdleLogout} from '@/components/layout/useIdleLogout'
const ActionableDashboard=dynamic(()=>import('@/components/workspace/ActionableDashboard'),{ssr:false,loading:()=>workspaceChunkLoading('Dashboard')})
const PicPerformanceWorkspace=dynamic(()=>import('@/components/PicPerformanceWorkspace'),{ssr:false,loading:()=>workspaceChunkLoading('Monitoring Kinerja PIC')})
const StudentOrientationWorkspace=dynamic(()=>import('@/components/StudentOrientationWorkspace'),{ssr:false,loading:()=>workspaceChunkLoading('Orientasi Mahasiswa')})
const InHouseTrainingWorkspace=dynamic(()=>import('@/components/InHouseTrainingWorkspace'),{ssr:false,loading:()=>workspaceChunkLoading('In House Training')})
const NaraCompanion=dynamic(()=>import('@/components/NaraCompanion'),{ssr:false})
const NaraAIWorkspace=dynamic(()=>import('@/components/NaraAIWorkspace'),{ssr:false,loading:()=>workspaceChunkLoading('NARA AI')})
const InfographicsDashboard=dynamic(()=>import('@/components/governance/InfographicsDashboard'),{ssr:false,loading:()=>workspaceChunkLoading('Infografis')})
const PublicPublicationDesk=dynamic(()=>import('@/components/governance/PublicPublicationDesk'),{ssr:false,loading:()=>workspaceChunkLoading('Konsol Publikasi Publik')})
const workspaceChunkLoading=(label:string)=><WorkspaceSkeleton label={label}/>
const QualityIndicatorWorkspace=dynamic(()=>import('@/components/QualityIndicatorWorkspace'),{ssr:false,loading:()=>workspaceChunkLoading('Audit Indikator Mutu')})
const QualitySettingsWorkspace=dynamic(()=>import('@/components/QualitySettings'),{ssr:false,loading:()=>workspaceChunkLoading('Profil Indikator')})
const SpmWorkspace=dynamic(()=>import('@/components/SpmWorkspace'),{ssr:false,loading:()=>workspaceChunkLoading('Standar Pelayanan Minimal')})
const StandardsProcedureWorkspace=dynamic(()=>import('@/components/StandardsProcedureWorkspace'),{ssr:false,loading:()=>workspaceChunkLoading('Standar Prosedur Operasional')})
const QualityResultsWorkspace=dynamic(()=>import('@/components/QualityResultsWorkspace'),{ssr:false,loading:()=>workspaceChunkLoading('Hasil Capaian Mutu')})
const QualityReportingMonitor=dynamic(()=>import('@/components/QualityReportingMonitor'),{ssr:false,loading:()=>workspaceChunkLoading('Monitoring Pelaporan')})
const QualityReconciliationWorkspace=dynamic(()=>import('@/components/QualityReconciliationWorkspace'),{ssr:false,loading:()=>workspaceChunkLoading('Pusat Rekonsiliasi Data')})
const ClinicalPathwayWorkspace=dynamic(()=>import('@/components/ClinicalPathwayWorkspace'),{ssr:false,loading:()=>workspaceChunkLoading('Clinical Pathway')})
const ClinicalDeathAuditWorkspace=dynamic(()=>import('@/components/ClinicalDeathAuditWorkspace'),{ssr:false,loading:()=>workspaceChunkLoading('Audit Klinis dan Kematian')})
const RealcostAuditWorkspace=dynamic(()=>import('@/components/RealcostAuditWorkspace'),{ssr:false,loading:()=>workspaceChunkLoading('Audit Realcost')})
const PatientSafetyWorkspace=dynamic(()=>import('@/components/PatientSafetyWorkspace'),{ssr:false,loading:()=>workspaceChunkLoading('Keselamatan Pasien')})
const RiskManagementWorkspace=dynamic(()=>import('@/components/RiskManagementWorkspace'),{ssr:false,loading:()=>workspaceChunkLoading('Manajemen Risiko')})
const AnnualProgramWorkspace=dynamic(()=>import('@/components/governance/AnnualProgramWorkspace'),{ssr:false,loading:()=>workspaceChunkLoading('Program Kerja Tahunan')})
const GovernanceProgramWorkspace=dynamic(()=>import('@/components/governance/GovernanceProgramWorkspace'),{ssr:false,loading:()=>workspaceChunkLoading('Rekomendasi dan RTL')})
const SecretariatWorkspace=dynamic(()=>import('@/components/governance/SecretariatWorkspace'),{ssr:false,loading:()=>workspaceChunkLoading('Sekretariat')})
const SecretariatInvitationWorkspace=dynamic(()=>import('@/components/governance/SecretariatInvitationWorkspace'),{ssr:false,loading:()=>workspaceChunkLoading('Undangan PIC')})
const ReactiveFmeaWorkspace=dynamic(()=>import('@/components/ReactiveFmeaWorkspace'),{ssr:false,loading:()=>workspaceChunkLoading('FMEA Reaktif')})
const LegalAssetsWorkspace=dynamic(()=>import('@/components/governance/LegalAssetsWorkspace'),{ssr:false,loading:()=>workspaceChunkLoading('Legal dan Asset')})
const DocumentVerificationPage=dynamic(()=>import('@/components/governance/DocumentVerificationPage'),{ssr:false,loading:()=>workspaceChunkLoading('Verifikasi Dokumen')})
const AuditLogWorkspace=dynamic(()=>import('@/components/governance/AuditLogWorkspace'),{ssr:false,loading:()=>workspaceChunkLoading('Audit Log')})
const IndicatorProposalWorkspace=dynamic(()=>import('@/components/IndicatorProposalWorkspace'),{ssr:false,loading:()=>workspaceChunkLoading('Usulan Indikator Baru')})
const GeneralSettings=dynamic(()=>import('@/components/GeneralSettings'),{ssr:false,loading:()=>workspaceChunkLoading('Pengaturan')})
const WorkspaceReminders=dynamic(()=>import('@/components/workspace/WorkspaceReminders'),{ssr:false})
const PmkpPersonalValidation=dynamic(()=>import('@/components/quality/PmkpPersonalValidation'),{ssr:false})
const PatientRegistryWorkspace=dynamic(()=>import('@/components/PatientRegistryWorkspace'),{ssr:false,loading:()=>workspaceChunkLoading('Register Pasien')})
const MetadataStatisticsWorkspace=dynamic(()=>import('@/components/MetadataStatisticsWorkspace'),{ssr:false,loading:()=>workspaceChunkLoading('Program & Indikator')})
const OppeAuditWorkspace=dynamic(()=>import('@/components/OppeAuditWorkspace'),{ssr:false,loading:()=>workspaceChunkLoading('OPPE / FPPE')})
const sb:SupabaseClient=aurekaSupabase
const sys=()=>sb.schema('aureka_system')
const BASE_PATH=process.env.NEXT_PUBLIC_BASE_PATH??'/AUREKA-Hospital-Quality-Intelligence'
const LOGO=`${BASE_PATH}/logo-aureka-v2.png`
const PREVIEW_ONLY=process.env.NEXT_PUBLIC_SUPABASE_URL==='https://preview-disabled.invalid'
const MODS=AUREKA_PRIMARY_NAV.map(({id,label})=>[id,label] as const)
const MANAGER_ONLY_MODULES:string[]=AUREKA_PRIMARY_NAV.filter(({visibility})=>visibility==='management-only').map(({id})=>id)
// Role pengelola melihat seluruh rumah sakit; role unit (PIC) hanya modul input unitnya.
const MANAGER_ROLES=['ADMIN','PMKP','MANAGEMENT','KABID','DIREKTUR']
const ROLE_LABEL:Record<string,string>={ADMIN:'Super Admin',PMKP:'Komite PMKP',MANAGEMENT:'Manajemen',PIC:'PIC Unit',VALIDATOR:'Validator Unit',KABID:'Kepala Bidang',DIREKTUR:'Direktur',DEWAN_PENGAWAS:'Dewan Pengawas'}
type SafetyWorkspaceTab='overview'|'incidents'|'investigation'|'fmea-reactive'|'survey'|'responses'
type RiskWorkspaceTab='fmea-overview'|'overview'|'register'|'mitigation'|'connections'|'fmea'|'profile'|'evaluation'
type ProgramWorkspaceTab='programs'|'timeline'|'priorities'|'proposals'|'recommendations'
type StaffWorkspaceTab='directory'|'oppe'|'fppe'|'student-orientation'|'training'
type AnalyticsDirectoryTab='directory'|'team'
type WorkspaceSearchResult={node:HTMLElement;text:string;tag:string}
type WorkspaceNotification={id:number;message:string;kind:'success'|'error'|'info';createdAt:number;module?:string}
type ReminderHistoryItem={id:string;body:string;createdAt:string;readAt:string}
type SupportConversation={id:string;room_id:number;created_by:string;subject:string;status:'open'|'closed';created_at:string;updated_at:string}
type SupportMessage={id:string;conversation_id:string;sender_id:string;body:string;created_at:string}

type SidebarChild={id:string;label:string;children?:SidebarChild[];disabled?:boolean;hint?:string}
type AurekaSidebarDomain=AurekaNavigationGroup
const AUREKA_SIDEBAR_DOMAINS:readonly AurekaSidebarDomain[]=AUREKA_NAVIGATION_GROUPS
type Room={id:number;name:string};type Profile={user_id:string;full_name:string;email:string;username?:string|null;primary_room_id:number|null;role_id:string|null;is_active:boolean;must_change_password?:boolean;role_code?:string|null;role_name?:string|null}
const logo=(c='')=><span className={'brandLogoWrap '+c}><img className="brandLogoImage" src={LOGO} width={160} height={136} alt="Logo AUREKA Hospital Quality Intelligence" loading="eager" decoding="async" onError={e=>{e.currentTarget.style.display='none'}}/></span>
async function rooms(){try{const {data,error}=await readWithDeadline(signal=>sb.from('master_rooms').select('id,name').eq('is_active',true).order('sort_order').abortSignal(signal),undefined,30_000);return error?[]:(data??[]) as Room[]}catch{return []}}
// RPC opsional: bila belum terpasang di database (404/PGRST202), jangan panggil lagi di perangkat ini.
function syncMyEmail(){try{if(localStorage.getItem('aureka-sync-email-missing')==='1')return}catch{}sb.rpc('aureka_sync_my_email').then(({error}:{error:any})=>{if(error&&(error.code==='PGRST202'||/not find|404/i.test(String(error.message||'')))){try{localStorage.setItem('aureka-sync-email-missing','1')}catch{}}},()=>{})}
async function prof(_uid:string){const {data,error}=await sb.rpc('aureka_get_my_profile');if(error)throw error;const row=(Array.isArray(data)?data[0]:data) as (Profile&{role_code?:string|null;role_name?:string|null})|null;return row}
async function roleCode(profile:Profile|null){return profile?.role_code||null}
export default function HomeClient(){
 const [view,setView]=useState<'public'|'login'|'signup'|'workspace'|'force-password'>('public'),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[fullName,setFullName]=useState(''),[signupRoom,setSignupRoom]=useState(''),[roomsList,setRoomsList]=useState<Room[]>([]),[roomOptionsLoaded,setRoomOptionsLoaded]=useState(false),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[user,setUser]=useState<any>(null),[profile,setProfile]=useState<Profile|null>(null),[room,setRoom]=useState<Room|null>(null),[role,setRole]=useState<string|null>(null),[active,setActive]=useState('home'),[naraPendingPrompt,setNaraPendingPrompt]=useState<string|null>(null),[naraContextPage,setNaraContextPage]=useState('NARA AI'),[qualityOpen,setQualityOpen]=useState(false),[spmOpen,setSpmOpen]=useState(false),[spoOpen,setSpoOpen]=useState(false),[clinicalPathwayOpen,setClinicalPathwayOpen]=useState(false),[realcostAuditOpen,setRealcostAuditOpen]=useState(false),[clinicalAuditType,setClinicalAuditType]=useState<'clinical'|'death'>('clinical'),[qualityResultsView,setQualityResultsView]=useState<'indicators'|'pathway'|'clinical-death'|null>(null),[qualityMonitorOpen,setQualityMonitorOpen]=useState(false),[qualityMonitorTab,setQualityMonitorTab]=useState<'monitoring'|'pic'>('monitoring'),[qualityReconciliationOpen,setQualityReconciliationOpen]=useState(false),[selectedQualityRoomId,setSelectedQualityRoomId]=useState<number|'all'|null>(null),[selectedWorkspaceRoomId,setSelectedWorkspaceRoomId]=useState<number|null>(null),[allRoomsScope,setAllRoomsScope]=useState(true),[signupDone,setSignupDone]=useState(false),[riskFocus,setRiskFocus]=useState<RiskFocus|null>(null),[safetyFocus,setSafetyFocus]=useState<SafetyFocus|null>(null),[showPw,setShowPw]=useState(false),[profileFocus,setProfileFocus]=useState(0),[username,setUsername]=useState(''),[needVerify,setNeedVerify]=useState(''),[authInfo,setAuthInfo]=useState(''),[authMode,setAuthMode]=useState<'normal'|'forgot'|'recovery'>('normal'),[resetSent,setResetSent]=useState(false),[password2,setPassword2]=useState(''),[routeReady,setRouteReady]=useState(false),[safetyTab,setSafetyTab]=useState<SafetyWorkspaceTab>('incidents'),[riskTab,setRiskTab]=useState<RiskWorkspaceTab>('register'),[qualityProfileOpen,setQualityProfileOpen]=useState(false),[programTab,setProgramTab]=useState<ProgramWorkspaceTab>('programs'),[staffTab,setStaffTab]=useState<StaffWorkspaceTab>('directory'),[analyticsDirectoryTab,setAnalyticsDirectoryTab]=useState<AnalyticsDirectoryTab>('directory'),[globalSearch,setGlobalSearch]=useState(''),[searchResults,setSearchResults]=useState<WorkspaceSearchResult[]>([]),[searchResultsQuery,setSearchResultsQuery]=useState(''),[notifications,setNotifications]=useState<WorkspaceNotification[]>([]),[reminderHistory,setReminderHistory]=useState<ReminderHistoryItem[]>([]),[activeToast,setActiveToast]=useState<WorkspaceNotification|null>(null),[notificationHistoryOpen,setNotificationHistoryOpen]=useState(false),[supportOpen,setSupportOpen]=useState(false),[supportTab,setSupportTab]=useState<'admin'|'broadcast'>('admin'),[broadcastDraft,setBroadcastDraft]=useState(''),[broadcastSending,setBroadcastSending]=useState(false),[supportConversations,setSupportConversations]=useState<SupportConversation[]>([]),[supportConversationId,setSupportConversationId]=useState(''),[supportMessages,setSupportMessages]=useState<SupportMessage[]>([]),[supportDraft,setSupportDraft]=useState(''),[supportLoading,setSupportLoading]=useState(false),[supportSending,setSupportSending]=useState(false),[supportLoadError,setSupportLoadError]=useState(''),[supportMessagesLoading,setSupportMessagesLoading]=useState(false),[supportMessagesError,setSupportMessagesError]=useState('')
 const [reconciliationRevision,setReconciliationRevision]=useState(0)
 const updateWorkspaceRoom=useCallback((nextRoomId:number|null)=>{
  if(nextRoomId==null){
   setAllRoomsScope(true)
   setSelectedWorkspaceRoomId(null)
   setSelectedQualityRoomId(null)
   if(typeof window!=='undefined'&&user?.id){
    try{
     window.sessionStorage.setItem('aureka-workspace-room:'+String(user.id),'all')
     window.sessionStorage.setItem('aureka-quality-room:'+String(user.id),'all')
    }catch{}
   }
   return
  }
  const normalized=Number(nextRoomId)
  const valid=resolveAdminWorkspaceRoomId(roomsList,[normalized])
  if(valid==null||valid!==normalized)return
  setAllRoomsScope(false)
  setSelectedWorkspaceRoomId(valid)
  setSelectedQualityRoomId(valid)
  if(typeof window==='undefined'||!user?.id)return
  try{
   window.sessionStorage.setItem('aureka-workspace-room:'+String(user.id),String(valid))
   window.sessionStorage.setItem('aureka-quality-room:'+String(user.id),String(valid))
  }catch{}
 },[roomsList,user?.id])
 const updateSelectedQualityRoom=useCallback((nextRoomId:number|null)=>{
  if(nextRoomId!=null){
   const valid=resolveAdminWorkspaceRoomId(roomsList,[nextRoomId])
   if(valid==null||valid!==Number(nextRoomId))return
   nextRoomId=valid
  }
  setSelectedQualityRoomId(nextRoomId??(role==='PMKP'?'all':null))
  if(role==='ADMIN'){
   setAllRoomsScope(nextRoomId==null)
   setSelectedWorkspaceRoomId(nextRoomId)
  }
  if(typeof window==='undefined'||!user?.id)return
  try{
   const qualityKey='aureka-quality-room:'+String(user.id)
   const workspaceKey='aureka-workspace-room:'+String(user.id)
   if(nextRoomId==null){
    window.sessionStorage.setItem(qualityKey,'all')
    if(role==='ADMIN')window.sessionStorage.setItem(workspaceKey,'all')
   }else{
    window.sessionStorage.setItem(qualityKey,String(nextRoomId))
    if(role==='ADMIN')window.sessionStorage.setItem(workspaceKey,String(nextRoomId))
   }
  }catch{}
 },[user?.id,role,roomsList])
 // Warm at most three likely code chunks, never authenticated data.
 useEffect(()=>{
  if(view!=='workspace'||!user?.id||!role||typeof window==='undefined')return
  const conn=(navigator as Navigator & {connection?:{saveData?:boolean;effectiveType?:string}}).connection
  const constrained=()=>Boolean(conn?.saveData||['slow-2g','2g','3g'].includes(conn?.effectiveType??'')||document.visibilityState!=='visible')
  if(constrained())return
  const managers=['ADMIN','PMKP','MANAGEMENT','KABID','DIREKTUR']
  const loaders=managers.includes(role)
   ?[()=>import('@/components/QualityResultsWorkspace'),()=>import('@/components/QualityIndicatorWorkspace'),()=>import('@/components/QualityReconciliationWorkspace')]
   :role==='PIC'||role==='VALIDATOR'
    ?[()=>import('@/components/QualityIndicatorWorkspace'),()=>import('@/components/QualityResultsWorkspace')]
    :[]
  let cancelled=false,index=0
  let pending:{kind:'idle'|'timer';id:number}|null=null
  const schedule=()=>{
   if(cancelled||constrained()||index>=loaders.length)return
   if(typeof window.requestIdleCallback==='function')pending={kind:'idle',id:window.requestIdleCallback(run)}
   else pending={kind:'timer',id:window.setTimeout(run,750)}
  }
  const run=()=>{pending=null;if(cancelled||constrained()||index>=loaders.length)return;void loaders[index++]().catch(()=>{}).finally(schedule)}
  const start=window.setTimeout(schedule,2500)
  return()=>{cancelled=true;window.clearTimeout(start);if(pending?.kind==='idle')window.cancelIdleCallback(pending.id);else if(pending)window.clearTimeout(pending.id)}
 },[view,user?.id,role])
 useEffect(()=>{
  if(typeof window==='undefined'||!user?.id)return
  if(role==='ADMIN'){
   if(!roomsList.length)return
   if(allRoomsScope){
    if(selectedWorkspaceRoomId!=null)setSelectedWorkspaceRoomId(null)
    if(selectedQualityRoomId!=null)setSelectedQualityRoomId(null)
    return
   }
   let stored:number|null=null
   try{stored=Number(window.sessionStorage.getItem('aureka-workspace-room:'+String(user.id)))||Number(window.sessionStorage.getItem('aureka-quality-room:'+String(user.id)))||null}catch{}
   const resolved=resolveAdminWorkspaceRoomId(roomsList,[stored,selectedWorkspaceRoomId,selectedQualityRoomId,room?.id])
   if(resolved!=null&&resolved!==selectedWorkspaceRoomId)setSelectedWorkspaceRoomId(resolved)
   if(resolved!=null&&resolved!==selectedQualityRoomId)setSelectedQualityRoomId(resolved)
   return
  }
  if(selectedQualityRoomId!=null)return
  try{
   const saved=window.sessionStorage.getItem('aureka-quality-room:'+String(user.id))
   if(saved==='all'&&role==='PMKP'){setSelectedQualityRoomId('all');return}
   const stored=Number(saved)
   if(Number.isSafeInteger(stored)&&stored>0&&roomsList.some(item=>Number(item.id)===stored))setSelectedQualityRoomId(stored)
  }catch{}
 },[user?.id,role,roomsList,selectedWorkspaceRoomId,selectedQualityRoomId,room?.id,allRoomsScope])
 const [spatialSettingsOpen,setSpatialSettingsOpen]=useState(false)
 const [accountMenuOpen,setAccountMenuOpen]=useState(false)
 const [spatialSaved,setSpatial]=useState<SpatialPreferences>(DEFAULT_SPATIAL)
 const [spatialNarrow,setSpatialNarrow]=useState(false)
 const [spatialPhone,setSpatialPhone]=useState(false)
 const [mobileUnitOpen,setMobileUnitOpen]=useState(false)
 // HP: kolom pencarian dilipat ke ikon agar header cukup satu baris.
 // HP: paragraf panjang dipotong 2 baris oleh CSS; ketuk paragraf untuk membaca selengkapnya.
 useEffect(()=>{if(typeof window==='undefined')return;const media=window.matchMedia('(max-width:720px)');const toggle=(event:MouseEvent)=>{if(!media.matches)return;const target=event.target instanceof Element?event.target.closest<HTMLElement>('.workspaceContent [data-ph-clamp]'):null;if(!target||(event.target instanceof Element&&event.target.closest('a,button,input,select,textarea,label')))return;if(target.dataset.phExpanded)delete target.dataset.phExpanded;else target.dataset.phExpanded='true'};const mark=()=>{if(!media.matches)return;document.querySelectorAll<HTMLElement>('.workspaceContent :is(p,div):not([data-ph-clamp])').forEach(node=>{if(node.tagName==='DIV'&&node.children.length)return;if(node.closest('[role=alert],[role=status],.adTaskHome,[role=dialog],form,table'))return;if((node.textContent||'').trim().length>90)node.dataset.phClamp='true'})};mark();const observer=new MutationObserver(()=>window.requestAnimationFrame(mark));observer.observe(document.body,{childList:true,subtree:true});document.addEventListener('click',toggle);return()=>{observer.disconnect();document.removeEventListener('click',toggle)}},[])
 useEffect(()=>{
  const media=window.matchMedia('(max-width:900px)'),phoneMedia=window.matchMedia('(max-width:768px)')
  const resize=()=>{setSpatialNarrow(media.matches);setSpatialPhone(phoneMedia.matches)}
  const refresh=()=>setSpatial(readSpatialPreferences())
  const sync=(event:StorageEvent)=>{if(event.key===SPATIAL_NAV_KEY||event.key===null)refresh()}
  resize();refresh();media.addEventListener('change',resize);phoneMedia.addEventListener('change',resize);window.addEventListener('storage',sync)
  return()=>{media.removeEventListener('change',resize);phoneMedia.removeEventListener('change',resize);window.removeEventListener('storage',sync)}
 },[])
 // Yang ditampilkan (spatial) bisa berbeda dari yang disimpan (spatialSaved): di HP rel kiri/kanan
 // menjadi bilah bawah. Saat menyimpan dari HP, posisi tampilan HP tidak menimpa pilihan laptop.
 const spatial=spatialPhone?{...effectiveSpatialPreferences(spatialSaved,true),position:'bottom' as const,mode:'compact' as const}:effectiveSpatialPreferences(spatialSaved,false)
 const updateSpatial=(next:SpatialPreferences)=>setSpatial(saveSpatialPreferences(spatial.position!==spatialSaved.position&&next.position===spatial.position?{...next,position:spatialSaved.position}:next))
 const spatialMode=effectiveSpatialMode(spatial,spatialNarrow)
 // Data-first opsional (default kartu). Pilihan diingat per perangkat; ?arctic=1/0 tetap berlaku.
 const [arcticPreview,setArcticPreview]=useState(false)
 // Spatial Navigation is the only authenticated application shell. Migrate old bookmarks in place.
 useEffect(()=>{const url=new URL(window.location.href);if(url.searchParams.has('nav')){url.searchParams.delete('nav');window.history.replaceState(window.history.state,'',url)}let saved=false;try{saved=localStorage.getItem('aureka-data-first')==='1'}catch{}const q=url.searchParams.get('arctic');setArcticPreview(q==='1'||(q!=='0'&&saved))},[])
 const changeArcticDataPreview=(enabled:boolean)=>{const url=new URL(window.location.href);try{localStorage.setItem('aureka-data-first',enabled?'1':'0')}catch{}url.searchParams.delete('arctic');if(!enabled)clearContinuumSession();window.history.replaceState(window.history.state,'',url);setArcticPreview(enabled)}
 useEffect(()=>{
  if(typeof document==='undefined')return
  document.documentElement.dataset.aurekaHydrated='true'
 },[])
 const uiMode=useAurekaMode()
 // Tinggi bar atas dipublikasikan sebagai --aur-header-h agar kepala tabel dapat menempel tepat di bawahnya (satu scroll halaman).
 useEffect(()=>{const root=document.documentElement;let raf=0;const check=()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>{const main=document.querySelector('.workspaceMain') as HTMLElement|null;const y=Math.max(window.scrollY,document.scrollingElement?.scrollTop||0,main&&main.scrollHeight>main.clientHeight+4?main.scrollTop:0);if(y>4)root.setAttribute('data-ak-scrolled','');else root.removeAttribute('data-ak-scrolled')})};window.addEventListener('scroll',check,{capture:true,passive:true});check();return()=>{window.removeEventListener('scroll',check,{capture:true} as any);cancelAnimationFrame(raf);root.removeAttribute('data-ak-scrolled')}},[])
 useEffect(()=>{if(typeof ResizeObserver==='undefined')return;let ro:ResizeObserver|null=null;const attach=()=>{const el=document.querySelector('.workspaceHeaderBar');if(!el)return false;const set=()=>document.documentElement.style.setProperty('--aur-header-h',Math.round(el.getBoundingClientRect().height)+'px');set();ro=new ResizeObserver(set);ro.observe(el);return true};if(!attach()){const t=window.setInterval(()=>{if(attach())window.clearInterval(t)},800);return()=>{window.clearInterval(t);ro?.disconnect()}}return()=>ro?.disconnect()},[view])
 useEffect(()=>{if(typeof document==='undefined')return;document.documentElement.setAttribute('data-skin','arktik');document.documentElement.removeAttribute('data-dark');try{localStorage.removeItem('aureka-dark')}catch{}},[])
 const [settingsTab,setSettingsTab]=useState<'security'|null>(null)
 const [patientsRegistryTab,setPatientsRegistryTab]=useState<'directory'|'patterns'|'analysis'>('directory')
 const [patientPatternTab,setPatientPatternTab]=useState<'icd'|'los'|'readmisi'|'visite'|'pemulangan'|'case-mix'>('icd')
 const [pathwayInput,setPathwayInput]=useState<'soap'|'manual'>('soap')
 const [qualityResultsGroup,setQualityResultsGroup]=useState<'unit'|'category'>('unit')
 type SettingsSection=GeneralSettingsSection|'audit'|'legal'
 const [settingsSection,setSettingsSection]=useState<SettingsSection>('profile')
 const [publicVerificationCode,setPublicVerificationCode]=useState<string|null>(null)
 const [publicCertificateCode,setPublicCertificateCode]=useState<string|null>(null)
 useEffect(()=>{const readCode=()=>{const hash=window.location.hash;const doc=hash.match(/^#v\/([^/?#]+)/i);const cert=hash.match(/^#cert\/([^/?#]+)/i);try{setPublicVerificationCode(doc?decodeURIComponent(doc[1]):null);setPublicCertificateCode(cert?decodeURIComponent(cert[1]):null)}catch{setPublicVerificationCode(null);setPublicCertificateCode(null)}};readCode();window.addEventListener('hashchange',readCode);return()=>window.removeEventListener('hashchange',readCode)},[])
 const [secretariatSection,setSecretariatSection]=useState<SecretariatSection>('register')
 const [permissionsReady,setPermissionsReady]=useState(false)
 const [permissionFlags,setPermissionFlags]=useState({readDirectory:false,readPerformance:false,readPicPerformance:false,readQualityAggregate:false})
 const canAccessStudentOrientation = ['ADMIN','PMKP','MANAGEMENT','KABID','DIREKTUR'].includes(role||'') || (role==='PIC' && Number(room?.id)===30)
 const canAccessInHouseTraining = ['ADMIN','PMKP','MANAGEMENT','KABID','DIREKTUR','DEWAN_PENGAWAS','PIC','VALIDATOR'].includes(role||'')
 useEffect(()=>{const h=()=>{setSettingsSection('security');setSettingsTab('security');setProfileFocus(Date.now());setActive('settings');setQualityOpen(false);setClinicalPathwayOpen(false);setGlobalSearch('');setNotificationHistoryOpen(false);setSupportOpen(false)};window.addEventListener('aureka-open-password',h);return()=>window.removeEventListener('aureka-open-password',h)},[])
 useEffect(()=>{if(active!=='settings')setSettingsTab(null)},[active])
 useEffect(()=>{
  if(view!=='workspace'||!user?.id){setPermissionsReady(false);setPermissionFlags({readDirectory:false,readPerformance:false,readPicPerformance:false,readQualityAggregate:false});return}
  let cancelled=false
  Promise.all([
   sb.rpc('aureka_has_permission',{p_permission:'hr.read.directory'}),
   sb.rpc('aureka_has_permission',{p_permission:'hr.read.performance'}),
   sb.rpc('aureka_has_permission',{p_permission:'hr.read.pic_performance'}),
   sb.rpc('aureka_has_permission',{p_permission:'quality.read.aggregate'}),
  ]).then(([directory,performance,picPerformance,quality])=>{
   if(cancelled)return
   setPermissionFlags({
    readDirectory:!directory.error&&directory.data===true,
    readPerformance:!performance.error&&performance.data===true,
    readPicPerformance:!picPerformance.error&&picPerformance.data===true,
    readQualityAggregate:!quality.error&&quality.data===true,
   })
  }).catch(()=>{if(!cancelled)setPermissionFlags({readDirectory:false,readPerformance:false,readPicPerformance:false,readQualityAggregate:false})}).finally(()=>{if(!cancelled)setPermissionsReady(true)})
  return()=>{cancelled=true}
 },[view,user?.id,role])
 // Setiap pindah menu/submenu (dan setelah login) halaman mulai dari paling atas.
 useEffect(()=>{if(view!=='workspace'||typeof window==='undefined')return;const top=()=>{window.scrollTo({top:0,left:0,behavior:'auto'});document.querySelectorAll<HTMLElement>('.workspaceMain,.workspaceContent,#workspace-main-content').forEach(el=>{if(el.scrollTop)el.scrollTop=0})};top();const t=window.setTimeout(top,60);return()=>window.clearTimeout(t)},[view,active,patientsRegistryTab,settingsSection,qualityOpen,clinicalPathwayOpen,qualityResultsView,qualityResultsGroup,qualityReconciliationOpen,qualityMonitorOpen,safetyTab,riskTab,programTab,staffTab,qualityProfileOpen,analyticsDirectoryTab])
 const toggleUiMode=()=>setAurekaMode(uiMode==='terang'?'gelap':'terang')
 const authInFlight=useRef(false)
 const beginAuth=()=>{if(busy||authInFlight.current)return false;authInFlight.current=true;setBusy(true);return true}
 const endAuth=()=>{authInFlight.current=false;setBusy(false)}
 // The public portal and login do not need the room directory.
 // Fetch it only when registration or an authenticated workspace needs it.
 useEffect(()=>{
  if((view!=='signup'&&view!=='workspace')||roomOptionsLoaded)return
  let active=true
  void rooms().then(rows=>{
   if(!active)return
   setRoomsList(rows)
   setRoomOptionsLoaded(true)
  })
  return()=>{active=false}
 },[view,roomOptionsLoaded])
 useEffect(()=>{const isRecovery=typeof window!=='undefined'&&/type=recovery/.test(window.location.hash);const verified=typeof window!=='undefined'&&/type=(signup|email_change|email)/.test(window.location.hash);if(verified)history.replaceState(null,'',window.location.pathname+window.location.search);sb.auth.getSession().then(async({data})=>{if(!data.session||isRecovery){clearContinuumSession();return;}let p:Profile|null=null;try{p=await prof(data.session.user.id)}catch{if(!authInFlight.current){setView('login');setMessage('Sesi ditemukan, tetapi profil belum dapat diperiksa. Silakan masuk kembali.')}return}if(!p?.is_active){await sb.auth.signOut();if(verified){setView('login');setAuthInfo('Email berhasil diverifikasi ✓. Akun Anda sedang menunggu aktivasi oleh Komite PMKP.')}return}syncMyEmail();if(p?.is_active){setUser(data.session.user);setProfile(p);const currentRole=await roleCode(p);setRole(currentRole);if(p.primary_room_id){const {data:r}=await sb.from('master_rooms').select('id,name').eq('id',p.primary_room_id).maybeSingle();setRoom(r as Room|null);if(currentRole==='ADMIN'&&r)setSelectedWorkspaceRoomId(Number(r.id))}setActive('home');setQualityOpen(false);setView(p.must_change_password?'force-password':'workspace')}}).catch(()=>{if(!isRecovery&&!authInFlight.current){setView('login');setMessage('Sesi belum dapat diperiksa. Periksa koneksi lalu masuk kembali.')}}).finally(()=>{requestAnimationFrame(()=>document.documentElement.removeAttribute('data-ak-booting'))})},[])
 const lastAppliedHash=useRef<string|null>(null)
 const [incomingHash,setIncomingHash]=useState<string|null>(null)
 useEffect(()=>{
  if(view!=='workspace'){setRouteReady(false);lastAppliedHash.current=null;setIncomingHash(null);return}
  if(!permissionsReady)return
  const applyHash=()=>{
   const hash=window.location.hash
   if(hash===lastAppliedHash.current||/^#(?:v|cert)\//i.test(hash))return
   lastAppliedHash.current=hash
   setIncomingHash(hash)
   const {module,section}=readWorkspaceHash(hash)
   if(!navigateWorkspace(module,section))navigateWorkspace('home')
  }
  applyHash()
  window.addEventListener('hashchange',applyHash)
  setRouteReady(true)
  return ()=>window.removeEventListener('hashchange',applyHash)
 },[view,role,room?.id,permissionsReady,permissionFlags,canAccessStudentOrientation,canAccessInHouseTraining])
 useEffect(()=>{
  if(view!=='workspace'||!routeReady||!permissionsReady||publicVerificationCode)return
  let hash='#beranda'
  if(active==='quality')hash=qualityProfileOpen?'#indikator-mutu/profil-indikator':spoOpen?'#indikator-mutu/spo':spmOpen?'#indikator-mutu/spm':qualityReconciliationOpen?'#indikator-mutu/rekonsiliasi':qualityMonitorOpen?'#indikator-mutu/monitoring'+(qualityMonitorTab==='pic'?'/kinerja-pic':''):(qualityResultsView?'#indikator-mutu/hasil-capaian/'+(qualityResultsGroup==='category'?'kategori-indikator':'unit-keseluruhan'):qualityOpen?'#indikator-mutu/form-logbook':'#indikator-mutu')
  else if(active==='clinical'){
   const audit=realcostAuditOpen?'realcost':qualityResultsView==='pathway'||clinicalPathwayOpen?'clinical-pathway':clinicalAuditType==='death'?'audit-kematian':'audit-klinis'
   const section=qualityResultsView&&!realcostAuditOpen?'/hasil-capaian':clinicalPathwayOpen&&pathwayInput==='manual'?'/manual':''
   hash='#peningkatan-kinerja-klinis/'+audit+section
  }else if(active==='patients'){
   const section=patientsRegistryTab==='directory'?'direktori-pasien':'pola-perawatan'
   hash='#pasien/register-pasien/'+section+(patientsRegistryTab==='analysis'?'/'+patientPatternTab:patientsRegistryTab==='patterns'?'/ringkasan':'')
  }else if(active==='analytics'){
   hash=programTab==='recommendations'?'#program/recommendations':'#sekretariat/program-kerja'+(programTab==='priorities'?'/area-prioritas':programTab==='proposals'?'/usulan-indikator':programTab==='timeline'?'/timeline':'')
  }else{
   const routes:Record<string,string>={home:'#beranda',insights:'#analitik-rumah-sakit',nara:'#nara-ai',safety:'#keselamatan-pasien',risk:'#manajemen-risiko',staff:'#sumber-daya-manusia',secretariat:'#sekretariat',settings:'#pengaturan'}
   hash=routes[active]||'#beranda'
   const section=active==='safety'?safetyTab:active==='risk'?riskTab:active==='staff'?(staffTab==='oppe'?'oppe':staffTab==='directory'?analyticsDirectoryTab:staffTab):active==='secretariat'?secretariatSection:active==='settings'?(settingsSection==='audit'?'audit-log':settingsSection):null
   if(section)hash+='/'+section
  }
  if(window.location.hash!==hash){
   if(incomingHash===window.location.hash||!window.location.hash){
    window.history.replaceState(window.history.state,'',hash)
   }else{
    window.history.pushState({...window.history.state,aurekaMobilePrevious:window.location.hash},'',hash)
   }
  }
  lastAppliedHash.current=hash
  if(incomingHash!==null)setIncomingHash(null)
 },[view,routeReady,incomingHash,permissionsReady,active,patientsRegistryTab,patientPatternTab,pathwayInput,settingsSection,qualityOpen,clinicalPathwayOpen,realcostAuditOpen,clinicalAuditType,qualityResultsView,qualityResultsGroup,qualityReconciliationOpen,qualityMonitorOpen,qualityMonitorTab,safetyTab,riskTab,programTab,staffTab,qualityProfileOpen,analyticsDirectoryTab,spmOpen,spoOpen,secretariatSection,publicVerificationCode])

 const authError=(e:any,em?:string)=>{const m=e instanceof Error?e.message:String(e?.message||e||'');if(/email not confirmed/i.test(m)){if(em)setNeedVerify(em);return 'Email akun belum diverifikasi. Buka email Anda dan klik tautan verifikasi, atau kirim ulang di bawah.'}if(/invalid login credentials/i.test(m))return 'Username/email atau password salah.';if(/rate limit|too many/i.test(m))return 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.';if(/already registered|already been registered/i.test(m))return 'Email ini sudah terdaftar. Silakan masuk atau gunakan Lupa password.';return toUserFacingError(e,{fallback:'Autentikasi belum berhasil. Periksa informasi akun, lalu coba lagi.'})}
 const resendVerify=async()=>{if(!needVerify||!beginAuth())return;try{if(needVerify.includes('@')){const {error}=await sb.auth.resend({type:'signup',email:needVerify,options:{emailRedirectTo:`${window.location.origin}${BASE_PATH}/`}});if(error)throw error}else await requestUsernameAuth('resend',needVerify);setAuthInfo('');setMessage('Jika akun memenuhi syarat, email verifikasi dikirim ulang. Cek juga folder Spam.')}catch(e){setMessage(authError(e))}finally{endAuth()}}
 const login=async()=>{if(busy||authInFlight.current)return;if(!email.trim()||!password){setAuthInfo('');setMessage('Lengkapi username/email dan password untuk melanjutkan.');return}if(!beginAuth())return;setMessage('');setNeedVerify('');setAuthInfo('');let em='';try{em=email.trim();const result=em.includes('@')?await sb.auth.signInWithPassword({email:em,password}):await sb.auth.setSession(await requestUsernameAuth('login',em,password));if(result.error)throw result.error;const data=result.data;if(!data.user)throw new Error('Invalid login credentials');syncMyEmail();const p=await prof(data.user.id);if(!p){await sb.auth.signOut();throw new Error('Profil AUREKA belum tersedia.')}if(!p.is_active){await sb.auth.signOut();throw new Error('Akun belum aktif. Hubungi Super Admin/Komite PMKP untuk aktivasi.')}setUser(data.user);setProfile(p);const currentRole=await roleCode(p);setRole(currentRole);if(p.primary_room_id){const {data:r}=await sb.from('master_rooms').select('id,name').eq('id',p.primary_room_id).maybeSingle();setRoom(r as Room|null);if(currentRole==='ADMIN'&&r)setSelectedWorkspaceRoomId(Number(r.id))}setActive('home');setQualityOpen(false);setClinicalPathwayOpen(false);if(p.must_change_password){setPassword('');setPassword2('');setView('force-password')}else{setPassword('');setPassword2('');setShowPw(false);setView('workspace')}}catch(e){setMessage(authError(e,em))}finally{endAuth()}}
 const signup=async()=>{if(!beginAuth())return;setMessage('');try{const un=username.trim().toLowerCase();if(!fullName.trim()||!signupRoom||(password.length<12||password.length>128))throw new Error('Nama, unit utama, dan password 12–128 karakter wajib diisi.');if(!roomsList.some(room=>String(room.id)===signupRoom))throw new Error('Unit kerja tidak tersedia atau belum dapat dimuat. Muat ulang daftar unit dan pilih unit aktif.');if(!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(un))throw new Error('Username 3–30 karakter: huruf kecil, angka, titik, garis bawah, atau strip. Contoh: pic.isolasi');if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim()))throw new Error('Email wajib diisi dengan benar (dipakai untuk verifikasi dan reset password).');const av=await sb.rpc('aureka_username_available',{p_username:un});if(!av.error&&av.data===false)throw new Error(`Username “${un}” sudah dipakai. Coba yang lain, misalnya ${un}2.`);const {data:su,error}=await sb.auth.signUp({email:email.trim(),password,options:{emailRedirectTo:`${window.location.origin}${BASE_PATH}/`,data:{full_name:fullName.trim(),primary_room_id:signupRoom,username:un}}});if(error)throw error;if(su?.user&&Array.isArray((su.user as any).identities)&&(su.user as any).identities.length===0)throw new Error('Email ini sudah terdaftar. Silakan masuk atau gunakan Lupa password.');if(su?.session)await sb.auth.signOut();setUsername(un);setPassword('');setPassword2('');setShowPw(false);setMessage('');setSignupDone(true)}catch(e){setMessage(authError(e))}finally{endAuth()}}
 const intentionalLogoutRef=useRef(false)
 // Sesi hilang tanpa logout (refresh token gagal/kedaluwarsa): jangan biarkan modul memuat data sebagai tamu.
 const viewRef=useRef(view)
 useEffect(()=>{viewRef.current=view},[view])
 useEffect(()=>{const {data:sub}=sb.auth.onAuthStateChange((event)=>{if(event!=='SIGNED_OUT')return;clearContinuumSession();if(intentionalLogoutRef.current){intentionalLogoutRef.current=false;return}if(viewRef.current!=='workspace'&&viewRef.current!=='force-password')return;setUser(null);setProfile(null);setRoom(null);setRole(null);setActive('home');setNotifications([]);setActiveToast(null);setAuthMode('normal');setMessage('');setAuthInfo('Sesi login Anda berakhir. Silakan masuk kembali, data Anda tetap aman.');setView('login')});return()=>{sub.subscription.unsubscribe()}},[])
 useEffect(()=>{if(typeof window==='undefined')return;const callbackError=parseAuthCallbackError(window.location.hash,window.location.search);if(!callbackError)return;history.replaceState(null,'',window.location.pathname);setAuthMode('normal');setAuthInfo('');setMessage(callbackError.message);setView('login')},[])
 useEffect(()=>{const {data:sub}=sb.auth.onAuthStateChange((event)=>{if(event==='PASSWORD_RECOVERY'){setAuthMode('recovery');setMessage('');setPassword('');setPassword2('');setView('login')}});if(typeof window!=='undefined'&&/type=recovery/.test(window.location.hash)){setAuthMode('recovery');setView('login')}return()=>{sub.subscription.unsubscribe()}},[])
 const sendReset=async()=>{if(!beginAuth())return;setMessage('');try{const em=email.trim();if(!em)throw new Error('Masukkan username atau email akun yang valid.');if(!em.includes('@')){await requestUsernameAuth('recover',em);setResetSent(true);return}if(!/^\S+@\S+\.\S+$/.test(em))throw new Error('Masukkan username atau email akun yang valid.');if(em.toLowerCase().endsWith('@aureka.invalid'))throw new Error('Akun unit ini tidak memakai email untuk pemulihan password. Hubungi Super Admin untuk menyetel password sementara.');const {error}=await sb.auth.resetPasswordForEmail(em,{redirectTo:`${window.location.origin}${BASE_PATH}/`});if(error)throw error;setResetSent(true)}catch(e){setMessage(authError(e))}finally{endAuth()}}
 const saveNewPassword=async()=>{
  if(busy||authInFlight.current)return
  if(password.length<12||password.length>128){setMessage('Password baru harus terdiri dari 12–128 karakter.');return}
  if(password!==password2){setMessage('Konfirmasi password tidak sama.');return}
  if(!beginAuth())return
  setMessage('')
  let updated=false
  try{
   const {error}=await sb.auth.updateUser({password})
   if(error)throw error
   updated=true;setPassword('');setPassword2('');setShowPw(false)
   const {error:signOutError}=await sb.auth.signOut()
   if(signOutError)throw signOutError
   if(typeof window!=='undefined'&&window.location.hash)history.replaceState(null,'',window.location.pathname+window.location.search)
   setAuthMode('normal');setResetSent(false);setView('login');setAuthInfo('Password baru tersimpan. Silakan masuk dengan password baru.')
  }catch(e){setMessage(updated?'Password sudah diperbarui, tetapi sesi belum berhasil ditutup. Tutup halaman ini dan masuk kembali dengan password baru.':toUserFacingError(e,{fallback:'Password belum dapat diperbarui. Periksa koneksi dan coba kembali.'}))}
  finally{endAuth()}
 }
 const saveFirstPassword=async()=>{
  if(busy||authInFlight.current)return
  if(!user?.id||!profile?.must_change_password){setMessage('Sesi atau status akun belum terverifikasi. Masuk kembali untuk melanjutkan.');return}
  if(password.length<12||password.length>128){setMessage('Password baru harus terdiri dari 12–128 karakter.');return}
  if(password!==password2){setMessage('Konfirmasi password tidak sama.');return}
  if(!beginAuth())return
  setMessage('')
  let updated=false
  try{
   const {error}=await sb.auth.updateUser({password})
   if(error)throw error
   updated=true
   const {error:flagError}=await sb.rpc('aureka_complete_first_login_password_change')
   if(flagError)throw flagError
   const next=await prof(user.id)
   if(!next?.is_active||next.must_change_password||next.user_id!==user.id)throw new Error('Status wajib ganti password belum terkonfirmasi.')
   setProfile(next);setPassword('');setPassword2('');setShowPw(false);setMessage('');setView('workspace')
  }catch(e){setMessage(updated?'Password sudah diperbarui, tetapi status akun belum terkonfirmasi. Keluar dan masuk kembali menggunakan password baru. Jika masih diminta mengganti password, hubungi Super Admin.':toUserFacingError(e,{fallback:'Password belum dapat diperbarui. Periksa koneksi dan coba kembali.'}))}
  finally{endAuth()}
 }
 const logout=async(scope:'global'|'local'='local')=>{clearContinuumSession();intentionalLogoutRef.current=true;try{sessionStorage.removeItem('aureka-staff-dir');Object.keys(localStorage).filter(k=>k.startsWith('aureka-tanya')||k.startsWith('aureka-nara-convos')||k.startsWith('aureka-ikp-draft')).forEach(k=>localStorage.removeItem(k));Object.keys(sessionStorage).filter(k=>k.startsWith('aureka-tanya')).forEach(k=>sessionStorage.removeItem(k));if(user?.id){sessionStorage.removeItem('aureka-quality-room:'+String(user.id));sessionStorage.removeItem('aureka-workspace-room:'+String(user.id))}Object.keys(sessionStorage).filter(k=>k.startsWith('aureka-ov:')).forEach(k=>sessionStorage.removeItem(k))}catch{};await sb.auth.signOut({scope});setUser(null);setProfile(null);setRoom(null);setRole(null);setPassword('');setPassword2('');setView('public');setActive('home');setQualityOpen(false);setClinicalPathwayOpen(false);setQualityResultsView(null);setSelectedWorkspaceRoomId(null);setSelectedQualityRoomId(null);setAllRoomsScope(true);}
 // Keluar otomatis hanya di perangkat ini (scope local): sesi di HP/PC lain yang sedang dipakai tidak ikut dicabut.
 // Keluar otomatis setelah 30 menit tidak dipakai (peringatan 2 menit sebelumnya) — melindungi data pasien di komputer bersama.
 const idle=useIdleLogout({enabled:view==='workspace',timeoutMs:30*60_000,warnMs:2*60_000,onTimeout:()=>{void logout('local').then(()=>{setView('login');setAuthInfo('Anda keluar otomatis karena AUREKA tidak dipakai selama 30 menit. Silakan masuk kembali.')})}})
 const idleDialogRef=useAccessibleDialog<HTMLDivElement>({open:idle.secondsLeft!=null,closeOnEscape:false})
  const admin=role==='ADMIN'
 const manager=MANAGER_ROLES.includes(role||'')
 const validator=role==='VALIDATOR'
 const canAccessRealcost=manager||role==='DEWAN_PENGAWAS'
 const canAccessAdministration=Boolean(AUREKA_PRIMARY_NAV.find(item=>item.id==='secretariat')?.requiredRoles.includes((role||'') as AurekaRole))
 const canAccessTeam=permissionFlags.readDirectory&&['ADMIN','PMKP','PIC','VALIDATOR'].includes(role||'')
 const canAccessDirectory=permissionFlags.readDirectory&&admin
 const canAccessStaff=canAccessDirectory||canAccessTeam||permissionFlags.readPerformance
 const canAccessSettingsAudit=['ADMIN','DIREKTUR','PMKP'].includes(role||'')
 const canAccessLegal=['ADMIN','DIREKTUR','PMKP','MANAGEMENT','KABID','DEWAN_PENGAWAS'].includes(role||'')
 const canManageSafety=admin||role==='PMKP'||role==='MANAGEMENT'

 const activeWorkspaceRoomId=admin?(allRoomsScope?null:resolveAdminWorkspaceRoomId(roomsList,[selectedWorkspaceRoomId,selectedQualityRoomId,room?.id])):(room?.id??null)
 const activeWorkspaceRoom=admin&&allRoomsScope?null:(roomsList.find(item=>Number(item.id)===Number(activeWorkspaceRoomId))??room)
 const visibleMods=useMemo(()=>AUREKA_PRIMARY_NAV
  .filter(({requiredRoles})=>requiredRoles.includes((role||'') as AurekaRole))
  .filter(({id})=>id!=='nara'&&id!=='insights')
  .filter(({id})=>{
   if(id==='staff')return permissionFlags.readDirectory||permissionFlags.readPerformance||permissionFlags.readPicPerformance||canAccessStudentOrientation||canAccessInHouseTraining
   if(id==='quality'&&role==='DEWAN_PENGAWAS')return permissionFlags.readQualityAggregate
   return true
  })
  .map(({id,label})=>[id,label] as const),[role,permissionFlags,canAccessStudentOrientation,canAccessInHouseTraining])

 const visibleModuleIds=useMemo<Set<string>>(()=>new Set(visibleMods.map(([id])=>id)),[visibleMods])
 const visibleSidebarDomains=useMemo(()=>AUREKA_SIDEBAR_DOMAINS
  .filter(domain=>!domain.requiredRoles||domain.requiredRoles.includes((role||'') as AurekaRole))
  .map(domain=>({...domain,items:domain.items.filter(item=>{
   if(item.requiredRoles&&!item.requiredRoles.includes((role||'') as AurekaRole))return false
   if(item.status==='planned')return true
   if(item.moduleId==='home'||item.moduleId==='nara')return true
   if(item.id==='realcost_audit')return canAccessRealcost
   if(item.id==='quality_development'||item.id==='secretariat')return Boolean(role)
   if(!visibleModuleIds.has(item.moduleId))return false
   if(item.moduleId==='staff')return item.childId==='student-orientation'?canAccessStudentOrientation:item.childId==='training'?canAccessInHouseTraining:canAccessStaff
   return true
  })}))
  ,[visibleModuleIds,role,canAccessStudentOrientation,canAccessInHouseTraining,canAccessRealcost,canAccessStaff])
 const sidebarDestinationActive=(item:AurekaSidebarDomain['items'][number])=>{
  if(item.status==='planned')return false
  if(item.moduleId==='secretariat')return active==='secretariat'||(active==='analytics'&&programTab!=='recommendations')
  if(item.moduleId!==active)return false
  const child=item.childId||''
  if(item.moduleId==='home')return active==='home'
  if(item.moduleId==='nara')return active==='nara'
  if(item.moduleId==='patients')return child==='overview'?patientsRegistryTab==='directory':['patterns','analysis'].includes(patientsRegistryTab)
  if(item.moduleId==='clinical'){
   if(child==='realcost')return active==='clinical'&&realcostAuditOpen
   if(child==='audit-pathway')return active==='clinical'&&(clinicalPathwayOpen||qualityResultsView==='pathway')
   if(child==='audit-clinical'||child==='audit-death')return active==='clinical'&&!realcostAuditOpen&&!clinicalPathwayOpen&&(qualityOpen||qualityResultsView==='clinical-death')
   return false
  }if(item.moduleId==='quality'){
   if(child==='profile-indicators')return qualityProfileOpen
   if(child==='spm')return spmOpen
   if(child==='sop')return spoOpen
   if(child==='quality-monitoring')return qualityMonitorOpen
   // Keep the Indikator Mutu domain selected across its operational workspaces.
   if(child==='quality-overview')return active==='quality'&&!spmOpen&&!spoOpen
   return false
  }
  if(item.moduleId==='safety')return true
  if(item.moduleId==='risk')return true
  if(item.moduleId==='settings'){
   if(active!=='settings')return false
   return child==='profile'?['profile','security','users','units','permissions','mydata'].includes(settingsSection):['appearance','system','audit','legal'].includes(settingsSection)
  }
  if(item.moduleId==='insights')return active==='insights'
  if(item.moduleId==='analytics')return programTab==='recommendations'
  if(item.moduleId==='staff'){
   if(child==='student-orientation')return active==='staff'&&staffTab==='student-orientation'
   if(child==='training')return active==='staff'&&staffTab==='training'
   return child==='directory'&&['directory','oppe','fppe'].includes(staffTab)
  }
  
  return false
 }
 const activeDomainId=useMemo(()=>{
  if(active==='quality'&&spmOpen)return 'hospital_management'
  if(active==='quality'&&spoOpen)return 'hospital_management'
  const match=visibleSidebarDomains.find(domain=>domain.items.some(item=>sidebarDestinationActive(item)))
  return match?.id||(active==='home'?'command_center':'')
 },[visibleSidebarDomains,active,patientsRegistryTab,clinicalPathwayOpen,realcostAuditOpen,qualityOpen,qualityProfileOpen,qualityMonitorOpen,qualityReconciliationOpen,qualityResultsView,spmOpen,spoOpen,safetyTab,riskTab,secretariatSection,settingsSection,programTab,staffTab,analyticsDirectoryTab])
 const selectDomainDestination=(domainId:string,item:AurekaSidebarDomain['items'][number])=>{
  if(item.status==='planned')return
  if(item.id==='secretariat'&&!canAccessAdministration)navigateWorkspace('analytics','programs')
  else if(item.id==='system_preferences')navigateWorkspace('settings',admin?'system':'appearance')
  else navigateWorkspace(item.moduleId,item.id==='human_resources'?'':item.childId)
 }
 const sidebarChildGroups=useMemo<Record<string,SidebarChild[]>>(()=>{
  const groups:Record<string,SidebarChild[]> = {
   // Tab dan subtab hanya muncul pada contextual navigation; menu modul tetap di sidebar kategori.
   patients:patientsRegistryTab==='patterns'||patientsRegistryTab==='analysis'?[
    {id:'icd',label:'ICD-10'},
    {id:'los',label:'Length of Stay'},
    {id:'readmisi',label:'Readmisi'},
    {id:'visite',label:'Visite Dokter'},
    {id:'pemulangan',label:'Pemulangan'},
    {id:'case-mix',label:'Case Mix'},
   ]:[],
   clinical:realcostAuditOpen?[]:clinicalPathwayOpen||qualityResultsView==='pathway'?[
    {id:'audit-pathway',label:'Form Clinical Pathway',children:[
      {id:'pathway-soap',label:'Isi Otomatis dari SOAP'},
      {id:'pathway-manual',label:'Isi Manual'},
    ]},
    {id:'pathway-analysis',label:'Analisis Clinical Pathway'},
   ]:[
    {id:'audit-clinical',label:'Form Audit Klinis'},
    {id:'audit-death',label:'Form Audit Kematian'},
   ],
   secretariat:[
    ...(canAccessAdministration?[{id:'administration',label:'Administrasi Kegiatan',children:[
      {id:'register',label:'Register Kegiatan'},
      {id:'invitations',label:'Kirim Undangan'},
    ]}]:[]),
    {id:'programs',label:'Program Kerja Tahunan',children:[
      {id:'timeline',label:'Rencana Kegiatan dan Timeline'},
      {id:'priorities',label:'Area Prioritas'},
      {id:'proposals',label:'Usulan Indikator Baru'},
    ]},
   ],
   account:[
    {id:'profile',label:'Profil Pengguna'},
    ...(admin||canAccessSettingsAudit?[{id:admin?'users':'permissions',label:'Role Pengguna dan Hak Akses'}]:[]),
    ...(admin?[{id:'units',label:'Unit dan Instalasi'}]:[]),
   ],
   system:[
    ...(admin?[{id:'system',label:'Konfigurasi Sistem'}]:[]),
    {id:'appearance',label:'Preferensi Tampilan'},
    ...(canAccessSettingsAudit?[{id:'audit',label:'Audit Log'}]:[]),
    ...(canAccessLegal?[{id:'legal',label:'Legal dan Asset'}]:[]),
   ],
   quality:role==='DEWAN_PENGAWAS' ? [] : [
    {id:'audit-indicators',label:'Form Logbook'},
    {id:'quality-results',label:'Hasil Capaian dan Analitik',children:[
      {id:'result-unit',label:'Per Unit'},
      {id:'result-category',label:'Per Kategori'},
    ]},
    {id:'profile-indicators',label:'Profil Indikator'},
    {id:'quality-monitoring',label:'Monitoring Pelaporan dan Kinerja PIC',children:[
      {id:'quality-reporting',label:'Monitoring Pelaporan'},
      ...(permissionFlags.readPicPerformance?[{id:'pic-performance',label:'Kinerja PIC'}]:[]),
    ]},
    ...(role==='ADMIN'||role==='PMKP'?[{id:'quality-reconciliation',label:'Validasi dan Rekonsiliasi'}]:[]),
   ],
   // Keselamatan Pasien: tab Insiden, analisis reaktif, dan Budaya.
   safety:[
    {id:'grp-incident',label:'Insiden',children:[
      {id:'incidents',label:'Register Insiden'},
      {id:'investigation',label:'Investigasi'},
      ...(canManageSafety?[{id:'fmea-reactive',label:'FMEA Reaktif',hint:'Analisis FMEA yang ditautkan langsung ke insiden sumber.'}]:[]),
    ]},
    {id:'grp-culture',label:'Budaya',children:[
      {id:'survey',label:'Form Survei Tahunan'},
      ...(admin?[{id:'responses',label:'Register Survei Tahunan'}]:[]),
    ]},
   ],
   // Manajemen Risiko: tab Register Risiko dan FMEA; Evaluasi Keberhasilan bukan tab tersendiri pada rancangan.
   risk:[
    {id:'grp-register',label:'Register Risiko',children:[
      {id:'register',label:'Daftar Risiko'},
      {id:'connections',label:'Konektor Risiko'},
      {id:'profile',label:'Profil Risiko'},
    ]},
    {id:'grp-fmea',label:'FMEA',children:[
      {id:'fmea',label:'Analisis FMEA Preventif'},
      {id:'mitigation',label:'Mitigasi dan Rencana Tindak Pengendalian'},
    ]},
   ],
   staff:[
    ...(canAccessDirectory?[{id:'directory',label:'Tenaga Kerja'}]:[]),
    ...(canAccessTeam?[{id:'team',label:'Tim dan Penugasan'}]:[]),
    ...(permissionFlags.readPerformance?[{id:'professional-performance',label:'OPPE dan FPPE',children:[{id:'oppe-fppe',label:'OPPE'},{id:'fppe',label:'FPPE'}]}]:[]),

   ],
  }
  return groups
 },[admin,role,permissionFlags,canAccessAdministration,canAccessDirectory,canAccessTeam,canAccessSettingsAudit,canAccessLegal,canManageSafety,patientsRegistryTab,realcostAuditOpen,clinicalPathwayOpen,qualityResultsView])
 const accountSettings=['profile','security','users','units','permissions','mydata']
 const currentContainer=(()=>{
  if(active==='home')return 'Dashboard'
  if(active==='patients')return patientsRegistryTab==='directory'?'Direktori Pasien':'Pola Perawatan'
  if(active==='secretariat')return secretariatSection==='register'?'Administrasi Kegiatan · Register Kegiatan':'Administrasi Kegiatan · Kirim Undangan'
  if(active==='quality')return qualityProfileOpen?'Profil Indikator':spoOpen?'Standar Prosedur Operasional':spmOpen?'Standar Pelayanan Minimal (SPM)':qualityReconciliationOpen?'Validasi dan Rekonsiliasi':qualityMonitorOpen?(qualityMonitorTab==='pic'?'Kinerja PIC':'Monitoring Pelaporan'):qualityResultsView?'Hasil Capaian dan Analitik · '+(qualityResultsGroup==='category'?'Per Kategori':'Per Unit'):'Form Logbook'
  if(active==='clinical')return realcostAuditOpen?'Audit Realcost':qualityResultsView==='pathway'?'Analisis Clinical Pathway':clinicalPathwayOpen?'Audit Clinical Pathway':clinicalAuditType==='death'?'Form Audit Kematian':'Form Audit Klinis'
  if(active==='safety')return ({overview:'Insiden',incidents:'Insiden · Register Insiden',investigation:'Insiden · Investigasi','fmea-reactive':'Insiden · FMEA Reaktif',survey:'Budaya · Form Survei Tahunan',responses:'Budaya · Register Survei Tahunan'} as const)[safetyTab]
  if(active==='risk')return ({overview:'Register Risiko','fmea-overview':'FMEA',register:'Register Risiko · Daftar Risiko',connections:'Register Risiko · Konektor Risiko',profile:'Register Risiko · Profil Risiko',fmea:'FMEA · Analisis FMEA Preventif',mitigation:'FMEA · Mitigasi dan Rencana Tindak Pengendalian',evaluation:'FMEA · Evaluasi Keberhasilan'} as const)[riskTab]
  if(active==='analytics')return ({programs:'Program Kerja Tahunan',timeline:'Rencana Kegiatan dan Timeline',priorities:'Area Prioritas',proposals:'Usulan Indikator Baru',recommendations:'Rekomendasi dan Rencana Tindak Lanjut'} as const)[programTab]
  if(active==='staff')return ({'student-orientation':'Orientasi Mahasiswa',training:'In House Training',oppe:'OPPE',fppe:'FPPE',directory:analyticsDirectoryTab==='team'?'Tim dan Penugasan':'Tenaga Kerja'} as const)[staffTab]
  if(active==='settings')return ({profile:'Profil Pengguna',security:'Keamanan',users:'Role Pengguna dan Hak Akses',units:'Unit dan Instalasi',appearance:'Preferensi Tampilan',system:'Konfigurasi Sistem',permissions:'Role Pengguna dan Hak Akses',mydata:'Data Saya untuk PMKP',audit:'Audit Log',legal:'Legal dan Asset'} as const)[settingsSection]
  return MODS.find(([id])=>id===active)?.[1]||'Workspace'
 })()
 const effectiveQualityRoomId=admin?activeWorkspaceRoomId:typeof selectedQualityRoomId==='number'?selectedQualityRoomId:room?.id??null
 const qualityResultsRoomId=role==='PMKP'&&selectedQualityRoomId==='all'?null:effectiveQualityRoomId
 const dashboardAllRooms=role==='DEWAN_PENGAWAS'||(manager&&!admin)||(admin&&allRoomsScope)
 const dashboardRoomId=dashboardAllRooms?null:activeWorkspaceRoomId
 const dashboardRoomName=dashboardAllRooms?'Seluruh rumah sakit · sesuai akses':activeWorkspaceRoom?.name??room?.name??'Unit aktif'

 // Resolve from actual selected domain state, never from translated labels or arbitrary hash text.
 const continuumSection=active==='patients'?(patientsRegistryTab==='analysis'?patientPatternTab:patientsRegistryTab):active==='clinical'?(realcostAuditOpen?'realcost':qualityResultsView==='pathway'?'pathway-analysis':qualityResultsView==='clinical-death'?'result-clinical-death':clinicalPathwayOpen?(pathwayInput==='manual'?'pathway-manual':'audit-pathway'):clinicalAuditType==='death'?'audit-death':'audit-clinical'):active==='quality'?(qualityProfileOpen?'profile-indicators':spoOpen?'sop':spmOpen?'spm':qualityReconciliationOpen?'quality-reconciliation':qualityMonitorOpen?(qualityMonitorTab==='pic'?'pic-performance':'quality-reporting'):qualityResultsView?(qualityResultsGroup==='category'?'result-category':'result-unit'):qualityOpen?'audit-indicators':'quality-overview'):active==='safety'?safetyTab:active==='risk'?riskTab:active==='staff'?(staffTab==='oppe'?'oppe-fppe':staffTab==='directory'?analyticsDirectoryTab:staffTab):active==='secretariat'?secretariatSection:active==='analytics'?programTab:active==='settings'?settingsSection:''
 const continuumWorkspace=resolveContinuumWorkspace(active,continuumSection)
 const [dashboardTarget,setDashboardTarget]=useState<DashboardTarget|null>(null)
 const continuumScopeKey=JSON.stringify([user?.id,role,activeWorkspaceRoomId,effectiveQualityRoomId,permissionsReady,permissionFlags,visibleSidebarDomains.map(g=>[g.id,g.items.map(i=>i.id)])])

 // Sidebar, shortcuts, contextual tabs and bookmarks enter through the same access checks.
 const authorizedWorkspaceSection=(moduleId:string,section=''):string|null=>{
  const module=AUREKA_PRIMARY_NAV.find(item=>item.id===moduleId)
  const allowed=module?.requiredRoles.includes((role||'') as AurekaRole)
  if(moduleId!=='home'&&!(moduleId==='clinical'&&section==='realcost'?canAccessRealcost:allowed))return null
  if(moduleId==='staff'){
   if(!section)section=canAccessDirectory?'directory':canAccessTeam?'team':permissionFlags.readPerformance?'oppe-fppe':canAccessInHouseTraining?'training':''
   const canOpen={directory:canAccessDirectory,team:canAccessTeam,'oppe-fppe':permissionFlags.readPerformance,fppe:permissionFlags.readPerformance,training:canAccessInHouseTraining,'student-orientation':canAccessStudentOrientation}
   if(!Object.hasOwn(canOpen,section)||!canOpen[section as keyof typeof canOpen])return null
  }
  if(moduleId==='settings'){
   const requested=(section||'profile') as SettingsSection
   if((['users','units','system'].includes(requested)&&!admin)||(requested==='permissions'&&!canAccessSettingsAudit)||(requested==='audit'&&!canAccessSettingsAudit)||(requested==='legal'&&!canAccessLegal)||(requested==='mydata'&&admin))return null
   section=requested
  }
  if(moduleId==='quality'){
   if(section==='quality-reconciliation'&&!admin&&role!=='PMKP')return null
   if(section==='pic-performance'&&!permissionFlags.readPicPerformance)return null
   if(role==='DEWAN_PENGAWAS'&&!['spm','sop'].includes(section)){
    if(!permissionFlags.readQualityAggregate||['profile-indicators','quality-reconciliation','quality-reporting','pic-performance'].includes(section))return null
    section='quality-overview'
   }
  }
  if(moduleId==='safety'&&(section==='fmea-reactive'&&!canManageSafety||section==='responses'&&!admin))return null
  return section
 }
 const canOpenContinuumWorkspace=(destination:{module:string;section:string})=>Boolean(user?.id&&role&&permissionsReady&&authorizedWorkspaceSection(destination.module,destination.section)===destination.section)
 const navigateWorkspace=(moduleId:string,section='',focus?:RiskFocus|SafetyFocus|null):boolean=>{
  const accepted=authorizedWorkspaceSection(moduleId,section)
  if(accepted===null)return false
  section=accepted
  setDashboardTarget(null)
  if(moduleId==='staff'){
   setStaffTab(section==='team'?'directory':section==='oppe-fppe'?'oppe':section as StaffWorkspaceTab)
   setAnalyticsDirectoryTab(section==='team'?'team':'directory')
  }
  if(moduleId==='settings'){
   setSettingsSection(section as SettingsSection)
   setSettingsTab(null)
  }
  if(moduleId==='patients'){
   if(section==='add')return navigateWorkspace('quality','audit-indicators')
   if(section==='analysis')section='icd'
   if(section==='icd'||section==='los'||section==='readmisi'||section==='visite'||section==='pemulangan'||section==='case-mix'){
    setPatientPatternTab(section)
    setPatientsRegistryTab('analysis')
   }else{
    setPatientsRegistryTab(section==='patterns'?'patterns':'directory')
   }
  }
  if(moduleId==='clinical'){
   const target=section||'audit-pathway'
   const form=['audit-pathway','pathway-soap','pathway-manual'].includes(target)
   setRealcostAuditOpen(target==='realcost')
   setClinicalPathwayOpen(form)
   setPathwayInput(target==='pathway-manual'?'manual':'soap')
   setClinicalAuditType(target==='audit-death'?'death':'clinical')
   setQualityOpen(target==='audit-clinical'||target==='audit-death')
   setQualityResultsView(target==='pathway-analysis'?'pathway':target==='result-clinical-death'?'clinical-death':null)
  }
  if(moduleId==='quality'){
   setSpmOpen(section==='spm')
   setSpoOpen(section==='sop')
   setQualityProfileOpen(section==='profile-indicators')
   setQualityMonitorOpen(section==='quality-reporting'||section==='pic-performance')
   setQualityMonitorTab(section==='pic-performance'?'pic':'monitoring')
   setQualityReconciliationOpen(section==='quality-reconciliation')
   setQualityResultsView(section==='result-unit'||section==='result-category'?'indicators':null)
   setQualityResultsGroup(section==='result-category'?'category':'unit')
   setQualityOpen(section==='audit-indicators')
   setClinicalPathwayOpen(false)
  }
  if(moduleId==='safety'){
   setSafetyTab((section||'overview') as SafetyWorkspaceTab)
   setSafetyFocus((focus as SafetyFocus|null)??null)
  }
  if(moduleId==='risk'){
   setRiskTab((section||'overview') as RiskWorkspaceTab)
   setRiskFocus((focus as RiskFocus|null)??null)
  }
  if(moduleId==='secretariat')setSecretariatSection(section==='invitations'?'invitations':'register')
  if(moduleId==='analytics'){
   setProgramTab((section||'programs') as ProgramWorkspaceTab)
  }
  setProfileFocus(0)
  setGlobalSearch('')
  setActive(moduleId)
  return true
 }
 const openMainModule=(id:string)=>navigateWorkspace(id,id==='analytics'&&!canAccessAdministration?'recommendations':'')
 const [naraCompanionOpen,setNaraCompanionOpen]=useState(false)
 const openNaraCompanion=useCallback(()=>setNaraCompanionOpen(true),[])
 const closeNaraCompanion=useCallback(()=>setNaraCompanionOpen(false),[])
 useEffect(()=>{
  if(view!=='workspace'||!permissionsReady)return
  const handle=(event:KeyboardEvent)=>{
   if(event.altKey&&event.code==='Space'&&!event.repeat&&!event.defaultPrevented&&!document.querySelector('dialog[open], [role=dialog][aria-modal=true]')){
    event.preventDefault()
    openNaraCompanion()
   }
  }
  window.addEventListener('keydown',handle)
  return()=>window.removeEventListener('keydown',handle)
 },[view,permissionsReady,openNaraCompanion])
 const naraRoomId=role==='DEWAN_PENGAWAS'||(admin&&allRoomsScope)?null:activeWorkspaceRoomId??(manager?roomsList[0]?.id??null:null)
 const openNaraWithContext=(prompt:string,pageContext:string)=>{
   setNaraPendingPrompt(prompt)
   setNaraContextPage(pageContext.slice(0,120))
   openMainModule('nara')
 }
 const consumeNaraPrompt=useCallback(()=>setNaraPendingPrompt(null),[])
 const activeNavModuleId=active==='analytics'&&programTab!=='recommendations'?'secretariat':active
 const activeNavModuleLabel=MODS.find(([id])=>id===activeNavModuleId)?.[1]||(active==='home'?'Dashboard':active)
 // Remah roti mengikuti kategori sidebar yang sebenarnya (Aureka Navigasi), bukan id modul teknis.
 const breadcrumbParentLabel=active==='quality'&&(spoOpen||spmOpen)?'Pengembangan dan Pengendalian Mutu':active==='staff'&&(staffTab==='training'||staffTab==='student-orientation')?'Pendidikan dan Pelatihan':active==='analytics'&&programTab==='recommendations'?'Direktur dan Dewan Pengawas':activeNavModuleLabel
 let activeRailTitle:string=activeNavModuleLabel
 let activeNavGroups=sidebarChildGroups[activeNavModuleId]||[]
 let activeNavSelectedId=''
 let activeNavDefaultGroup=''
 switch(activeNavModuleId){
  case 'patients':
   activeRailTitle=patientsRegistryTab==='directory'?'Direktori Pasien':'Pola Perawatan'
   activeNavSelectedId=patientPatternTab
   break
  case 'clinical':
   activeRailTitle=realcostAuditOpen?'Audit Realcost':clinicalPathwayOpen||qualityResultsView==='pathway'?'Audit Clinical Pathway':'Audit Klinis dan Kematian'
   activeNavSelectedId=qualityResultsView==='pathway'?'pathway-analysis':clinicalPathwayOpen?'pathway-'+pathwayInput:clinicalAuditType==='death'?'audit-death':'audit-clinical'
   break
  case 'quality':
   if(spmOpen||spoOpen){
    activeRailTitle='Pengembangan dan Pengendalian Mutu'
    activeNavGroups=[{id:'spm',label:'Standar Pelayanan Minimal'},{id:'sop',label:'Standar Prosedur Operasional'}]
    activeNavSelectedId=spmOpen?'spm':'sop'
   }else activeNavSelectedId=qualityProfileOpen?'profile-indicators':qualityReconciliationOpen?'quality-reconciliation':qualityMonitorOpen?(qualityMonitorTab==='pic'?'pic-performance':'quality-reporting'):qualityResultsView==='indicators'?(qualityResultsGroup==='category'?'result-category':'result-unit'):'audit-indicators'
   break
  case 'secretariat':
   activeNavSelectedId=active==='analytics'?(programTab==='programs'?'timeline':programTab):secretariatSection
   activeNavDefaultGroup=active==='analytics'?'programs':'administration'
   break
  case 'safety':
   activeNavSelectedId=safetyTab==='overview'?'incidents':safetyTab
   break
  case 'risk':
   activeNavSelectedId=riskTab==='overview'?'register':riskTab==='fmea-overview'||riskTab==='evaluation'?'fmea':riskTab
   break
  case 'staff':
   if(staffTab==='training'||staffTab==='student-orientation'){
    activeRailTitle=currentContainer
    activeNavGroups=[]
   }else activeNavSelectedId=staffTab==='oppe'?'oppe-fppe':staffTab==='directory'?analyticsDirectoryTab:staffTab
   break
  case 'settings': {
   const account=accountSettings.includes(settingsSection)
   activeRailTitle=account?'Preferensi Akun':'Preferensi Sistem'
   activeNavGroups=sidebarChildGroups[account?'account':'system']
   activeNavSelectedId=settingsSection==='permissions'&&admin?'users':account&&!['units','users','permissions'].includes(settingsSection)?'profile':settingsSection
   break
  }
  case 'analytics':
   activeRailTitle=currentContainer
   break
 }
 const activeNestedNavGroup=activeNavGroups.find(group=>group.children?.some(child=>child.id===activeNavSelectedId))
 const activeNavPrimaryId=activeNestedNavGroup?.id||activeNavDefaultGroup||activeNavSelectedId
 const activeNavSecondaryId=activeNestedNavGroup?activeNavSelectedId:''
 const activeRailSubItems=activeNestedNavGroup?.children||[]
 const activeRailItems=activeNavGroups
 const selectContextualTab=(id:string,primary=false)=>{
  const group=primary?activeNavGroups.find(item=>item.id===id):undefined
  if(activeNavModuleId==='secretariat'){
   if(['programs','timeline','priorities','proposals'].includes(id))navigateWorkspace('analytics',id)
   else navigateWorkspace('secretariat',id==='invitations'?'invitations':'register')
   return
  }
  if(activeNavModuleId==='risk'&&id==='grp-fmea'){navigateWorkspace('risk','fmea-overview');return}
  if(activeNavModuleId==='risk'&&id==='grp-register'){navigateWorkspace('risk','overview');return}
  if(activeNavModuleId==='safety'&&id==='grp-incident'){navigateWorkspace('safety','overview');return}
  navigateWorkspace(activeNavModuleId,group?.children?.[0]?.id||id)
 }
 const patientDirectoryActive=active==='patients'&&patientsRegistryTab==='directory'
 const isDpjpIcd10Search=active==='patients'&&patientsRegistryTab==='analysis'&&patientPatternTab==='icd'
 const filtersPatientTable=patientDirectoryActive||isDpjpIcd10Search
 const workspaceSearchInputProps={
  type:'search',name:'aureka-workspace-search',autoComplete:'off',autoCorrect:'off',spellCheck:false,
  'data-lpignore':'true','data-1p-ignore':'true','data-form-type':'other','data-dialog-autofocus':true,
 } as const
 const dispatchWorkspaceSearch=(query:string)=>{
  setGlobalSearch(query)
 }
 useEffect(()=>{
  if(typeof window==='undefined'||view!=='workspace')return
  window.dispatchEvent(new CustomEvent('aureka:workspace-search',{detail:{query:globalSearch,module:active,container:currentContainer}}))
 },[globalSearch,active,currentContainer,view])
 const closeWorkspacePopover = (kind: 'notifications' | 'inbox', restoreFocus = true) => {
  if(kind==='notifications')setNotificationHistoryOpen(false)
  else setSupportOpen(false)
  if(restoreFocus)document.querySelector<HTMLButtonElement>(`[data-workspace-popover-trigger="${kind}"]`)?.focus()
 }
 useEffect(()=>{
  if(!notificationHistoryOpen&&!supportOpen)return
  const kind = notificationHistoryOpen?'notifications':'inbox'
  const panel = document.getElementById('workspace-popover-'+kind)
  panel?.querySelector<HTMLButtonElement>('.workspacePopoverClose')?.focus({preventScroll:true})
  const dismiss=(event:KeyboardEvent|PointerEvent)=>{
   if(event instanceof KeyboardEvent){
    if(event.key!=='Escape'||event.defaultPrevented||!panel?.contains(document.activeElement))return
    event.preventDefault()
   }else if(event.target instanceof Element&&event.target.closest('.workspaceNotificationPanel,.workspaceSupportPanel,[data-workspace-popover-trigger]'))return
   closeWorkspacePopover(kind,event instanceof KeyboardEvent)
  }
  document.addEventListener('keydown',dismiss)
  document.addEventListener('pointerdown',dismiss)
  return()=>{document.removeEventListener('keydown',dismiss);document.removeEventListener('pointerdown',dismiss)}
 },[notificationHistoryOpen,supportOpen])

 useEffect(()=>{
  if(typeof window==='undefined'||view!=='workspace'||filtersPatientTable||!globalSearch.trim()){
   setSearchResults([])
   setSearchResultsQuery('')
   return
  }
  const query=globalSearch.trim()
  const delay=window.setTimeout(()=>{
   const root=document.querySelector<HTMLElement>('.moduleEnter[data-workspace-container]')
   if(!root){setSearchResults([]);setSearchResultsQuery(query);return}
   const tokens=query.toLowerCase().split(/\s+/).filter(Boolean)
   if(!tokens.length){setSearchResults([]);setSearchResultsQuery(query);return}
   // Search only record-like content already rendered in the active, authorized workspace.
   // This intentionally does not issue a new cross-module/database query.
   const candidates=Array.from(root.querySelectorAll<HTMLElement>(
    'table tbody tr:not(.aqInlineEditorRow),[data-searchable="true"],.rmTable tbody tr,.psTable tbody tr,.cpTable tbody tr,.stTable tbody tr,.cwTable tbody tr'
   )).filter(node=>{
    if(node.closest('.workspaceSearchResults')||node.closest('[aria-hidden="true"]'))return false
    const style=window.getComputedStyle(node)
    if(style.display==='none'||style.visibility==='hidden')return false
    if(node.matches('tr')&&node.querySelector('th'))return false
    const text=(node.innerText||node.textContent||'').replace(/\s+/g,' ').trim().toLowerCase()
    return !!text&&tokens.every(token=>text.includes(token))
   })
   const unique:WorkspaceSearchResult[]=[]
   for(const node of candidates){
    const text=(node.innerText||node.textContent||'').replace(/\s+/g,' ').trim()
    if(!text||unique.some(result=>result.node===node||result.text===text))continue
    unique.push({node,text:text.length>190?text.slice(0,187)+'…':text,tag:node.tagName.toLowerCase()==='tr'?'Catatan':(node.dataset.searchType||'Data')})
    if(unique.length>=8)break
   }
   setSearchResults(unique)
   setSearchResultsQuery(query)
  },120)
  return ()=>window.clearTimeout(delay)
 },[globalSearch,view,active,currentContainer,filtersPatientTable,qualityOpen,clinicalPathwayOpen,safetyTab,riskTab,programTab,staffTab])
 const jumpToSearchResult=(result:WorkspaceSearchResult)=>{
  result.node.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'center'})
  dispatchWorkspaceSearch('')
 }


 const triggerWorkspaceExport=()=>{
  const root=document.querySelector<HTMLElement>('.moduleEnter[data-workspace-container]')
  const candidates=Array.from(root?.querySelectorAll<HTMLButtonElement>('button:not([disabled])')??[]).filter(button=>{
   const style=window.getComputedStyle(button)
   if(!button.getClientRects().length||style.display==='none'||style.visibility==='hidden'||button.closest('[aria-hidden="true"]'))return false
   const label=[button.innerText,button.getAttribute('aria-label'),button.getAttribute('title')].filter(Boolean).join(' ')
   return /\b(export|ekspor|download|unduh)\b/i.test(label)
  })
  if(candidates.length===0){
   pushWorkspaceNotification('Belum ada tombol ekspor yang tersedia pada modul aktif. Buka Statistik & Laporan atau ekspor dari workspace terkait.','info',currentContainer)
   return
  }
  if(candidates.length>1){
   pushWorkspaceNotification('Terdapat beberapa pilihan ekspor pada modul ini. Gunakan kontrol ekspor yang sesuai pada workspace untuk memilih jenis dan cakupan data. Tidak ada ekspor yang dijalankan.','info',currentContainer)
   return
  }
  candidates[0].click()
 }
 const focusWorkspaceUnitSelector=()=>{
  const root=document.querySelector<HTMLElement>('.moduleEnter[data-workspace-container]')
  const candidates=Array.from(root?.querySelectorAll<HTMLSelectElement>('select:not([disabled])')??[]).filter(select=>{
   const style=window.getComputedStyle(select)
   if(!select.getClientRects().length||style.display==='none'||style.visibility==='hidden'||select.closest('[aria-hidden="true"]'))return false
   const labels=Array.from(select.labels??[]).map(label=>label.innerText)
   const text=[select.getAttribute('aria-label'),select.getAttribute('name'),select.id,select.closest('label')?.innerText,...labels].filter(Boolean).join(' ')
   return /\b(unit|ruang|ruangan|room)\b/i.test(text)
  })
  if(candidates.length===0){
   pushWorkspaceNotification('Modul aktif tidak menyediakan pemilih unit. Pilihan unit hanya muncul pada workspace yang mendukung filter unit.','info',currentContainer)
   return
  }
  if(candidates.length>1){
   pushWorkspaceNotification('Modul aktif memiliki beberapa pemilih unit. Gunakan kontrol unit yang sesuai pada workspace; palette tidak memilih secara otomatis.','info',currentContainer)
   return
  }
  const target=candidates[0]
  target.focus()
  pushWorkspaceNotification('Pemilih unit difokuskan. Gunakan daftar pilihan untuk mengganti cakupan tampilan modul ini. Unit utama akun dan hak akses tidak diubah.','info',currentContainer)
 }
 const lastNoticeRef=useRef<{key:string;at:number;auth:number}>({key:'',at:0,auth:0})
 const pushWorkspaceNotification=(message:string,kind:'success'|'error'|'info'='info',module?:string)=>{
  let text=String(message||'').trim()
  if(!text)return
  const now=Date.now()
  // Banyak modul gagal bersamaan karena sesi/izin: cukup satu notifikasi ringkas.
  if(kind==='error'&&/tidak memiliki izin|akses ditolak|sesi (login|akses)|masuk kembali/i.test(text)){
   if(now-lastNoticeRef.current.auth<20000)return
   lastNoticeRef.current.auth=now
   text='Sesi login berakhir atau akses ditolak, sehingga beberapa modul gagal memuat data. Muat ulang halaman atau masuk kembali.'
   module='Sesi'
  }
  const key=(module||'')+'|'+text
  if(key===lastNoticeRef.current.key&&now-lastNoticeRef.current.at<30000)return
  lastNoticeRef.current.key=key;lastNoticeRef.current.at=now
  const item:WorkspaceNotification={id:Date.now()+Math.floor(Math.random()*1000),message:text,kind,createdAt:Date.now(),module}
  setNotifications(current=>[item,...current].slice(0,40))
  setActiveToast(item)
 }
 const loadReminderHistory=useCallback(async()=>{
  if(view!=='workspace'||!user?.id||admin){setReminderHistory([]);return}
  try{
   const {data:readRows,error:readError}=await sys().from('support_reminder_reads')
    .select('conversation_id,read_at')
    .eq('user_id',user.id)
    .order('read_at',{ascending:false})
    .limit(40)
   if(readError)throw readError
   const rows=(readRows??[]) as {conversation_id:string;read_at:string}[]
   const ids=Array.from(new Set(rows.map(row=>String(row.conversation_id)).filter(Boolean)))
   if(!ids.length){setReminderHistory([]);return}
   const [conversationResult,messageResult]=await Promise.all([
    sys().from('support_conversations').select('id,created_at')
     .eq('subject','Pengingat Komite PMKP').in('id',ids),
    sys().from('support_messages').select('conversation_id,body,created_at')
     .in('conversation_id',ids).order('created_at',{ascending:true})
   ])
   if(conversationResult.error)throw conversationResult.error
   if(messageResult.error)throw messageResult.error
   const conversations=new Map((conversationResult.data??[]).map((row:any)=>[String(row.id),String(row.created_at)]))
   const messages=new Map<string,string>()
   for(const row of (messageResult.data??[]) as any[]){
    const id=String(row.conversation_id)
    if(!messages.has(id))messages.set(id,String(row.body||''))
   }
   setReminderHistory(rows.flatMap(row=>{
    const id=String(row.conversation_id)
    const createdAt=conversations.get(id)
    const body=messages.get(id)
    return createdAt&&body?[{id,body,createdAt,readAt:String(row.read_at)}]:[]
   }))
  }catch{
   setReminderHistory([])
  }
 },[view,user?.id,admin])
 useEffect(()=>{void loadReminderHistory()},[loadReminderHistory])

 useEffect(()=>{
  const receive=(event:Event)=>{
   const detail=(event as CustomEvent<{message?:string;type?:string;kind?:string;module?:string}>).detail
   const text=String(detail?.message??'').trim()
   if(!text)return
   const rawKind=String(detail?.kind??detail?.type??'').toLowerCase()
   const technicalFallback=`Operasi pada ${detail?.module||'AUREKA'} belum berhasil. Periksa koneksi dan hak akses, lalu coba kembali.`
   const sanitizedText=sanitizeNotificationText(text,technicalFallback)
   const containsTechnicalDetail=sanitizedText!==text
   const kind:WorkspaceNotification['kind']=rawKind==='error'||containsTechnicalDetail||/\b(gagal|belum tersimpan|tidak dapat|kesalahan|wajib diisi|tidak diizinkan|periksa koneksi|permission denied|failed to fetch|network error)\b/i.test(text)?'error':rawKind==='success'||/berhasil (disimpan|dihapus|diperbarui|dikirim)|tersimpan ke server/i.test(text)?'success':'info'
   const safeText=kind==='error'?sanitizedText:text
   pushWorkspaceNotification(safeText,kind,detail?.module)
  }
  window.addEventListener('aureka:notification',receive)
  return()=>window.removeEventListener('aureka:notification',receive)
 },[])
 useEffect(()=>{
  if(!activeToast)return
  const timer=window.setTimeout(()=>setActiveToast(current=>current?.id===activeToast.id?null:current),5000)
  return()=>window.clearTimeout(timer)
 },[activeToast])
 useEffect(()=>{
  if(view==='workspace'&&message.trim())pushWorkspaceNotification(message,/\b(gagal|belum|tidak dapat|kesalahan|wajib|periksa)\b/i.test(message)?'error':'info',currentContainer)
 },[message,view])
 const loadSupportConversations=async()=>{
  setSupportLoading(true)
  setSupportLoadError('')
  try{
   const {data:{user:authUser},error:authError}=await sb.auth.getUser()
   if(authError||!authUser)throw authError||new Error('Sesi login tidak tersedia.')
   let request:any=sys().from('support_conversations').select('id,room_id,created_by,subject,status,created_at,updated_at').order('created_at',{ascending:false}).limit(50)
   const {data,error}=await request
   if(error)throw error
   const list=(data??[]) as SupportConversation[]
   setSupportConversations(list)
   setSupportConversationId(current=>current&&list.some(item=>item.id===current)?current:(list[0]?.id??''))
  }catch(error){
   const message=toUserFacingError(error,{fallback:'Daftar percakapan belum dapat dimuat. Periksa koneksi, lalu coba kembali.'})
   setSupportLoadError(message)
   pushWorkspaceNotification(message,'error','Pesan Super Admin')
  }finally{setSupportLoading(false)}
 }
 const loadSupportMessages=async(conversationId:string)=>{
  if(!conversationId){setSupportMessages([]);setSupportMessagesError('');setSupportMessagesLoading(false);return}
  setSupportMessagesLoading(true)
  setSupportMessagesError('')
  try{
   const {data,error}=await sys().from('support_messages').select('id,conversation_id,sender_id,body,created_at').eq('conversation_id',conversationId).order('created_at',{ascending:true}).limit(300)
   if(error)throw error
   setSupportMessages((data??[]) as SupportMessage[])
  }catch(error){
   const message=toUserFacingError(error,{fallback:'Pesan percakapan belum dapat dimuat. Coba muat ulang.'})
   setSupportMessagesError(message)
   pushWorkspaceNotification(message,'error','Pesan Super Admin')
  }finally{setSupportMessagesLoading(false)}
 }
 const openSupportChat=(tab:'admin'|'broadcast'='admin')=>{
  setNotificationHistoryOpen(false)
  setSupportTab(tab)
  setSupportOpen(true)
  if(tab==='admin')void loadSupportConversations()
 }
 // Riwayat pengingat tidak lagi menjadi notifikasi sesi sementara; sumber arsipnya adalah support_reminder_reads.
 // Tombol "Buka Chat" dari kartu pengingat di Welcome Page.
 useEffect(()=>{
  const onOpen=(e:Event)=>{const id=String((e as CustomEvent<{id?:string}>).detail?.id||'');if(id)setSupportConversationId(id);openSupportChat('admin')}
  window.addEventListener('aureka-open-support',onOpen)
  return()=>window.removeEventListener('aureka-open-support',onOpen)
 })
 const sendMassAnnouncement=async()=>{
  const body=broadcastDraft.trim()
  if(!admin){pushWorkspaceNotification('Pengumuman massal hanya dapat dikirim oleh Super Admin.','error','Pengumuman');return}
  if(!body||broadcastSending)return
  if(body.length>4000){pushWorkspaceNotification('Pengumuman maksimal 4.000 karakter.','error','Pengumuman');return}
  setBroadcastSending(true)
  try{
   const {data,error}=await sys().rpc('send_mass_room_announcement',{p_body:body})
   if(error)throw error
   const count=Number(data||0)
   setBroadcastDraft('')
   pushWorkspaceNotification('Pengumuman berhasil dikirim ke '+count+' ruangan.','success','Pengumuman Massal')
  }catch(error){pushWorkspaceNotification(toUserFacingError(error,{fallback:'Pengumuman massal belum terkirim. Periksa izin database dan coba kembali.'}),'error','Pengumuman Massal')}
  finally{setBroadcastSending(false)}
 }
 const sendSupportMessage=async()=>{
  const body=supportDraft.trim()
  if(!body||supportSending)return
  if(body.length>4000){pushWorkspaceNotification('Pesan maksimal 4.000 karakter.','error','Pesan Super Admin');return}
  setSupportSending(true)
  try{
   const {data:{user:authUser},error:authError}=await sb.auth.getUser()
   if(authError||!authUser)throw authError||new Error('Sesi login tidak tersedia.')
   let conversationId=supportConversationId
   if(!admin&&!conversationId){
    if(!room?.id)throw new Error('Akun belum memiliki unit kerja yang dapat dihubungi.')
    const {data:conversation,error}=await sys().from('support_conversations').insert({room_id:room.id,created_by:authUser.id,subject:'Bantuan Super Admin'}).select('id,room_id,created_by,subject,status,created_at,updated_at').single()
    if(error)throw error
    conversationId=String(conversation.id)
    setSupportConversationId(conversationId)
    setSupportConversations(current=>[conversation as SupportConversation,...current.filter(item=>item.id!==conversationId)])
   }
   if(!conversationId)throw new Error('Pilih percakapan yang akan dibalas.')
   const {error}=await sys().from('support_messages').insert({conversation_id:conversationId,sender_id:authUser.id,body})
   if(error)throw error
   setSupportDraft('')
   await loadSupportMessages(conversationId)
   await loadSupportConversations()
   pushWorkspaceNotification('Pesan berhasil dikirim ke Pesan Super Admin.','success','Pesan Super Admin')
  }catch(error){
   pushWorkspaceNotification(toUserFacingError(error,{fallback:'Pesan belum terkirim. Periksa koneksi, lalu coba kembali.'}),'error','Pesan Super Admin')
  }finally{setSupportSending(false)}
 }
 useEffect(()=>{
  if(supportOpen&&supportConversationId)void loadSupportMessages(supportConversationId)
  else setSupportMessages([])
 },[supportOpen,supportConversationId])

 useEffect(()=>{if(!manager&&MANAGER_ONLY_MODULES.includes(active))setActive('home')},[manager,active])
 if(publicVerificationCode)return <DocumentVerificationPage verificationCode={publicVerificationCode}/>
 if(publicCertificateCode)return <PublicLandingPage logoSrc={LOGO} onLogin={()=>{window.location.hash='';setView('login')}} verificationCode={publicCertificateCode}/>
 if(view==='force-password')return <main className="authArctic"><header className="authArcticTopbar"><div className="brand">{logo()}<div><b>AUREKA</b><small>Hospital Quality Intelligence</small></div></div></header><div className="authArcticShell authArcticShellSingle"><section className="authArcticCard"><h1>Ganti password awal</h1><p>Akun ini wajib menggunakan password baru sebelum Anda dapat membuka workspace. Password awal hanya berlaku untuk masuk pertama kali.</p><div className="authArcticAlert ok" role="note"><b>Username:</b> {profile?.username||username||'akun unit'}<br/><b>Unit:</b> {room?.name||roomsList.find(r=>Number(r.id)===Number(profile?.primary_room_id))?.name||'belum ditetapkan, hubungi Super Admin'}<br/>Gunakan password baru minimal 12 karakter dan jangan gunakan password yang sama dengan akun lain.</div><form className="authArcticForm" aria-busy={busy} onSubmit={e=>{e.preventDefault();saveFirstPassword()}} noValidate><div className="field"><label htmlFor="firstPassword">Password baru</label><div className="pwWrap"><input disabled={busy} id="firstPassword" type={showPw?'text':'password'} autoComplete="new-password" minLength={12} value={password} onChange={e=>setPassword(e.target.value)} placeholder="Minimal 12 karakter" required/><button type="button" className="pwToggle" disabled={busy} aria-pressed={showPw} onClick={()=>setShowPw(v=>!v)}>{showPw?'Sembunyikan':'Lihat'}</button></div></div><div className="field"><label htmlFor="firstPassword2">Konfirmasi password baru</label><input disabled={busy} id="firstPassword2" type={showPw?'text':'password'} autoComplete="new-password" minLength={12} value={password2} onChange={e=>setPassword2(e.target.value)} placeholder="Ketik ulang password baru" required/></div>{message&&<div className="authArcticAlert" role="alert">{message}</div>}<button type="submit" className="authArcticWide" disabled={busy}>{busy?'Menyimpan password…':'Simpan password baru'}</button></form><button type="button" className="authArcticBack authArcticLogoutInline" onClick={()=>void logout()} disabled={busy}>Keluar dari akun</button></section></div></main>
 if(view==='login'&&authMode!=='normal'){const rec=authMode==='recovery';return <main className="authArctic"><header className="authArcticTopbar"><div className="brand">{logo()}<div><b>AUREKA</b><small>Hospital Quality Intelligence</small></div></div>{!rec&&!resetSent&&<button type="button" className="authArcticBack" disabled={busy} onClick={()=>{setMessage('');setResetSent(false);setAuthMode('normal')}}>Kembali ke login</button>}</header>
  <div className="authArcticShell authArcticShellSingle">
   <section className="authArcticCard">
    {!rec&&resetSent?<div className="authArcticSuccess">
     <h1>Cek email Anda</h1>
     <p>Jika akun <b>{email.trim()}</b> terdaftar di AUREKA, tautan untuk membuat password baru sudah dikirim.</p>
     <ol className="authArcticSteps">
      <li><b>Buka email</b><span>Cari email dari AUREKA. Cek juga folder Spam/Promosi.</span></li>
      <li><b>Klik tautan reset</b><span>Anda akan dibawa kembali ke AUREKA untuk membuat password baru.</span></li>
      <li><b>Tidak menerima email?</b><span>Hubungi Super Admin/Komite PMKP untuk dibuatkan password sementara.</span></li>
     </ol>
     <button type="button" className="authArcticWide" onClick={()=>{setResetSent(false);setMessage('');setAuthMode('normal')}}>Kembali ke login</button>
    </div>:<form className="authArcticForm" aria-busy={busy} onSubmit={(e)=>{e.preventDefault();rec?saveNewPassword():sendReset()}} noValidate>
     <h1>{rec?'Buat password baru':'Lupa password'}</h1>
     <p>{rec?'Masukkan password baru untuk akun Anda.':'Masukkan username atau email akun. Jika akun memiliki email, tautan reset akan dikirim ke sana. Untuk akun unit tanpa email, hubungi Super Admin.'}</p>
     {rec?<>
      <div className="field"><label htmlFor="newPassword">Password baru</label><div className="pwWrap"><input disabled={busy} id="newPassword" type={showPw?'text':'password'} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Minimal 12 karakter"/><button type="button" className="pwToggle" disabled={busy} aria-pressed={showPw} onClick={()=>setShowPw(v=>!v)} aria-label={showPw?'Sembunyikan password':'Tampilkan password'}>{showPw?'Sembunyikan':'Lihat'}</button></div></div>
      <div className="field"><label htmlFor="newPassword2">Ulangi password baru</label><input disabled={busy} id="newPassword2" type={showPw?'text':'password'} autoComplete="new-password" value={password2} onChange={e=>setPassword2(e.target.value)} placeholder="Ketik ulang password baru"/></div>
     </>:<div className="field"><label htmlFor="forgotEmail">Username atau email</label><input disabled={busy} id="forgotEmail" type="text" autoCapitalize="none" autoComplete="username" spellCheck={false} value={email} onChange={e=>setEmail(e.target.value)} placeholder="pic.isolasi atau nama@email.com"/></div>}
     {message&&<div className="authArcticAlert" role="alert">{message}</div>}
     <button type="submit" className="authArcticWide" disabled={busy}>{busy?'Memproses…':rec?'Simpan password baru':'Kirim tautan reset'}</button>
     {!rec&&<div className="authArcticSwitch">Ingat password? <button type="button" disabled={busy} onClick={()=>{setMessage('');setAuthMode('normal')}}>Masuk di sini</button></div>}
    </form>}
   </section>
  </div>
 </main>}
 if(view==='login'||view==='signup'){
  const l=view==='login'
  const submit=(e:any)=>{e.preventDefault();l?login():signup()}
  return <main className="authArctic authArcticEntry" data-auth-view={view}>
   <header className="authArcticTopbar">
    <div className="brand">
     {logo()}
     <div><b>AUREKA</b><small>RSUD Sultan Syarif Mohamad Alkadrie</small></div>
    </div>
   </header>
   <div className="authArcticShell authArcticShellSingle">
    <section className="authArcticCard">
     {!l&&signupDone?<div className="authArcticSuccess">
      <h1>Akun berhasil dibuat</h1>
      <p>Akun <b>{email.trim()}</b> untuk unit <b>{roomsList.find(r=>String(r.id)===String(signupRoom))?.name||'-'}</b> sudah terdaftar dan sedang <b>menunggu aktivasi</b>.</p>
      <ol className="authArcticSteps">
       <li><b>Verifikasi email</b><span>Buka email <i className="authStrong">{email.trim()}</i> dan klik tautan verifikasi (cek juga folder Spam).</span></li>
       <li><b>Aktivasi oleh Komite PMKP</b><span>Super Admin akan memeriksa unit dan mengaktifkan akun Anda.</span></li>
       <li><b>Masuk ke AUREKA</b><span>Setelah aktif, login dengan username <i className="authStrong">{username||'-'}</i> (atau email) dan password Anda.</span></li>
      </ol>
      <button type="button" className="authArcticWide" onClick={()=>{setSignupDone(false);setMessage('');setPassword('');setView('login')}}>Ke halaman login</button>
     </div>:<form className="authArcticForm" aria-busy={busy} onSubmit={submit} noValidate>
      <div className="authArcticFormIntro">
       <h1>{l?'Masuk ke AUREKA':'Daftar akun unit'}</h1>
       <p>{l?'Gunakan username atau email terdaftar.':'Akun dapat digunakan setelah verifikasi email dan aktivasi oleh Komite PMKP.'}</p>
      </div>
      
      {!l&&<>
       <div className="field">
        <label htmlFor="fullName">Nama lengkap</label>
        <input disabled={busy} id="fullName" autoComplete="name" value={fullName} onChange={e=>setFullName(e.target.value)} placeholder="Nama sesuai identitas pegawai"/>
       </div>
       <div className="field">
        <label htmlFor="signupRoom">Ruangan / unit</label>
        <select id="signupRoom" value={signupRoom} onChange={e=>setSignupRoom(e.target.value)} disabled={busy||!roomsList.length}>
         <option value="">Pilih unit kerja</option>
         {roomsList.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        {!roomOptionsLoaded&&<small className="fieldHint" role="status">Memuat daftar unit…</small>}
        {roomOptionsLoaded&&roomsList.length===0&&<div role="alert"><small className="fieldHint">Daftar unit belum dapat dimuat.</small><button type="button" disabled={busy} onClick={()=>setRoomOptionsLoaded(false)}>Coba muat ulang unit</button></div>}
       </div>
       <div className="field">
        <label htmlFor="username">Username</label>
        <input disabled={busy} id="username" autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={e=>setUsername(e.target.value.toLowerCase().replace(/\s+/g,'.'))} placeholder="contoh: pic.isolasi"/>
        <small className="fieldHint">Huruf kecil, angka, titik, garis bawah, atau strip.</small>
       </div>
      </>}
      <div className="field">
       <label htmlFor="email">{l?'Username atau email':'Email aktif'}</label>
       <input disabled={busy} id="email" type={l?'text':'email'} autoComplete={l?'username':'email'} autoCapitalize="none" spellCheck={false} value={email} onChange={e=>setEmail(e.target.value)} placeholder={l?'Masukkan username atau email':'nama@email.com'}/>
      </div>
      <div className="field authArcticPasswordField">
       <div className="authArcticFieldLabelRow">
        <label htmlFor="password">Kata sandi</label>
        {l&&<button type="button" className="authArcticForgot" disabled={busy} onClick={()=>{setMessage('');setAuthInfo('');setPassword('');setShowPw(false);setResetSent(false);setAuthMode('forgot')}}>Lupa kata sandi?</button>}
       </div>
       <div className="pwWrap">
        <input disabled={busy} id="password" type={showPw?'text':'password'} autoComplete={l?'current-password':'new-password'} value={password} onChange={e=>setPassword(e.target.value)} placeholder={l?'Masukkan kata sandi':'Minimal 12 karakter'}/>
        <button type="button" className="pwToggle" disabled={busy} aria-pressed={showPw} onClick={()=>setShowPw(v=>!v)} aria-label={showPw?'Sembunyikan kata sandi':'Tampilkan kata sandi'}>{showPw?'Sembunyikan':'Lihat'}</button>
       </div>
      </div>
      {!l&&<small className="fieldHint">Gunakan 12–128 karakter. Jangan gunakan kata sandi akun lain.</small>}
      {authInfo&&<div className="authArcticAlert ok" role="status">{authInfo}</div>}
      {message&&<div className={/tersimpan|dikirim ulang/.test(message)?'authArcticAlert ok':'authArcticAlert'} role="alert">{message}</div>}
      {l&&needVerify&&<button type="button" className="authArcticResend" disabled={busy} onClick={resendVerify}>Kirim ulang email verifikasi</button>}
      <button type="submit" className="authArcticWide" disabled={busy}>
       {busy&&<span className="authSpin" aria-hidden="true"/>}{busy?(l?'Memeriksa akun…':'Mengirim pendaftaran…'):l?'Masuk':'Daftar akun unit'}
      
      </button>
      <div className="authArcticSwitch">
       {l?'Belum memiliki akun unit?':'Sudah memiliki akun?'}
       <button type="button" disabled={busy} onClick={()=>{setMessage('');setAuthInfo('');setPassword('');setShowPw(false);setView(l?'signup':'login')}}>{l?'Daftar akun unit':'Masuk di sini'}</button>
      </div>
     </form>}
    </section>
   </div>
   <button type="button" className="authArcticBack authArcticEntryHome" disabled={busy} onClick={()=>{setMessage('');setAuthInfo('');setNeedVerify('');setPassword('');setShowPw(false);setSignupDone(false);setView('public')}}>
    <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6"/></svg> Kembali ke halaman utama
   </button>
  </main>
 }
 const workspaceScopeControl=<div className="workspaceContext" title={(admin?(allRoomsScope?'Seluruh rumah sakit':activeWorkspaceRoom?.name||'Unit belum dipetakan'):manager?'Seluruh rumah sakit':room?.name||'Unit belum dipetakan')+' · '+currentContainer}>
     {admin
      ? <label className="workspaceUnitSelect" title="Cakupan ruangan untuk workspace">
         <span className="workspaceUnitLabel" aria-hidden="true">Cakupan ruangan</span>
         <span className="srOnly">Pilih cakupan ruangan untuk seluruh modul AUREKA</span>
         <span className="workspaceUnitChevron" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m7 10 5 5 5-5"/></svg></span>
         <select aria-label="Pilih cakupan ruangan seluruh modul AUREKA" value={allRoomsScope?'all':String(activeWorkspaceRoomId??'')} onChange={e=>{const raw=e.target.value;if(raw==='all'){updateWorkspaceRoom(null);return}const next=Number(raw);if(Number.isSafeInteger(next)&&next>0)updateWorkspaceRoom(next)}}>
          <option value="all" title="Semua ruangan · lintas unit">Semua ruangan</option>
          {roomsList.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
         </select>
        </label>
      : <strong>{manager?"Seluruh rumah sakit":room?.name||"Unit belum dipetakan"}</strong>}
     <span>{currentContainer}</span>
    </div>
 if(view==='workspace')return <main data-aureka-theme="arktik" data-arctic-shell="continuum" data-arctic-preview={arcticPreview?'true':undefined} data-mobile-material={spatialPhone?'true':undefined} data-spatial-position={spatial.position} data-spatial-mode={spatialMode} data-spatial-dock={spatial.mode==='hidden'&&spatial.dock?'true':undefined} className="workspaceRoot workspaceDesk">
 {permissionsReady&&<NaraCompanion key={user?.id} sb={sb} open={naraCompanionOpen} onOpen={openNaraCompanion} onClose={closeNaraCompanion}
  page={currentContainer} roomId={naraRoomId} roomLabel={roomsList.find(item=>item.id===naraRoomId)?.name||'Cakupan akses akun'}
  onStudio={()=>{closeNaraCompanion();openMainModule('nara')}}/>}
 <button type="button" className="workspaceSkipLink" onClick={()=>{const content=document.getElementById('workspace-main-content');content?.focus();content?.scrollIntoView({block:'start'})}}>Lewati navigasi ke area kerja</button>
 <section className="workspaceContent">
  <header className="workspaceHeaderBar">
   <div className="spatialBrandGroup">{spatialPhone&&active!=='home'&&<button type="button" className="materialMobileBack" aria-label="Kembali" onClick={()=>{const previous=window.history.state?.aurekaMobilePrevious;if(typeof previous==='string'&&previous.startsWith('#')&&previous!==window.location.hash)window.history.back();else openMainModule('home')}}>←</button>}<button type="button" id="spatial-navigation-toggle" className="spatialHeaderToggle" title={spatialMode==='hidden'?'Tampilkan navigasi':spatialMode==='expanded'?'Ringkas navigasi':'Sembunyikan navigasi'} aria-label={spatialMode==='hidden'?'Tampilkan navigasi':spatialMode==='expanded'?'Ringkas navigasi':'Sembunyikan navigasi'} aria-expanded={spatialMode!=='hidden'} aria-controls="arctic-spatial-navigation" onClick={()=>updateSpatial({...spatial,mode:spatial.mode!==spatialMode?'hidden':cycleSpatialMode(spatial.mode)})}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d={spatial.position==='right'?'M15 4v16':spatial.position==='top'?'M3 10h18':spatial.position==='bottom'?'M3 14h18':'M9 4v16'}/></svg></button><button type="button" className="arcticHome workspaceSidebarToggle" aria-label="AUREKA — Dashboard" title="Dashboard" onClick={()=>openMainModule('home')}>{logo('workspaceLogo')}<span className="arcticWordmark" aria-hidden="true"><b>{spatialPhone&&active!=='home'?currentContainer:'AUREKA'}</b><small>Hospital Quality Intelligence</small></span></button></div>
   {spatialPhone&&<button type="button" className="materialMobileUnit" aria-label="Cakupan unit" aria-haspopup="dialog" onClick={()=>setMobileUnitOpen(true)}>{admin?(allRoomsScope?'Semua unit':activeWorkspaceRoom?.name||'Unit'):manager?'Seluruh RS':room?.name||'Unit'}</button>}
   <div className="workspaceGlobalSearch" data-open="true">
    <ArcticQuickNavigation groups={visibleSidebarDomains} contextKey={String(role)+'|'+String(activeWorkspaceRoomId)+'|'+activeDomainId+'|'+currentContainer} onSelect={selectDomainDestination} dataQuery={globalSearch} preferData={filtersPatientTable} renderData={close=><div className="commandDataPanel" onKeyDown={event=>{
    // Data navigation stays within this panel; Escape is handled by the shared modal.
    if(!event.currentTarget.contains(event.target as Node))return
    if(!['ArrowDown','ArrowUp'].includes(event.key))return
    const options=Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="option"]'))
    if(!options.length)return
    const index=options.indexOf(event.target as HTMLButtonElement)
    if(index<0&&!(event.target instanceof HTMLInputElement))return
    event.preventDefault()
    options[event.key==='ArrowDown'?(index+1)%options.length:index<0?options.length-1:(index+options.length-1)%options.length].focus()
   }}>

    <label htmlFor="workspaceGlobalSearchInput">Data dalam {currentContainer}</label>
    {filtersPatientTable
      ? <input id="workspaceGlobalSearchInput" {...workspaceSearchInputProps} value={globalSearch} onChange={e=>dispatchWorkspaceSearch(e.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&!event.nativeEvent.isComposing){event.preventDefault();close()}}} placeholder={patientDirectoryActive?'Cari No. RM atau nama pasien…':'Cari kode, diagnosis, atau tulisan DPJP…'} aria-label={patientDirectoryActive?'Cari dalam Direktori Pasien':'Cari dalam tabel ICD-10'}/>
      : <input id="workspaceGlobalSearchInput" {...workspaceSearchInputProps} role="combobox" aria-autocomplete="list" aria-expanded={Boolean(globalSearch.trim())} aria-controls={globalSearch.trim()?'workspace-search-results':undefined} value={globalSearch} onChange={e=>dispatchWorkspaceSearch(e.target.value)} placeholder="Cari data dalam modul ini…" aria-label="Cari catatan atau data yang sudah diinput"/>}
    {globalSearch&&<button type="button" className="workspaceSearchClear" onClick={()=>{dispatchWorkspaceSearch('');document.getElementById('workspaceGlobalSearchInput')?.focus()}} aria-label="Hapus pencarian">×</button>}
    {!filtersPatientTable&&globalSearch.trim()&&<div id="workspace-search-results" className="workspaceSearchResults" role="listbox" aria-label="Hasil pencarian">
     <div className="workspaceSearchResultsHead"><b>Hasil dalam {currentContainer}</b><span>{searchResultsQuery===globalSearch.trim()?searchResults.length+' hasil':'Mencari…'}</span></div>
     {searchResults.length?searchResults.map((result,index)=><button type="button" role="option" aria-selected="false" key={index+'-'+result.text} onClick={()=>{close();requestAnimationFrame(()=>jumpToSearchResult(result))}}>
      <span className="workspaceSearchResultTag">{result.tag}</span><span>{result.text}</span>
     </button>):<p>Tidak ditemukan kata kunci yang cocok pada kontainer ini.</p>}
    </div>}
    <button type="button" className="commandApplyFilter" onClick={close}>Terapkan filter</button>
    </div>}/>
   </div>
   {permissionsReady&&<UnifiedImportCenter key={String(user?.id)+'|'+role} role={role} rooms={roomsList} roomId={effectiveQualityRoomId} canOpenRealcost={canAccessRealcost} canOpen={canOpenContinuumWorkspace} onOpen={destination=>{navigateWorkspace(destination.module,destination.section)}}/>}
   <button type="button" className="workspaceHeaderIcon workspaceGlobalServiceButton workspaceNaraButton" title="Buka NARA Companion (Alt+Space)" aria-label="Buka NARA AI" aria-haspopup="dialog" aria-expanded={naraCompanionOpen} onClick={openNaraCompanion}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg><span className="workspaceNaraLabel" aria-hidden="true">NARA</span>
   </button>
   <button type="button" className="workspaceHeaderIcon workspaceGlobalServiceButton workspaceInboxButton" data-workspace-popover-trigger="inbox" title="Buka Pusat Komunikasi" aria-label="Buka Pusat Komunikasi" aria-expanded={supportOpen} aria-controls={supportOpen?'workspace-popover-inbox':undefined} onClick={()=>{openSupportChat('admin');setNotificationHistoryOpen(false)}}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4z"/><path d="M4 7l8 6 8-6M4 15h5l1.5 2h3L15 15h5"/></svg><span className="srOnly">Pusat Komunikasi</span>
   </button>
   <button type="button" className="workspaceHeaderIcon workspaceThemeButton" title={uiMode==='terang'?'Ganti ke tema gelap':'Ganti ke tema terang'} aria-label={uiMode==='terang'?'Ganti ke tema gelap':'Ganti ke tema terang'} aria-pressed={uiMode==='gelap'} onClick={toggleUiMode}>
    {uiMode==='terang'?<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>:<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>}
   </button>
   <button type="button" className="workspaceHeaderIcon workspaceFullscreenButton" title="Layar penuh" aria-label="Aktifkan atau keluar dari layar penuh" onClick={()=>{if(typeof document==='undefined')return;if(document.fullscreenElement){void document.exitFullscreen().catch(()=>undefined)}else if(document.documentElement.requestFullscreen){void document.documentElement.requestFullscreen().catch(()=>undefined)}}}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m13-5v3a2 2 0 0 1-2 2h-3"/></svg>
   </button>
   <button type="button" className="workspaceHeaderIcon" data-workspace-popover-trigger="notifications" title="Riwayat notifikasi" aria-label="Riwayat notifikasi" aria-expanded={notificationHistoryOpen} aria-controls={notificationHistoryOpen?'workspace-popover-notifications':undefined} onClick={()=>{setNotificationHistoryOpen(v=>!v);setSupportOpen(false)}}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></svg>{notifications.length>0&&<span className="workspaceHeaderBadge">{notifications.length>9?'9+':notifications.length}</span>}
   </button>

   <button type="button" className="spatialSettingsTrigger" id="spatial-settings-trigger" aria-label="Pengaturan tampilan navigasi" title="Tampilan navigasi" aria-haspopup="dialog" aria-expanded={spatialSettingsOpen} onClick={()=>setSpatialSettingsOpen(true)}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 9v11M15 14h3"/></svg><span>Tampilan</span></button>
   <button type="button" className="workspaceHeaderProfile" title="Buka menu akun" aria-label="Buka menu akun" aria-haspopup="dialog" aria-expanded={accountMenuOpen} onClick={()=>setAccountMenuOpen(true)}>
    <CorakInsang className="corakInsangProfile"/><span className="workspaceHeaderInitials" aria-hidden="true">{String(profile?.full_name||user?.email||'P').trim().split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0]?.toUpperCase()).join('')||'P'}</span><span className="workspaceHeaderProfileText"><b>{profile?.full_name||user?.email||'Pengguna'}</b><small>{ROLE_LABEL[role||'']||role||'Pengguna'}</small></span>
   </button>
  </header>
  <SpatialNavigationSettings open={spatialSettingsOpen} onClose={()=>setSpatialSettingsOpen(false)} onOpenPreferences={canOpenContinuumWorkspace({module:"settings",section:"appearance"})?()=>{if(navigateWorkspace("settings","appearance"))setSpatialSettingsOpen(false)}:undefined} spatial={spatial} effectiveMode={spatialMode} onChange={updateSpatial} previewEnabled={arcticPreview} onTogglePreview={changeArcticDataPreview}/>
  <AurekaModal open={accountMenuOpen} onClose={()=>setAccountMenuOpen(false)} size="md" title="Akun AUREKA" subtitle={profile?.full_name||user?.email||'Pengguna'}><div className="spatialAccountActions"><button type="button" className="phoneHeaderOnly" onClick={()=>{setAccountMenuOpen(false);window.setTimeout(()=>document.querySelector<HTMLButtonElement>('.workspaceHeaderBar .workspaceImportButton')?.click(),60)}}>Impor data</button><button type="button" className="phoneHeaderOnly" onClick={()=>{setAccountMenuOpen(false);setSpatialSettingsOpen(true)}}>Tampilan dan navigasi</button><button type="button" onClick={()=>{setAccountMenuOpen(false);setSettingsTab(null);setSettingsSection('profile');setProfileFocus(Date.now());setActive('settings');setQualityOpen(false);setClinicalPathwayOpen(false);setGlobalSearch('');setNotificationHistoryOpen(false);setSupportOpen(false)}}>Profil dan pengaturan akun</button><button type="button" onClick={toggleUiMode}>{uiMode==='terang'?'Gunakan tema gelap':'Gunakan tema terang'}</button><button type="button" onClick={()=>{setAccountMenuOpen(false);if(document.fullscreenElement)void document.exitFullscreen().catch(()=>undefined);else if(document.documentElement.requestFullscreen)void document.documentElement.requestFullscreen().catch(()=>undefined)}}>Layar penuh / keluar dari layar penuh</button><button type="button" onClick={()=>{setAccountMenuOpen(false);void logout()}}>Keluar dari AUREKA</button></div></AurekaModal>
  {spatialPhone?<MobileMaterialNavigation key={continuumScopeKey} groups={visibleSidebarDomains} active={active==='quality'&&(spmOpen||spoOpen)||active==='safety'&&safetyTab==='fmea-reactive'?'other':active} client={sb} userId={user?.id||''} roomId={dashboardRoomId} canOpen={canOpenContinuumWorkspace} onNavigate={navigateWorkspace} onSelect={selectDomainDestination} onNewIncident={()=>{navigateWorkspace('safety','incidents',{nonce:Date.now(),tab:'incidents',newReport:true})}} onNara={()=>openMainModule('nara')} onAccount={()=>setAccountMenuOpen(true)} onImport={permissionsReady?()=>requestAnimationFrame(()=>document.querySelector<HTMLButtonElement>('.workspaceHeaderBar .workspaceImportButton')?.click()):undefined} onInbox={()=>{openSupportChat('admin');setNotificationHistoryOpen(false)}} onNotifications={()=>{setNotificationHistoryOpen(v=>!v);setSupportOpen(false)}} notificationCount={notifications.length}/>:<ArcticCategoryNavigation spatial={spatial} spatialMode={spatialMode} groups={visibleSidebarDomains} key={continuumScopeKey} currentWorkspace={permissionsReady?continuumWorkspace:null} storageScope={permissionsReady&&user?.id&&role?continuumScopeKey:null} canOpenWorkspace={canOpenContinuumWorkspace} onOpenWorkspace={destination=>canOpenContinuumWorkspace(destination)&&navigateWorkspace(destination.module,destination.section)} activeCategoryId={activeDomainId} isActive={sidebarDestinationActive} onSelect={selectDomainDestination} previewEnabled={arcticPreview} contextKey={String(role)+'|'+String(activeWorkspaceRoomId)+'|'+activeDomainId+'|'+currentContainer}/>}
  <AurekaModal open={spatialPhone&&mobileUnitOpen} onClose={()=>setMobileUnitOpen(false)} title="Cakupan ruangan" size="md">
    <div className="materialMobileMenu">{admin?<section><button type="button" aria-pressed={allRoomsScope} onClick={()=>{updateWorkspaceRoom(null);setMobileUnitOpen(false)}}>Semua ruangan</button>{roomsList.map(item=><button key={item.id} type="button" aria-pressed={!allRoomsScope&&Number(activeWorkspaceRoomId)===Number(item.id)} onClick={()=>{updateWorkspaceRoom(item.id);setMobileUnitOpen(false)}}>{item.name}</button>)}</section>:<p>{manager?'Seluruh rumah sakit':room?.name||'Unit belum dipetakan'}</p>}</div>
  </AurekaModal>
  {idle.secondsLeft!=null&&typeof document!=='undefined'&&createPortal(<div className="idleWarnBackdrop"><div ref={idleDialogRef} tabIndex={-1} className="idleWarn" role="alertdialog" aria-modal="true" aria-labelledby="idle-warn-title" aria-describedby="idle-warn-desc">
   <strong id="idle-warn-title">Masih di sana?</strong>
   <p id="idle-warn-desc">Demi keamanan data pasien, AUREKA akan keluar otomatis dalam <b>{Math.floor(idle.secondsLeft/60)}:{String(idle.secondsLeft%60).padStart(2,'0')}</b>.</p>
   <div className="idleWarnActions"><button type="button" onClick={()=>void logout('local')}>Keluar sekarang</button><button type="button" className="primary" data-dialog-autofocus onClick={idle.stay}>Tetap masuk</button></div>
  </div></div>,document.body)}
  {activeToast&&<div className={'dynamicIslandToast '+activeToast.kind} role={activeToast.kind==='error'?'alert':'status'}>
   <span className="dynamicIslandIcon">{activeToast.kind==='error'?'!':activeToast.kind==='success'?'✓':'i'}</span>
   <div className="dynamicIslandText"><strong>{activeToast.kind==='error'?'Perlu perhatian':activeToast.kind==='success'?'Berhasil':'Informasi'}</strong><span>{activeToast.message}</span></div>
   <button type="button" aria-label="Tutup notifikasi" onClick={()=>setActiveToast(null)}>×</button>
  </div>}
  {notificationHistoryOpen&&typeof document!=='undefined'&&createPortal(<section id="workspace-popover-notifications" className="workspaceNotificationPanel" aria-label="Riwayat notifikasi">
   <div className="workspacePopoverHead"><div><strong>Riwayat notifikasi</strong><span>{notifications.length} notifikasi sesi ini · {reminderHistory.length} riwayat pengingat</span></div><button type="button" className="workspacePopoverClose" aria-label="Tutup riwayat" onClick={()=>closeWorkspacePopover('notifications')}>×</button></div>
   <div className="workspaceNotificationBody" tabIndex={0}>
   {permissionsReady&&user?.id&&<WorkspaceReminders key={continuumScopeKey} supabase={sb} userId={user.id} roomId={role==='DEWAN_PENGAWAS'||(manager&&!admin)?null:admin&&allRoomsScope?null:activeWorkspaceRoomId??null} manager={manager&&!admin||role==='DEWAN_PENGAWAS'} onReminderRead={()=>{void loadReminderHistory()}} onOpenMessage={id=>{closeWorkspacePopover('notifications');window.dispatchEvent(new CustomEvent('aureka-open-support',{detail:{id}}))}}/>}
   {notifications.length===0&&reminderHistory.length===0?<div className="workspacePopoverEmpty">Belum ada riwayat notifikasi.</div>:<>
    {reminderHistory.length>0&&<div className="workspaceNotificationList">
     <h3>Riwayat Pengingat Komite PMKP</h3>
     {reminderHistory.map(item=><article key={'reminder-'+item.id} className="workspaceNotificationItem info"><span className="workspaceNotificationDot"/><div><strong>Pengingat dari Komite PMKP</strong><p>{item.body}</p><time>Dikirim {new Date(item.createdAt).toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Pontianak'})} · Dibaca {new Date(item.readAt).toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Pontianak'})}</time></div></article>)}
    </div>}
    {notifications.length>0&&<div className="workspaceNotificationList">
     <h3>Notifikasi sesi ini</h3>
     {notifications.map(item=><article key={item.id} className={'workspaceNotificationItem '+item.kind}><span className="workspaceNotificationDot"/><div><strong>{item.module||'AUREKA'}</strong><p>{item.message}</p><time>{new Date(item.createdAt).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'})}</time></div></article>)}
    </div>}
   </>}
   </div>
   {notifications.length>0&&<button type="button" className="workspaceClearHistory" onClick={()=>setNotifications([])}>Hapus riwayat sesi</button>}
  </section>,document.body)}
  {supportOpen&&typeof document!=='undefined'&&createPortal(<section id="workspace-popover-inbox" className="workspaceSupportPanel workspaceCommunicationPanel" aria-label="Pusat komunikasi AUREKA">
   <div className="workspacePopoverHead"><div><strong>Pusat Komunikasi</strong><span>{admin?'Komunikasi seluruh rumah sakit':(room?.name||'Unit belum dipetakan')}</span></div><button type="button" className="workspacePopoverClose" aria-label="Tutup pusat komunikasi" onClick={()=>closeWorkspacePopover('inbox')}>×</button></div>
   <nav className="workspaceCommunicationTabs" role="tablist" aria-label="Jenis komunikasi">
    <button type="button" role="tab" aria-selected={supportTab==='admin'} className={supportTab==='admin'?'selected':''} onClick={()=>{setSupportTab('admin');void loadSupportConversations()}}>Pesan Admin</button>
    {admin&&<button type="button" role="tab" aria-selected={supportTab==='broadcast'} className={supportTab==='broadcast'?'selected':''} onClick={()=>setSupportTab('broadcast')}>Semua Ruangan</button>}
   </nav>
   {supportTab==='admin'&&<>
    <div className="workspaceCommunicationBody">
    {supportLoading&&<AsyncStatePanel state="loading" title="Memuat percakapan" description="Mengambil daftar percakapan Anda." compact/>}
    {supportLoadError&&<AsyncStatePanel state="error" title="Percakapan belum dapat dimuat" description={supportLoadError} retrying={supportLoading} onRetry={()=>void loadSupportConversations()} compact/>}
    {!supportLoading&&!supportLoadError&&supportConversations.length>0&&<div className="workspaceSupportInbox">{supportConversations.map(item=><button type="button" key={item.id} className={supportConversationId===item.id?'selected':''} onClick={()=>setSupportConversationId(item.id)}><strong>{roomsList.find(r=>Number(r.id)===Number(item.room_id))?.name||'Unit '+item.room_id}</strong><span>{item.subject}</span></button>)}</div>}
    {!supportConversationId&&!supportLoading&&!supportLoadError&&supportConversations.length===0&&<AsyncStatePanel state="empty" title="Belum ada percakapan" description={admin?'Percakapan dari unit akan muncul di sini.':'Kirim pesan untuk memulai percakapan dengan Super Admin.'} compact/>}
    {!supportConversationId&&!supportLoading&&!supportLoadError&&supportConversations.length>0&&<div className="workspacePopoverEmpty">Pilih percakapan untuk membaca dan membalas pesan.</div>}
    {supportConversationId&&<div className="workspaceSupportMessages">{supportMessagesLoading?<AsyncStatePanel state="loading" title="Memuat pesan" description="Mengambil isi percakapan." compact/>:supportMessagesError?<AsyncStatePanel state="error" title="Pesan belum dapat dimuat" description={supportMessagesError} retrying={supportMessagesLoading} onRetry={()=>void loadSupportMessages(supportConversationId)} compact/>:supportMessages.length===0?<AsyncStatePanel state="empty" title="Belum ada pesan" description="Percakapan ini belum memiliki pesan." compact/>:supportMessages.map(item=><div key={item.id} className={'workspaceSupportMessage '+(item.sender_id===user?.id?'mine':'theirs')}><span>{item.sender_id===user?.id?(admin?'Super Admin':'Anda'):(admin?'PIC Unit':'Super Admin')}</span><p>{item.body}</p><time>{new Date(item.created_at).toLocaleString('id-ID',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'})}</time></div>)}</div>}
    </div>
    <form className="workspaceSupportComposer" onSubmit={event=>{event.preventDefault();void sendSupportMessage()}}><textarea value={supportDraft} onChange={event=>setSupportDraft(event.target.value)} rows={2} maxLength={4000} placeholder="Tulis pesan kepada Super Admin…" aria-label="Pesan ke Super Admin" disabled={supportSending||(admin&&!supportConversationId)}/><button type="submit" disabled={supportSending||!supportDraft.trim()||(admin&&!supportConversationId)}>{supportSending?'Mengirim…':'Kirim'}</button></form>
   </>}
   {supportTab==='broadcast'&&admin&&<div className="workspaceBroadcastPanel"><div className="workspaceBroadcastIntro"><strong>Pengumuman ke seluruh ruangan</strong><span>Pesan akan dikirim ke {roomsList.length} ruangan aktif melalui kanal komunikasi unit.</span></div><textarea value={broadcastDraft} onChange={event=>setBroadcastDraft(event.target.value)} rows={7} maxLength={4000} placeholder="Tulis pengumuman resmi untuk seluruh ruangan…" aria-label="Isi pengumuman massal"/><div className="workspaceBroadcastFooter"><span>{broadcastDraft.length}/4000 karakter</span><button type="button" disabled={broadcastSending||!broadcastDraft.trim()||!roomsList.length} onClick={()=>void sendMassAnnouncement()}>{broadcastSending?'Mengirim…':'Kirim ke seluruh ruangan'}</button></div></div>}
  </section>,document.body)}
  <div className="spatialWorkspaceContext"><nav className="spatialBreadcrumb" aria-label="Lokasi halaman">{breadcrumbParentLabel!==currentContainer&&<><span>{breadcrumbParentLabel}</span><span aria-hidden="true">/</span></>}<strong aria-current="page">{currentContainer}</strong></nav>{!spatialPhone&&workspaceScopeControl}</div>
  {activeNavGroups.length>0&&<UnifiedModuleNavigation
   ariaLabel={'Navigasi '+activeRailTitle}
   title={activeRailTitle}
   items={activeRailItems}
   activeId={activeNavPrimaryId}
   secondaryActiveId={activeNavSecondaryId}
   subTitle={activeNestedNavGroup?.label}
   subItems={activeRailSubItems}
   onSelect={id=>selectContextualTab(id,true)}
   onSubSelect={selectContextualTab}
  />}
   <div id="workspace-main-content" tabIndex={-1} key={active+'-'+(admin?String(activeWorkspaceRoomId??'none'):'profile')} className="moduleEnter" data-workspace-container={active} data-workspace-subcontainer={currentContainer}><AdaptiveWorkspaceShell moduleId={activeNavModuleId} containerLabel={currentContainer} userId={user?.id||''} continuumArchetype={arcticPreview?continuumWorkspace?.archetype:undefined}><ModuleErrorBoundary resetKey={currentContainer} moduleLabel={currentContainer} onHome={()=>openMainModule('home')}>
   {!routeReady?<WorkspaceSkeleton label="AUREKA"/>:active==='home'?<>
    <ActionableDashboard key={continuumScopeKey} client={sb} ready={permissionsReady} userId={user?.id||''} roomId={dashboardRoomId} roomName={dashboardRoomName} canOpen={canOpenContinuumWorkspace} onOpen={target=>{if(canOpenContinuumWorkspace(target)&&navigateWorkspace(target.module,target.section,target.incidentId||target.incidentFilter?{nonce:Date.now(),incidentId:target.incidentId,incidentFilter:target.incidentFilter,tab:'incidents'}:null)){if(role==='PMKP'&&target.qualityFocus)updateSelectedQualityRoom(dashboardRoomId);setDashboardTarget(target)}}} onAskNara={()=>openNaraWithContext('Tinjau prioritas operasional mutu dan keselamatan pasien sesuai data berizin. Gunakan capaian internal dari data tercatat; bedakan dari pengesahan formal.','Dashboard mutu dan keselamatan pasien')}/>
   </>
   :active==='insights'?<><InfographicsDashboard mode="full" role={role} rooms={roomsList} initialRoomId={admin?(allRoomsScope?null:activeWorkspaceRoomId):(manager||role==='DEWAN_PENGAWAS'?null:activeWorkspaceRoomId)} unitLocked={!['ADMIN','PMKP','MANAGEMENT','DIREKTUR','DEWAN_PENGAWAS'].includes(role||'')} onNavigate={(id)=>openMainModule(id)} onRoomChange={admin?updateWorkspaceRoom:undefined} onAskNara={({period,scope})=>openNaraWithContext('Analisis data agregat AUREKA untuk periode '+period+' dan cakupan '+scope+'. Jelaskan pola penting, temuan, keterbatasan data, dan prioritas tindak lanjut tanpa mengubah data.','Analitik & Infografis · '+period+' · '+scope)}/>{['ADMIN','PMKP','DIREKTUR','MANAGEMENT'].includes(role||'')&&<DashboardTools title="Kelola publikasi landing page AUREKA"><PublicPublicationDesk key={JSON.stringify([user?.id,role])} dataFirst={arcticPreview} role={role} userId={user?.id||''}/></DashboardTools>}</>
   :active==='nara'?<NaraAIWorkspace sb={sb} page={naraContextPage||currentContainer} userName={profile?.full_name||user?.email||'Pengguna'} initialPrompt={naraPendingPrompt||undefined} onInitialPromptConsumed={consumeNaraPrompt} rooms={roomsList} showSafety={admin||manager||role==='DEWAN_PENGAWAS'} roomId={naraRoomId}/>
   :active==='patients'?<PatientRegistryWorkspace key={'patient-registry-'+String(activeWorkspaceRoomId??'profile')+'-'+allRoomsScope} registryTab={patientsRegistryTab} onRegistryTabChange={setPatientsRegistryTab} search={globalSearch} onClearSearch={()=>dispatchWorkspaceSearch('')} patternTab={patientPatternTab} rooms={roomsList} initialRoomId={activeWorkspaceRoomId??null} isAdmin={admin} canViewAllRooms={admin||role==='PMKP'} lockRoomScope={admin&&!allRoomsScope} onAskNara={openNaraWithContext}/>
   :active==='clinical'&&realcostAuditOpen?<RealcostAuditWorkspace sb={sb} dataFirst={arcticPreview}/>
   :active==='clinical'&&qualityResultsView?<QualityResultsWorkspace key={'clinical-results-'+qualityResultsView+'-'+String(activeWorkspaceRoomId??'profile')} mode={qualityResultsView} initialRoomId={qualityResultsRoomId} rooms={roomsList} canViewAllRooms={admin||role==='PMKP'} lockRoomScope={admin&&!allRoomsScope} onRoomChange={updateSelectedQualityRoom}/>
   :active==='clinical'&&clinicalPathwayOpen?<ClinicalPathwayWorkspace dataFirst={arcticPreview} key={'clinical-pathway-'+String(activeWorkspaceRoomId??'profile')} initialRoomId={effectiveQualityRoomId} rooms={roomsList} isAdmin={admin} userName={profile?.full_name||user?.email||'Pengguna AUREKA'} lockRoomScope={admin&&!allRoomsScope} inputMode={pathwayInput}/>
   :active==='clinical'&&qualityOpen?<ClinicalDeathAuditWorkspace dataFirst={arcticPreview} key={'clinical-death-'+clinicalAuditType+'-'+String(activeWorkspaceRoomId??'profile')} initialAuditType={clinicalAuditType} initialRoomId={effectiveQualityRoomId} rooms={roomsList} isAdmin={admin} isValidator={validator} lockRoomScope={admin&&!allRoomsScope} onAskNara={openNaraWithContext}/>
   :active==='quality'&&spoOpen?<StandardsProcedureWorkspace key={JSON.stringify([user?.id,role,activeWorkspaceRoomId])} dataFirst={arcticPreview} role={role} userId={user?.id||''}/>
   :active==='quality'&&spmOpen?<SpmWorkspace dataFirst={arcticPreview} role={role} currentRoomId={activeWorkspaceRoomId??room?.id??null}/>
   :active==='quality'&&qualityReconciliationOpen?<><QualityReconciliationWorkspace key={JSON.stringify([user?.id,role,admin&&!allRoomsScope?activeWorkspaceRoomId??'none':'all',reconciliationRevision])} dataFirst={arcticPreview} rooms={roomsList} initialRoomId={admin&&!allRoomsScope?activeWorkspaceRoomId:null} role={role}/>{admin&&permissionsReady&&user?.id&&<section className="adDashboard" aria-label="Validasi seluruh unit"><PmkpPersonalValidation key={user.id} client={sb} userId={user.id} defaultYear={Number(localDay().slice(0,4))} onCompleted={()=>setReconciliationRevision(v=>v+1)}/></section>}</>
   :active==='quality'&&qualityProfileOpen?<QualitySettingsWorkspace rooms={roomsList} initialTab="profiles" showTabs={false} key={JSON.stringify([user?.id,role,effectiveQualityRoomId,admin&&!allRoomsScope])} dataFirst={arcticPreview} initialRoomId={effectiveQualityRoomId} lockRoomScope={admin&&!allRoomsScope} role={role}/>
   :active==='quality'&&qualityMonitorOpen?<section className="qualityMonitorWorkspace" aria-label="Monitoring Pelaporan dan Kinerja PIC">
     {qualityMonitorTab==='pic'&&permissionFlags.readPicPerformance?<PicPerformanceWorkspace key={JSON.stringify([user?.id,role,activeWorkspaceRoomId,dashboardTarget?.picFilter])} dataFirst={arcticPreview} roomId={role==='DEWAN_PENGAWAS'||(manager&&!admin)||admin&&allRoomsScope?null:activeWorkspaceRoomId??null} initialFilter={dashboardTarget?.picFilter}/>:<QualityReportingMonitor dataFirst={arcticPreview} supabase={sb} rooms={roomsList} isAdmin={admin} roomId={admin&&allRoomsScope?null:activeWorkspaceRoomId} roomName={activeWorkspaceRoom?.name??null}/>}
    </section>
   :active==='quality'&&role==='DEWAN_PENGAWAS'?<InfographicsDashboard mode="quality" role={role} rooms={roomsList} initialRoomId={null} unitLocked={false}/>
   :active==='quality'&&qualityResultsView?<QualityResultsWorkspace key={qualityResultsView+'-'+String(activeWorkspaceRoomId??'profile')} groupBy={qualityResultsGroup} initialDashboardFocus={dashboardTarget?.qualityFocus} onAskNara={openNaraWithContext} arcticBriefing={arcticPreview} mode={qualityResultsView} initialRoomId={qualityResultsRoomId} rooms={roomsList} canViewAllRooms={admin||role==='PMKP'} lockRoomScope={admin&&!allRoomsScope} onRoomChange={updateSelectedQualityRoom}/>
      :active==='quality'&&qualityOpen?<QualityIndicatorWorkspace key={'audit-indicators-'+String(activeWorkspaceRoomId??'profile')} initialRoomId={effectiveQualityRoomId} rooms={roomsList} isAdmin={admin} isValidator={validator} canViewAllRooms={admin||role==='PMKP'} lockRoomScope={admin&&!allRoomsScope} onRoomChange={updateSelectedQualityRoom} initialContainer="Audit Indikator Mutu" showContainerTabs={false}/>
   :active==='quality'?<InfographicsDashboard mode="quality" onOpenLogbook={()=>navigateWorkspace('quality','audit-indicators')} role={role} rooms={roomsList} initialRoomId={admin?(allRoomsScope?null:activeWorkspaceRoomId):activeWorkspaceRoomId} unitLocked={!['ADMIN','PMKP','MANAGEMENT','DIREKTUR','DEWAN_PENGAWAS'].includes(role||'')} onNavigate={(id)=>openMainModule(id)} onRoomChange={admin?updateWorkspaceRoom:undefined} onAskNara={({period,scope})=>openNaraWithContext('Analisis indikator mutu untuk periode '+period+' dan cakupan '+scope+'. Identifikasi indikator yang tidak memenuhi target, tren, variasi, keterbatasan data, dan prioritas tindak lanjut. Jangan mengubah data.','Indikator Mutu · Ikhtisar · '+period+' · '+scope)}/>
   :active==='safety'&&safetyTab==='fmea-reactive'?<ReactiveFmeaWorkspace role={role} rooms={roomsList} initialRoomId={effectiveQualityRoomId} lockRoomScope={admin&&!allRoomsScope||!admin&&!manager} initialCandidateYear={dashboardTarget?.fmeaYear}/>
   :active==='safety'?<PatientSafetyWorkspace key={'safety-'+String(activeWorkspaceRoomId??'profile')} supabase={sb} rooms={roomsList} initialRoomId={effectiveQualityRoomId} scopeRoomId={admin&&!allRoomsScope?activeWorkspaceRoomId:null} isSuperAdmin={admin} canManageWorkflow={canManageSafety} arcticGrid={arcticPreview&&!globalSearch.trim()} focus={safetyFocus} activeTab={safetyTab==='fmea-reactive'?'incidents':safetyTab} showTabs={false} onTabChange={setSafetyTab} onAskNara={openNaraWithContext}/>
   :active==='risk'?<RiskManagementWorkspace key={'risk-'+String(activeWorkspaceRoomId??'profile')} supabase={sb} rooms={roomsList} initialRoomId={effectiveQualityRoomId} lockRoomScope={admin&&!allRoomsScope} role={role} userId={user?.id||''} userName={profile?.full_name||user?.email||'Pengguna AUREKA'} focus={riskFocus} activeTab={riskTab} showTabs={false} onTabChange={setRiskTab} onAskNara={openNaraWithContext} dataFirst={arcticPreview}/>
   :active==='analytics'&&programTab==='recommendations'?<GovernanceProgramWorkspace key={JSON.stringify([user?.id,role,activeWorkspaceRoomId])} dataFirst={arcticPreview} rooms={roomsList}/>
   :active==='analytics'&&programTab==='proposals'?<IndicatorProposalWorkspace rooms={roomsList} role={role} currentRoomId={activeWorkspaceRoomId}/>
   :active==='analytics'?<AnnualProgramWorkspace key={JSON.stringify([user?.id,role,activeWorkspaceRoomId])} dataFirst={arcticPreview} rooms={roomsList} role={role} currentRoomId={activeWorkspaceRoomId} screen={programTab==='timeline'||programTab==='priorities'?programTab:'home'} onScreenChange={screen=>navigateWorkspace('analytics',screen==='home'?'programs':screen)}/>
    :active==='staff'&&staffTab==='training'?<InHouseTrainingWorkspace key={continuumScopeKey} role={role} userId={user?.id||''} rooms={roomsList} initialRoomId={activeWorkspaceRoomId??room?.id??null} lockRoomScope={admin&&!allRoomsScope} dataFirst={arcticPreview}/>
   :active==='staff'&&staffTab==='student-orientation'?<StudentOrientationWorkspace key={continuumScopeKey} role={role} userId={user?.id||''} canManage={['ADMIN','PMKP','MANAGEMENT','KABID'].includes(role||'')} dataFirst={arcticPreview}/>
   :active==='staff'&&(staffTab==='oppe'||staffTab==='fppe')?<OppeAuditWorkspace dataFirst={arcticPreview} key={JSON.stringify([continuumScopeKey,staffTab])} initialScreen={staffTab==='fppe'?'fppe':'overview'} initialRoomId={effectiveQualityRoomId} rooms={roomsList} isSuperAdmin={admin} canManage={admin||role==='PMKP'} lockRoomScope={admin&&!allRoomsScope}/>
   :active==='staff'?<MetadataStatisticsWorkspace key={'staff-directory-'+user?.id+'-'+role+'-'+String(activeWorkspaceRoomId??'profile')} rooms={roomsList} isSuperAdmin={admin} role={role} initialRoomId={activeWorkspaceRoomId??null} lockRoomScope={admin&&!allRoomsScope} initialContainer="directory" initialDirectoryTab={analyticsDirectoryTab} showTabs={false} dataFirst={arcticPreview}/>
   :active==='secretariat'&&secretariatSection==='invitations'?<SecretariatInvitationWorkspace key={JSON.stringify([user?.id,role,activeWorkspaceRoomId??room?.id??null,!admin&&!manager])} role={role} userId={user?.id||''} rooms={roomsList} initialRoomId={activeWorkspaceRoomId??room?.id??null} lockRoomScope={!admin&&!manager}/>
   :active==='secretariat'?<SecretariatWorkspace section={secretariatSection} rooms={roomsList} initialRoomId={activeWorkspaceRoomId??room?.id??null} lockRoomScope={admin&&!allRoomsScope} role={role} userId={user?.id||''} userName={profile?.full_name||user?.email||'Pengguna AUREKA'} dataFirst={arcticPreview}/>
   :active==='settings'&&settingsSection==='legal'?<LegalAssetsWorkspace key={JSON.stringify([user?.id,role])} role={role} userId={user?.id||''} userName={profile?.full_name||user?.email||''} onManageAccounts={admin?()=>navigateWorkspace('settings','users'):undefined}/>
   :active==='settings'&&settingsSection==='audit'?<AuditLogWorkspace key={JSON.stringify([user?.id,role,activeWorkspaceRoomId])} dataFirst={arcticPreview}/>
   :active==='settings'?<GeneralSettings dataFirst={arcticPreview} spatialAppearance={{spatial,effectiveMode:spatialMode,onChange:updateSpatial,previewEnabled:arcticPreview,onTogglePreview:changeArcticDataPreview}} key={JSON.stringify([user?.id,role,profileFocus,settingsTab])} onSettingsNavigate={section=>navigateWorkspace('settings',section)} startAt={settingsSection==='audit'||settingsSection==='legal'?'profile':settingsSection} openProfile={profileFocus>0} initialTab={settingsTab||undefined} profile={profile} role={role} rooms={roomsList} onNavigate={(id)=>openMainModule(id)} onRoomsChanged={()=>{setRoomOptionsLoaded(false);rooms().then(rows=>{setRoomsList(rows);setRoomOptionsLoaded(true)})}}/>
   :<AsyncStatePanel state="error" title="Bagian workspace tidak tersedia" description="Kembali ke ringkasan untuk memilih modul sesuai hak akses Anda." onRetry={()=>openMainModule('home')} compact/>}
  </ModuleErrorBoundary></AdaptiveWorkspaceShell></div>
 </section>
 <TableSortEnhancer/><FormSpeedEnhancer/>
 
</main>
 return <PublicLandingPage
  logoSrc={LOGO}
  onLogin={()=>{const go=()=>{setMessage('');setAuthMode('normal');setView('login')};const d=document as any;if(d.startViewTransition&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){const t=d.startViewTransition(()=>flushSync(go));/* Transisi yang dibatalkan (mis. ukuran layar berubah) tidak boleh menjadi error tak tertangani. */t?.ready?.catch?.(()=>{});t?.finished?.catch?.(()=>{});t?.updateCallbackDone?.catch?.(()=>{})}else go()}}
 />
}
