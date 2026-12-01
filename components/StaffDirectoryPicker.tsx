'use client'
import {useEffect,useId,useMemo,useState} from 'react'
import {matchStaffPicker} from '@/lib/aureka/staff-picker-search'
type Staff={id:string;display_name:string;employee_code:string;profession_group:string;position_title:string;source_unit:string;staff_group:string}
export default function StaffDirectoryPicker({candidates,selectedId,onSelect,disabled}:{candidates:readonly Staff[];selectedId:string;onSelect:(id:string)=>void;disabled:boolean}){
 const id=useId(),[query,setQuery]=useState(''),[open,setOpen]=useState(false),[active,setActive]=useState(-1)
 const selected=candidates.find(x=>x.id===selectedId)
 const matches=useMemo(()=>matchStaffPicker(candidates,query),[candidates,query])
 const shown=matches.slice(0,40)
 useEffect(()=>{if(disabled){setOpen(false);setQuery('');setActive(-1)}},[disabled])
 function choose(staff:Staff){onSelect(staff.id);setQuery('');setOpen(false);setActive(-1)}
 function dismiss(){setOpen(false);setQuery('');setActive(-1)}
 const expanded=open&&!disabled
 useEffect(()=>{
  if(expanded&&active>=0)document.getElementById(id+'-option-'+active)?.scrollIntoView({block:'nearest'})
 },[active,expanded,id])
 return <div className="stDirectoryPicker" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))dismiss()}}>
  <input id={id} role="combobox" autoComplete="off" aria-label="Pilih tenaga dari direktori, ketik nama" aria-autocomplete="list" aria-expanded={expanded} aria-controls={expanded?id+'-options':undefined} aria-activedescendant={expanded&&active>=0&&shown[active]?id+'-option-'+active:undefined} placeholder="Ketik nama tenaga dari direktori…" value={expanded?query:selected?.display_name||''} disabled={disabled} onFocus={()=>{setOpen(true);setQuery(selected?.display_name||'');setActive(-1)}} onClick={()=>setOpen(true)} onChange={e=>{setQuery(e.target.value);onSelect('');setOpen(true);setActive(-1)}} onKeyDown={e=>{
   if(e.key==='Escape'&&expanded){e.preventDefault();dismiss()}
   else if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault()
    setOpen(true)
    const forward=e.key==='ArrowDown'
    setActive(i=>shown.length?(i<0?(forward?0:shown.length-1):Math.max(0,Math.min(shown.length-1,i+(forward?1:-1)))):-1)
   }
   else if(e.key==='Enter'&&expanded&&active>=0&&shown[active]){e.preventDefault();choose(shown[active])}
  }}/>
  {selected&&!expanded&&<button type="button" className="stPickerClear" aria-label="Hapus pilihan tenaga" disabled={disabled} onClick={()=>{onSelect('');setQuery('');setActive(-1)}}>×</button>}
  {expanded&&<div className="stPickerPopup"><div className="stPickerHint" role="status">{matches.length} tenaga cocok{matches.length>40?' · ketik lebih spesifik':''}</div><div id={id+'-options'} role="listbox" aria-label="Hasil pencarian tenaga">{shown.map((staff,i)=><div id={id+'-option-'+i} key={staff.id} role="option" aria-selected={selectedId===staff.id} className={'stPickerOption'+(i===active?' active':'')} onMouseDown={e=>e.preventDefault()} onMouseEnter={()=>setActive(i)} onClick={()=>choose(staff)}><strong>{staff.display_name}</strong><small>{staff.employee_code} · {staff.profession_group}{staff.source_unit?' · '+staff.source_unit:''}</small></div>)}</div>{!matches.length&&<div className="stPickerHint">Tidak ada tenaga yang cocok atau masih tersedia untuk tim ini.</div>}</div>}
 </div>
}
