'use client'
import AurekaModal from '@/components/ui/AurekaModal'
import {useEffect,useState} from 'react'
import {useAurekaMode,setAurekaMode} from '@/lib/ui/aureka-mode'
import {APPEARANCE_EVENT,APPEARANCE_KEY,APPEARANCE_OPTIONS,DEFAULT_APPEARANCE,readAppearancePreferences,applyAppearancePreferences,parseAppearancePreferences,saveAppearancePreferences,type AppearancePreferences} from '@/lib/ui/appearance-preferences'
import { DEFAULT_SPATIAL, SPATIAL_POSITIONS, SPATIAL_MODES, type SpatialMode, type SpatialPreferences, type SpatialPosition } from '@/lib/ui/spatial-navigation'

const POSITIONS:Record<SpatialPosition,string>={left:'Kiri',top:'Atas',bottom:'Bawah',right:'Kanan'}
const MODES:Record<SpatialMode,{label:string;hint:string}>={expanded:{label:'Lengkap',hint:'Ikon dan nama modul'},compact:{label:'Ringkas',hint:'Ikon saja, ruang kerja lebih luas'},hidden:{label:'Tersembunyi',hint:'Sembunyikan navigasi utama'}}
const MATERIALS:Record<AppearancePreferences['material'],{label:string;hint:string}>={solid:{label:'Solid',hint:'Fokus data · paling ringan'},acrylic:{label:'Arctic Acrylic',hint:'Gradasi es dan akrilik seimbang'},aurora:{label:'Arctic Aurora',hint:'Gradasi lebih ekspresif'}}
function Preview({position,mode}:{position:SpatialPosition;mode:SpatialMode}){
 const side=position==='left'||position==='right',width=mode==='compact'?13:32
 const x=position==='right'?112-width:0,y=position==='bottom'?64-12:12
 return <svg viewBox="0 0 112 64" aria-hidden="true" className="spatialSettingsPreview">
  <rect width="112" height="64" rx="5" fill="#e8edf3"/>
  <path d="M5 0h102q5 0 5 5v7H0V5q0-5 5-5" fill="#142c40"/>
  {mode!=='hidden'&&(side?<rect x={x} y="12" width={width} height="52" fill="#b1c6d5"/>:<rect x="0" y={y} width="112" height="12" fill="#b1c6d5"/>)}
  <rect x={mode!=='hidden'&&position==='left'?width+5:5} y={mode!=='hidden'&&position==='top'?29:17} width={mode!=='hidden'&&side?102-width:102} height={mode!=='hidden'&&!side?29:42} rx="3" fill="#fff"/>
 </svg>
}
export type SpatialAppearanceControlsProps={spatial:SpatialPreferences;effectiveMode:SpatialMode;onChange:(value:SpatialPreferences)=>void;previewEnabled:boolean;onTogglePreview:(value:boolean)=>void}

/** Shared controls: header and full settings use the same live shell state. */
export function SpatialAppearanceControls({spatial,effectiveMode,onChange,previewEnabled,onTogglePreview}:SpatialAppearanceControlsProps){
 const uiMode=useAurekaMode()
 const [appearance,setAppearance]=useState<AppearancePreferences>(DEFAULT_APPEARANCE)
 useEffect(()=>{
  const sync=()=>setAppearance(applyAppearancePreferences(readAppearancePreferences()))
  const onStorage=(event:StorageEvent)=>{if(event.key===APPEARANCE_KEY||event.key===null)sync()}
  const onAppearance=(event:Event)=>setAppearance(parseAppearancePreferences((event as CustomEvent).detail))
  sync();window.addEventListener("storage",onStorage);window.addEventListener(APPEARANCE_EVENT,onAppearance)
  return()=>{window.removeEventListener("storage",onStorage);window.removeEventListener(APPEARANCE_EVENT,onAppearance)}
 },[])
 const chooseMaterial=(material:AppearancePreferences["material"])=>setAppearance(saveAppearancePreferences({...appearance,material}))
 return <div className="spatialSettingsPanel">
   <fieldset><legend>Mode warna</legend><div className="arcticThemeModes" role="group" aria-label="Mode warna"><button type="button" aria-pressed={uiMode==="terang"} onClick={()=>setAurekaMode("terang")}>Terang</button><button type="button" aria-pressed={uiMode==="gelap"} onClick={()=>setAurekaMode("gelap")}>Gelap</button></div></fieldset>
   <fieldset><legend>Material visual Arktik</legend><div className="spatialModeChoices arcticMaterialChoices">{APPEARANCE_OPTIONS.material.map(material=><button type="button" key={material} aria-pressed={appearance.material===material} onClick={()=>chooseMaterial(material)}><span className="arcticMaterialSample" data-material-option={material} aria-hidden="true"><i/><span><b/><b/><b/></span></span><strong>{MATERIALS[material].label}</strong><small>{MATERIALS[material].hint}</small></button>)}</div><small>Pilihan berlaku untuk kedua mode warna. Kontras tinggi mengutamakan keterbacaan; tabel dan formulir tetap terlindungi.</small></fieldset>
   <fieldset><legend>Posisi navigasi</legend><div className="spatialPositionChoices">{SPATIAL_POSITIONS.map(position=><button type="button" key={position} aria-pressed={spatial.position===position} onClick={()=>onChange({...spatial,position})}><Preview position={position} mode="expanded"/><strong>{POSITIONS[position]}</strong></button>)}</div></fieldset>
   <fieldset><legend>Mode navigasi</legend><div className="spatialModeChoices">{SPATIAL_MODES.map(mode=><button type="button" key={mode} aria-pressed={spatial.mode===mode} onClick={()=>onChange({...spatial,mode})}><Preview position={spatial.position} mode={mode}/><strong>{MODES[mode].label}</strong><small>{MODES[mode].hint}</small></button>)}</div></fieldset>
   {spatial.mode!==effectiveMode&&<p role="status">Pada layar kecil, sidebar otomatis diringkas. Pilihan Lengkap tetap tersimpan.</p>}
   <label className="spatialSettingsCheck"><input type="checkbox" checked={spatial.dock} onChange={e=>onChange({...spatial,dock:e.target.checked})}/><span><strong>Dock akses cepat saat navigasi tersembunyi</strong><small>Tampilkan shortcut kecil di bawah layar ketika menu utama disembunyikan.</small></span></label>
   <details className="spatialSettingsAdvanced"><summary>Pengaturan tampilan data lanjutan</summary><label className="spatialSettingsCheck"><input type="checkbox" checked={previewEnabled} onChange={e=>onTogglePreview(e.target.checked)}/><span><strong>Tabel data ringkas dan alat analisis</strong><small>Preferensi tampilan data saja, bukan penggantian navigasi. Data dan hak akses tetap sama.</small></span></label></details>
   <div className="spatialSettingsFooter"><button type="button" onClick={()=>onChange(DEFAULT_SPATIAL)}>Reset navigasi</button></div>
  </div>
}

export default function SpatialNavigationSettings({open,onClose,onOpenPreferences,...controls}:SpatialAppearanceControlsProps&{open:boolean;onClose:()=>void;onOpenPreferences?:()=>void}){
 return <AurekaModal open={open} onClose={onClose} title="Tampilan" subtitle="Atur tema, material dan navigasi. Perubahan langsung berlaku dan disimpan pada perangkat ini." size="lg" footer={<div className="spatialSettingsFooter">{onOpenPreferences&&<button type="button" onClick={onOpenPreferences}>Preferensi lengkap</button>}<button type="button" className="primary" onClick={onClose}>Selesai</button></div>}>
  {open&&<SpatialAppearanceControls {...controls}/>}
 </AurekaModal>
}
