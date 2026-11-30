'use client'

import { useEffect, useId, useRef, useState } from 'react'
import type { AurekaNavigationGroup } from '@/lib/aureka/module-registry'
import ArcticQuickNavigation from './ArcticQuickNavigation'
import {visibleContinuumSkills} from '@/lib/aureka/continuum-skill-library'
import { pinContinuumWorkspace, resolveContinuumPin, WORKSPACE_PIN_LIMIT, type ContinuumWorkspace } from '@/lib/aureka/continuum-workspace'

import { CONTINUUM_SESSION_KEY, continuumScopeDigest, allowedContinuumPins, encodeContinuumSession, decodeContinuumSession, clearContinuumSession, moveContinuumPin, createPinHistory, stepPinHistory, shareContinuumHash, type PinHistory } from '@/lib/aureka/continuum-session'

type Destination = AurekaNavigationGroup['items'][number]
// Display abbreviations only; canonical names, IDs, order and role filtering
// are always supplied by the existing registry and HomeClient.
const SHORT_LABELS: Partial<Record<AurekaNavigationGroup['id'], string>> = {
  clinical_performance: 'Kinerja Klinis',
  quality_patient_safety: 'PMKP',
  hospital_management: 'Manajemen RS',
  education_training: 'Diklat',
  director_supervisory_board: 'Direktur & Dewas',
}
type Props = {
  groups: readonly AurekaNavigationGroup[]
  activeCategoryId: string
  isActive: (item: Destination) => boolean
  onSelect: (category: string, item: Destination) => void
  onExit: () => void
  previewEnabled: boolean
  onTogglePreview: (enabled: boolean) => void
  onLogout: () => void
  contextKey: string
  currentWorkspace: ContinuumWorkspace|null
  onOpenWorkspace: (destination:ContinuumWorkspace)=>boolean
  storageScope: string|null
  canOpenWorkspace: (destination:ContinuumWorkspace)=>boolean
  /** Aksi header yang di HP dipindah ke menu ⋯ (tersembunyi di layar lebar). */
  mobileActions?: ReadonlyArray<{id:string;label:string;hint:string;onClick:()=>void}>
}

// Only presentation: consume the existing filtered navigation and dispatch,
// never derive permissions or routes independently of HomeClient.
export default function ArcticCategoryNavigation({groups,activeCategoryId,isActive,onSelect,onExit,onLogout,contextKey,previewEnabled,onTogglePreview,currentWorkspace,onOpenWorkspace,storageScope,canOpenWorkspace,mobileActions=[]}:Props) {
  const id=useId()
  const root=useRef<HTMLElement>(null)
  const trigger=useRef<HTMLButtonElement|null>(null)
  const [open,setOpen]=useState<string|null>(null)
  // Explicit opt-in; the component key isolates account, role, scope and permissions.
  const [pinHistory,setPinHistory]=useState<PinHistory>(()=>createPinHistory([],canOpenWorkspace))
  const pins=pinHistory.present
  const [pinNotice,setPinNotice]=useState('')
  const [scopeDigest,setScopeDigest]=useState<string|null>(null)
  const [restoreCandidate,setRestoreCandidate]=useState<string[]|null>(null)
  const [remember,setRemember]=useState(false)
  const [focusMode,setFocusMode]=useState(false)
  const authRef=useRef(canOpenWorkspace)
  authRef.current=canOpenWorkspace
  const focusExit=useRef<HTMLButtonElement>(null)
  const focusReturn=useRef(false)
  useEffect(()=>{
    if(!previewEnabled){setPinHistory(createPinHistory([],canOpenWorkspace));setPinNotice('');setFocusMode(false);setRemember(false);setRestoreCandidate(null);setScopeDigest(null);return}
    if(!storageScope)return
    let cancelled=false
    void continuumScopeDigest(storageScope).then(digest=>{
      if(cancelled||!digest)return
      setScopeDigest(digest)
      try{
        const raw=sessionStorage.getItem(CONTINUUM_SESSION_KEY)
        const restored=decodeContinuumSession(raw,digest,authRef.current)
        if(restored===null){if(raw)clearContinuumSession();return}
        if(restored.length)setRestoreCandidate(restored)
      }catch{}
    })
    return()=>{cancelled=true}
  },[previewEnabled,storageScope])
  const savePins=(next:string[]|'undo'|'redo')=>{
    const history=stepPinHistory(pinHistory,next,canOpenWorkspace)
    const safe=history.present
    setPinHistory(history)
    if(remember&&scopeDigest){
      try{
        const encoded=encodeContinuumSession(scopeDigest,safe,canOpenWorkspace)
        if(encoded)sessionStorage.setItem(CONTINUUM_SESSION_KEY,encoded)
      }catch{setRemember(false);setPinNotice('Penyimpanan sesi tidak tersedia.')}
    }
  }
  const enableRemember=(next:string[])=>{
    if(!scopeDigest)return
    const safe=allowedContinuumPins(next,canOpenWorkspace)
    try{
      const encoded=encodeContinuumSession(scopeDigest,safe,canOpenWorkspace)
      if(!encoded)return
      sessionStorage.setItem(CONTINUUM_SESSION_KEY,encoded)
      setPinHistory(createPinHistory(safe,canOpenWorkspace));setRemember(true);setRestoreCandidate(null);setPinNotice('Sematan sesi dapat dipulihkan setelah memuat ulang.')
    }catch{setPinNotice('Penyimpanan sesi tidak tersedia.')}
  }
  useEffect(()=>{
    if(!focusReturn.current)return
    focusReturn.current=false
    if(focusMode)focusExit.current?.focus()
    else root.current?.querySelector<HTMLButtonElement>('.arcticActionsTrigger')?.focus()
  },[focusMode])
  const shareHash=previewEnabled&&currentWorkspace?shareContinuumHash(currentWorkspace.id,canOpenWorkspace):null
  const copyPage=async()=>{
    if(!currentWorkspace)return
    const hash=shareContinuumHash(currentWorkspace.id,authRef.current)
    if(!hash)return
    try{
      const url=new URL(window.location.origin+window.location.pathname)
      url.hash=hash
      await navigator.clipboard.writeText(url.href)
      setPinNotice('Tautan halaman disalin. Akses tetap diperiksa saat dibuka.')
    }catch{setPinNotice('Clipboard tidak tersedia. Tautan belum disalin.')}
  }
  const visiblePins=previewEnabled&&currentWorkspace?allowedContinuumPins(pins,canOpenWorkspace).map(resolveContinuumPin).filter((item):item is ContinuumWorkspace=>item!==null):[]
  const available=groups.filter(group=>group.items.length>0)
  const category=available.find(group=>group.id===open)||(open==='all'?(available.find(group=>group.id===activeCategoryId)||available[0]):undefined)
  const menuOpen=open!==null
  const actionsOpen=open==='actions'
  const skillsOpen=open==='skills'||Boolean(open?.startsWith('skills:'))
  const skillCategory=available.find(group=>open==='skills:'+group.id)
  const availableSkills=previewEnabled?visibleContinuumSkills(available.map(group=>group.id),canOpenWorkspace):[]
  const shownSkills=skillCategory?availableSkills.filter(({skill})=>skill.ownerCategory===skillCategory.id):availableSkills
  const current=available.find(group=>group.id===activeCategoryId)
  const close=(restore:boolean)=>{setOpen(null);if(restore)trigger.current?.focus()}
  useEffect(()=>{setOpen(null)},[contextKey])
  useEffect(()=>{
    const strip=root.current?.querySelector<HTMLElement>('.arcticCategoryStrip')
    const active=strip?.querySelector<HTMLElement>('[aria-current="true"]')
    if(!strip||!active||strip.clientWidth===0)return
    const bounds=strip.getBoundingClientRect(), item=active.getBoundingClientRect()
    if(item.left<bounds.left)strip.scrollLeft+=item.left-bounds.left-4
    else if(item.right>bounds.right)strip.scrollLeft+=item.right-bounds.right+4
  },[activeCategoryId])
  useEffect(()=>{
    if(!menuOpen)return
    root.current?.querySelector<HTMLElement>('.arcticMegaHead strong')?.focus({preventScroll:true})
    const place=()=>{
      if(!root.current||!trigger.current)return
      const nav=root.current.getBoundingClientRect()
      const anchor=trigger.current.getBoundingClientRect()
      root.current.style.setProperty('--arctic-anchor', Math.round(anchor.left-nav.left)+'px')
    }
    place()
    window.addEventListener('resize',place)
    return()=>window.removeEventListener('resize',place)
  },[menuOpen])
  useEffect(()=>{
    if(open===null)return
    const pointer=(event:PointerEvent)=>{if(event.target instanceof Node&&!root.current?.contains(event.target))setOpen(null)}
    const key=(event:KeyboardEvent)=>{if(event.key==='Escape'&&!event.defaultPrevented){event.preventDefault();setOpen(null);trigger.current?.focus()}}
    document.addEventListener('pointerdown',pointer)
    document.addEventListener('keydown',key)
    return()=>{document.removeEventListener('pointerdown',pointer);document.removeEventListener('keydown',key)}
  },[open])
  return <nav ref={root} className="arcticCategoryNav" aria-label="Kategori utama AUREKA" onBlur={event=>{if(event.relatedTarget instanceof Node&&!event.currentTarget.contains(event.relatedTarget))setOpen(null)}}>
    {focusMode&&previewEnabled?<div className="arcticFocusBar" data-arctic-focus="true"><span><strong>Mode fokus</strong> · {currentWorkspace?.label||current?.label||'Ruang kerja'}</span><button type="button" ref={focusExit} data-arctic-focus-exit onClick={()=>{focusReturn.current=true;setFocusMode(false)}}>Tampilkan navigasi</button></div>:<>
    <div className="arcticCategoryBar">
      <button type="button" className="arcticCategoryMobile" aria-expanded={open!==null&&!actionsOpen&&!skillsOpen} aria-controls={open!==null&&!actionsOpen&&!skillsOpen?id:undefined} onClick={event=>{trigger.current=event.currentTarget;setOpen(value=>value===null||value==='actions'||value==='skills'||value.startsWith('skills:')?'all':null)}}><span className="arcticMobileCaption">Kategori</span><strong>{current?.label||'AUREKA'}</strong><span aria-hidden="true">⌄</span></button>
      <div className="arcticCategoryStrip">
        {available.map(group=><button key={group.id} type="button" data-arctic-category={group.id} aria-current={group.id===activeCategoryId?'true':undefined} aria-expanded={open===group.id} aria-controls={open===group.id?id:undefined} aria-label={group.label} title={group.label} onClick={event=>{trigger.current=event.currentTarget;setOpen(value=>value===group.id?null:group.id)}}><span className="arcticFullLabel">{group.label}</span><span className="arcticShortLabel" aria-hidden="true">{SHORT_LABELS[group.id]||group.label}</span><span aria-hidden="true">⌄</span></button>)}
      </div>
      <ArcticQuickNavigation groups={available} contextKey={contextKey} onSelect={(group,item)=>{close(false);onSelect(group,item)}}/>
      <button className="arcticLayoutExit arcticActionsTrigger" type="button" aria-label="Opsi navigasi dan akun" title="Opsi navigasi dan akun" aria-expanded={actionsOpen||skillsOpen} aria-controls={actionsOpen||skillsOpen?id:undefined} onClick={event=>{trigger.current=event.currentTarget;setOpen(value=>value==='actions'?null:'actions')}}>⋯</button>
    </div>
    {visiblePins.length>0&&<div className="arcticWorkspacePins" role="group" aria-label="Tab halaman sematan sesi ini">{visiblePins.map(item=><div key={item.id} className="arcticWorkspacePin"><button type="button" data-arctic-pin={item.id} aria-current={currentWorkspace?.id===item.id?'page':undefined} onClick={()=>{if(currentWorkspace?.id===item.id)return;if(!onOpenWorkspace(item)){savePins(pins.filter(id=>id!==item.id));setPinNotice('Halaman tidak tersedia bagi akses saat ini.')}else setPinNotice('')}}>{item.label}</button><button type="button" className="arcticPinClose" aria-label={'Lepas sematan '+item.label} onClick={()=>{savePins(pins.filter(id=>id!==item.id));root.current?.querySelector<HTMLButtonElement>('.arcticActionsTrigger')?.focus()}}>×</button></div>)}</div>}
    {pinNotice&&<p role="status" className="arcticPinNotice">{pinNotice}</p>}
    {open!==null&&<section id={id} className="arcticMegaMenu" data-actions={actionsOpen||skillsOpen||undefined} data-executive-menu={category&&!actionsOpen&&!skillsOpen?true:undefined} aria-label={skillsOpen?'Skills Library':actionsOpen?'Opsi navigasi dan akun':category?.label||'Pilih kategori'}>
      <div className="arcticMegaHead"><strong tabIndex={-1}>{skillsOpen?'Skills Library':actionsOpen?'Opsi navigasi dan akun':category?.label||'Pilih kategori'}</strong><button type="button" onClick={()=>close(true)} aria-label="Tutup menu kategori">×</button></div>
      {skillsOpen?<><button type="button" className="arcticBackCategories" onClick={()=>setOpen(skillCategory?.id||'actions')}>{skillCategory?'← Kembali ke kategori':'← Opsi navigasi'}</button><p className="arcticSkillsIntro">Kemampuan baca-saja yang tersedia saat ini. Jalankan dan tinjau hasilnya di halaman sumber; tidak ada eksekusi otomatis.</p><div className="arcticModuleGrid">{shownSkills.map(({skill,destination})=><button key={skill.id} type="button" data-arctic-skill={skill.id} onClick={()=>{if(onOpenWorkspace(destination)){close(true);setPinNotice(skill.entry)}else{close(true);setPinNotice('Halaman skill tidak tersedia pada akses saat ini.')}}}><strong>{skill.title} · v{skill.version}</strong><small>{available.find(group=>group.id===skill.ownerCategory)?.label}</small><small>{skill.source}</small><small>Input: {skill.input}</small><small>Hasil: {skill.output}</small><small>{skill.entry}</small></button>)}</div>{!shownSkills.length&&<p>Tidak ada skill yang tersedia untuk akses saat ini.</p>}</>:actionsOpen?<div className="arcticModuleGrid">{mobileActions.map(action=><button key={action.id} type="button" className="arcticMobileAction" data-arctic-mobile-action={action.id} onClick={()=>{close(false);action.onClick()}}><strong>{action.label}</strong><small>{action.hint}</small></button>)}{availableSkills.length>0&&<button type="button" data-arctic-skills-open onClick={()=>setOpen('skills')}><strong>Skills Library</strong><small>{availableSkills.length} kemampuan yang dapat dijalankan pada halaman sumber.</small></button>}{previewEnabled&&currentWorkspace&&<button type="button" data-arctic-pin-current disabled={pins.includes(currentWorkspace.id)||pins.length>=WORKSPACE_PIN_LIMIT} onClick={()=>{savePins(pinContinuumWorkspace(pins,currentWorkspace.id));setPinNotice('');close(true)}}><strong>{pins.includes(currentWorkspace.id)?'Halaman sudah disematkan':pins.length>=WORKSPACE_PIN_LIMIT?'Batas enam halaman tercapai':'Sematkan halaman aktif'}</strong><small>Shortcut sesi ini; formulir dan filter tidak disimpan.</small></button>}{previewEnabled&&<>{shareHash&&<button type="button" data-arctic-copy-page onClick={()=>{close(true);void copyPage()}}><strong>Salin tautan halaman</strong><small>Tanpa data pasien, filter, unit atau token. Penerima tetap harus berwenang.</small></button>}<button type="button" data-arctic-pin-undo disabled={!pinHistory.past.length} onClick={()=>savePins('undo')}><strong>Urungkan perubahan sematan</strong><small>Hanya pengaturan navigasi sesi.</small></button><button type="button" data-arctic-pin-redo disabled={!pinHistory.future.length} onClick={()=>savePins('redo')}><strong>Ulangi perubahan sematan</strong><small>Tidak mengubah record atau audit.</small></button><button type="button" data-arctic-focus-enter onClick={()=>{close(false);focusReturn.current=true;setFocusMode(true)}}><strong>Mode fokus</strong><small>Sembunyikan kategori dan sematan. Kontrol akun dan halaman tetap tersedia.</small></button>{scopeDigest&&<button type="button" data-arctic-remember aria-pressed={remember} onClick={()=>{if(remember){clearContinuumSession();setRemember(false);setRestoreCandidate(null);setPinNotice('Penyimpanan sematan dinonaktifkan.')}else enableRemember(pins)}}><strong>{remember?'Hentikan pemulihan sematan':'Ingat sematan saat muat ulang'}</strong><small>Hanya ID halaman pada tab browser dan cakupan akses ini.</small></button>}{restoreCandidate&&<button type="button" data-arctic-restore onClick={()=>{enableRemember(restoreCandidate);close(true)}}><strong>Pulihkan {restoreCandidate.length} sematan</strong><small>Disaring ulang menurut kewenangan. Draft tidak dipulihkan.</small></button>}{currentWorkspace&&pins.includes(currentWorkspace.id)&&pins.length>1&&<><button type="button" data-arctic-pin-left disabled={pins.indexOf(currentWorkspace.id)===0} onClick={()=>savePins(moveContinuumPin(pins,currentWorkspace.id,-1))}><strong>Geser sematan aktif ke kiri</strong></button><button type="button" data-arctic-pin-right disabled={pins.indexOf(currentWorkspace.id)===pins.length-1} onClick={()=>savePins(moveContinuumPin(pins,currentWorkspace.id,1))}><strong>Geser sematan aktif ke kanan</strong></button></>}</>}<button type="button" data-arctic-data-preview aria-pressed={previewEnabled} onClick={()=>{close(true);onTogglePreview(!previewEnabled)}}><strong>{previewEnabled?'Nonaktifkan layout data-first':'Aktifkan layout data-first'}</strong><small>{previewEnabled?'Kembali ke tata letak data stabil':'Arctic Continuum; dapat dikembalikan kapan saja'}</small></button><button type="button" onClick={()=>{close(false);onExit()}}><strong>Layout lama</strong><small>Kembali ke navigasi sidebar</small></button><button type="button" onClick={()=>{close(false);onLogout()}}><strong>Keluar</strong><small>Keluar dari akun AUREKA</small></button></div>:category?<div className="arcticExecutiveMenuLayout">
        <div className="arcticExecutiveCategoryList" role="group" aria-label="Kategori modul">
          <span className="arcticExecutiveMenuLabel">KATEGORI</span>
          {available.map(group=><button key={group.id} type="button" aria-pressed={category.id===group.id} onClick={()=>setOpen(group.id)}><span>{SHORT_LABELS[group.id]||group.label}</span><span aria-hidden="true">›</span></button>)}
        </div>
        <div className="arcticExecutiveDestinations" role="group" aria-label={'Modul '+category.label}>
          <span className="arcticExecutiveMenuLabel">MODUL TERSEDIA</span>
          {category.items.map(item=><button key={item.id} type="button" data-arctic-destination={item.id} aria-current={isActive(item)?'page':undefined} disabled={item.status==='planned'} onClick={()=>{close(true);onSelect(category.id,item)}}><span><strong>{item.label}</strong>{item.note&&<small>{item.note}</small>}{item.status==='planned'&&<small>Belum aktif</small>}</span><span className="arcticExecutiveDestinationArrow" aria-hidden="true">{isActive(item)?'✓':'›'}</span></button>)}
          {availableSkills.some(({skill})=>skill.ownerCategory===category.id)&&<button type="button" data-arctic-category-skills onClick={()=>setOpen('skills:'+category.id)}><span><strong>Skills kategori</strong><small>Kemampuan baca-saja yang tersedia.</small></span><span aria-hidden="true">›</span></button>}
        </div>
      </div>:null}
    </section>}
    </>}
  </nav>
}
