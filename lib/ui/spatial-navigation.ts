/** Spatial navigation is presentation only: never store route, clinical data or access claims. */
export const SPATIAL_NAV_KEY='aureka:spatial-navigation:v1'
export const SPATIAL_POSITIONS=['left','top','bottom','right'] as const
export const SPATIAL_MODES=['expanded','compact','hidden'] as const
export type SpatialPosition=typeof SPATIAL_POSITIONS[number]
export type SpatialMode=typeof SPATIAL_MODES[number]
export type SpatialPreferences={position:SpatialPosition;mode:SpatialMode;dock:boolean}
export const DEFAULT_SPATIAL:SpatialPreferences={position:'left',mode:'expanded',dock:false}
export function parseSpatialPreferences(raw:unknown):SpatialPreferences{
 const value=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw as Record<string,unknown>:{}
 return {
  position:SPATIAL_POSITIONS.find(x=>x===value.position)??DEFAULT_SPATIAL.position,
  mode:SPATIAL_MODES.find(x=>x===value.mode)??DEFAULT_SPATIAL.mode,
  dock:value.dock===true,
 }
}
export function readSpatialPreferences(storage?:Pick<Storage,'getItem'>|null):SpatialPreferences{
 try{const target=storage===undefined?(typeof window==='undefined'?null:window.localStorage):storage
 return parseSpatialPreferences(JSON.parse(target?.getItem(SPATIAL_NAV_KEY)||'null'))}
 catch{return {...DEFAULT_SPATIAL}}
}
export function saveSpatialPreferences(value:SpatialPreferences):SpatialPreferences{
 const next=parseSpatialPreferences(value)
 try{if(typeof window!=='undefined')window.localStorage.setItem(SPATIAL_NAV_KEY,JSON.stringify(next))}catch{}
 return next
}
export function cycleSpatialMode(mode:SpatialMode):SpatialMode{
 return mode==='expanded'?'compact':mode==='compact'?'hidden':'expanded'
}
export function effectiveSpatialMode(value:SpatialPreferences,narrow:boolean):SpatialMode{
 return narrow&&(value.position==='left'||value.position==='right')&&value.mode==='expanded'?'compact':value.mode
}
/** HP: rel kiri/kanan memakan lebar layar dan memeras konten, jadi ditampilkan sebagai bilah bawah
 * (ikon). Preferensi tersimpan tidak diubah; laptop/tablet tetap memakai posisi pilihan. */
export function effectiveSpatialPreferences(value:SpatialPreferences,phone:boolean):SpatialPreferences{
 return phone&&(value.position==='left'||value.position==='right')?{...value,position:'bottom',mode:value.mode==='hidden'?'hidden':'compact'}:value
}
