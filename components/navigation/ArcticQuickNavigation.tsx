'use client'

import { useEffect, useState, type ReactNode } from 'react'
import AurekaModal from '@/components/ui/AurekaModal'
import { hasActiveDialog } from '@/components/layout/useAccessibleDialog'
import { searchVisibleDestinations } from '@/lib/aureka/navigation-search'
import type { AurekaNavigationGroup } from '@/lib/aureka/module-registry'

type Destination = AurekaNavigationGroup['items'][number]
export default function ArcticQuickNavigation({groups,contextKey,onSelect,dataQuery,preferData=false,renderData}:{groups:readonly AurekaNavigationGroup[];contextKey:string;onSelect:(group:string,item:Destination)=>void;dataQuery:string;preferData?:boolean;renderData:(close:()=>void)=>ReactNode}) {
  const [open,setOpen]=useState(false)
  const [query,setQuery]=useState('')
  const [scope,setScope]=useState<'modules'|'data'>('modules')
  const launch=()=>{setScope(preferData?'data':'modules');setQuery('');setOpen(true)}
  const switchScope=(next:'modules'|'data')=>{setScope(next);requestAnimationFrame(()=>document.getElementById(next==='modules'?'arctic-module-query':'workspaceGlobalSearchInput')?.focus())}
  const close=()=>{setOpen(false);setQuery('')}
  useEffect(()=>{close()},[contextKey])
  useEffect(()=>{
    const handler=(event:KeyboardEvent)=>{
      if(event.defaultPrevented||event.isComposing||event.repeat||!(event.ctrlKey||event.metaKey)||event.altKey||event.shiftKey||event.key.toLowerCase()!=='k'||hasActiveDialog())return
      event.preventDefault();launch()
    }
    document.addEventListener('keydown',handler)
    return()=>document.removeEventListener('keydown',handler)
  },[preferData])
  // Search only metadata from the filtered canonical menu, never patient
  // records, hidden modules, remote queries, or browser storage.
  const results=searchVisibleDestinations(groups,query)
  const choose=(group:string,item:Destination)=>{close();onSelect(group,item)}
  return <>
    <button type="button" className="arcticQuickTrigger spatialModuleShortcut" title="Cari modul atau data (Ctrl+K)" aria-label={dataQuery?'Command Palette, filter data aktif':'Command Palette: cari modul atau data'} aria-keyshortcuts="Control+K Meta+K" aria-haspopup="dialog" aria-expanded={open} onClick={()=>{setScope(dataQuery||preferData?'data':'modules');setQuery('');setOpen(true)}}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 4.5 4.5"/></svg><span>{dataQuery?'Filter data aktif':'Cari modul atau data'}</span><kbd>Ctrl K</kbd></button>
    <AurekaModal open={open} onClose={close} size="lg" title="Command Palette" subtitle="Cari modul yang tersedia atau data pada halaman aktif.">
      <div className="commandScope" role="group" aria-label="Cakupan pencarian"><button type="button" aria-pressed={scope==='modules'} onClick={()=>switchScope('modules')}>Modul</button><button type="button" aria-pressed={scope==='data'} onClick={()=>switchScope('data')}>Data halaman</button></div>
      {scope==='data'?renderData(close):
      <div className="arcticQuickBody">
        <label htmlFor="arctic-module-query">Nama kategori atau modul</label>
        <input id="arctic-module-query" type="search" placeholder="Contoh: PMKP, SDM, IHT" autoComplete="off" data-dialog-autofocus value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.nativeEvent.isComposing)return;if(e.key==='Enter'&&results.length===1){e.preventDefault();choose(results[0].group.id,results[0].item)}else if(e.key==='ArrowDown'&&results.length){e.preventDefault();e.currentTarget.parentElement?.querySelector<HTMLButtonElement>('[data-arctic-quick]')?.focus()}}}/>
        <small role="status">{results.length} tujuan</small>
        <div className="arcticQuickResults" onKeyDown={event=>{
          if(!['ArrowUp','ArrowDown','Home','End'].includes(event.key))return
          const buttons=Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-arctic-quick]'))
          const index=buttons.indexOf(event.target as HTMLButtonElement)
          if(index<0)return
          event.preventDefault()
          if(event.key==='ArrowUp'&&index===0){event.currentTarget.parentElement?.querySelector<HTMLInputElement>('input[type="search"]')?.focus();return}
          const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:Math.max(0,Math.min(buttons.length-1,index+(event.key==='ArrowDown'?1:-1)))
          buttons[next]?.focus()
        }}>{results.map(({group,item})=><button type="button" key={group.id+'/'+item.id} data-arctic-quick={item.id} onClick={()=>choose(group.id,item)}><strong>{item.label}</strong><small>{group.label}</small></button>)}</div>
        {!results.length&&<p>Tidak ditemukan modul. Coba nama lain atau singkatan yang digunakan di menu.</p>}
      </div>}
    </AurekaModal>
  </>
}
