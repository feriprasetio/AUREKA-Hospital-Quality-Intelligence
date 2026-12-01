'use client'
import AurekaModal from '@/components/ui/AurekaModal'
import { DEFAULT_SPATIAL, SPATIAL_POSITIONS, SPATIAL_MODES, type SpatialMode, type SpatialPreferences, type SpatialPosition } from '@/lib/ui/spatial-navigation'

const POSITIONS:Record<SpatialPosition,string>={left:'Kiri',top:'Atas',bottom:'Bawah',right:'Kanan'}
const MODES:Record<SpatialMode,{label:string;hint:string}>={expanded:{label:'Lengkap',hint:'Ikon dan nama modul'},compact:{label:'Ringkas',hint:'Ikon saja, ruang kerja lebih luas'},hidden:{label:'Tersembunyi',hint:'Sembunyikan navigasi utama'}}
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
export default function SpatialNavigationSettings({open,onClose,spatial,effectiveMode,onChange,previewEnabled,onTogglePreview}:{open:boolean;onClose:()=>void;spatial:SpatialPreferences;effectiveMode:SpatialMode;onChange:(value:SpatialPreferences)=>void;previewEnabled:boolean;onTogglePreview:(value:boolean)=>void}){
 return <AurekaModal open={open} onClose={onClose} title="Tampilan navigasi" subtitle="Pilih posisi dan ukuran menu sesuai kenyamanan kerja. Perubahan langsung berlaku dan disimpan pada perangkat ini." size="lg" footer={<div className="spatialSettingsFooter"><button type="button" onClick={()=>onChange(DEFAULT_SPATIAL)}>Kembalikan default</button><button type="button" className="primary" onClick={onClose}>Selesai</button></div>}>
  <div className="spatialSettingsPanel">
   <fieldset><legend>Posisi navigasi</legend><div className="spatialPositionChoices">{SPATIAL_POSITIONS.map(position=><button type="button" key={position} aria-pressed={spatial.position===position} onClick={()=>onChange({...spatial,position})}><Preview position={position} mode="expanded"/><strong>{POSITIONS[position]}</strong></button>)}</div></fieldset>
   <fieldset><legend>Mode navigasi</legend><div className="spatialModeChoices">{SPATIAL_MODES.map(mode=><button type="button" key={mode} aria-pressed={spatial.mode===mode} onClick={()=>onChange({...spatial,mode})}><Preview position={spatial.position} mode={mode}/><strong>{MODES[mode].label}</strong><small>{MODES[mode].hint}</small></button>)}</div></fieldset>
   {spatial.mode!==effectiveMode&&<p role="status">Pada layar kecil, sidebar otomatis diringkas. Pilihan Lengkap tetap tersimpan.</p>}
   <label className="spatialSettingsCheck"><input type="checkbox" checked={spatial.dock} onChange={e=>onChange({...spatial,dock:e.target.checked})}/><span><strong>Dock akses cepat saat navigasi tersembunyi</strong><small>Tampilkan shortcut kecil di bawah layar ketika menu utama disembunyikan.</small></span></label>
   <details className="spatialSettingsAdvanced"><summary>Pengaturan tampilan data lanjutan</summary><label className="spatialSettingsCheck"><input type="checkbox" checked={previewEnabled} onChange={e=>onTogglePreview(e.target.checked)}/><span><strong>Tabel data ringkas dan alat analisis</strong><small>Preferensi tampilan data saja, bukan penggantian navigasi. Data dan hak akses tetap sama.</small></span></label></details>
  </div>
 </AurekaModal>
}
