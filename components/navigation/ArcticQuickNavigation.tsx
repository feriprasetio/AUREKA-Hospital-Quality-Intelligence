'use client'

import { useEffect, useState } from 'react'
import AurekaModal from '@/components/ui/AurekaModal'
import { hasActiveDialog } from '@/components/layout/useAccessibleDialog'
import type { AurekaNavigationGroup } from '@/lib/aureka/module-registry'

type Destination = AurekaNavigationGroup['items'][number]
export default function ArcticQuickNavigation({groups,contextKey,onSelect,onSearchData}:{groups:readonly AurekaNavigationGroup[];contextKey:string;onSelect:(group:string,item:Destination)=>void;onSearchData?:()=>void}) {
  const [open,setOpen]=useState(false)
  const [query,setQuery]=useState('')
  const close=()=>{setOpen(false);setQuery('')}
  useEffect(()=>{close()},[contextKey])
  useEffect(()=>{
    const handler=(event:KeyboardEvent)=>{
      if(event.defaultPrevented||event.isComposing||event.repeat||!(event.ctrlKey||event.metaKey)||event.altKey||event.shiftKey||event.key.toLowerCase()!=='k'||hasActiveDialog())return
      event.preventDefault();setQuery('');setOpen(true)
    }
    document.addEventListener('keydown',handler)
    return()=>document.removeEventListener('keydown',handler)
  },[])
  // Search only metadata from the filtered canonical menu, never patient
  // records, hidden modules, remote queries, or browser storage.
  const terms=query.toLocaleLowerCase('id-ID').trim().split(/\s+/).filter(Boolean)
  const results=groups.flatMap(group=>group.items.filter(item=>item.status!=='planned'&&terms.every(term=>(group.label+' '+item.label).toLocaleLowerCase('id-ID').includes(term))).map(item=>({group,item})))
  const choose=(group:string,item:Destination)=>{close();onSelect(group,item)}
  return <>
    <button type="button" className="arcticLayoutExit arcticQuickTrigger" title="Cari di AUREKA (Ctrl+K)" aria-label="Cari di AUREKA" aria-haspopup="dialog" onClick={()=>{setQuery('');setOpen(true)}}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 4.5 4.5"/></svg><span>Cari di AUREKA...</span><kbd>Ctrl K</kbd></button>
    <AurekaModal open={open} onClose={close} size="lg" title="Cari di AUREKA" subtitle="Cari modul yang tersedia bagi akun ini atau buka pencarian data pada halaman aktif.">
      <div className="arcticQuickBody">
        {onSearchData&&<button type="button" className="arcticQuickDataAction" onClick={()=>{close();onSearchData()}}><span><strong>Cari data pada halaman aktif</strong><small>Gunakan pencarian sesuai modul dan cakupan ruangan saat ini</small></span><span aria-hidden="true">›</span></button>}
        <label htmlFor="arctic-module-query">Nama kategori atau modul</label>
        <input id="arctic-module-query" type="search" placeholder="Ketik nama modul..." autoComplete="off" data-dialog-autofocus value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing&&results.length===1){e.preventDefault();choose(results[0].group.id,results[0].item)}}}/>
        <small role="status">{results.length} tujuan</small>
        <div className="arcticQuickResults">{results.map(({group,item})=><button type="button" key={group.id+'/'+item.id} data-arctic-quick={item.id} onClick={()=>choose(group.id,item)}><strong>{item.label}</strong><small>{group.label}</small></button>)}</div>
        {!results.length&&<p>Tidak ditemukan modul yang tersedia.</p>}
      </div>
    </AurekaModal>
  </>
}
