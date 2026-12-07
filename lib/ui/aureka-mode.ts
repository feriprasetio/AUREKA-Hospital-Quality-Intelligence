'use client'
import { useSyncExternalStore } from 'react'
import { THEME_KEY, MODE_KEY, THEME_EVENT, DEFAULT_THEME, DEFAULT_APPEARANCE, parseAurekaTheme, parseAurekaAppearance, readAurekaTheme, readAurekaAppearance, applyAurekaTheme, type AurekaTheme, type AurekaAppearance, type AurekaMode } from './aureka-theme'
const media=()=>window.matchMedia('(prefers-color-scheme: dark)')
function currentTheme():AurekaTheme {
  return typeof document==='undefined'?DEFAULT_THEME:parseAurekaTheme(document.documentElement.dataset.theme)??DEFAULT_THEME
}
function currentAppearance():AurekaAppearance {
  return typeof document==='undefined'?DEFAULT_APPEARANCE:parseAurekaAppearance(document.documentElement.dataset.appearance)??DEFAULT_APPEARANCE
}
function currentMode():AurekaMode {
  return typeof document!=='undefined'&&document.documentElement.dataset.mode==='gelap'?'gelap':'terang'
}
function subscribe(callback:()=>void){
  const query=media()
  const sync=()=>{try{applyAurekaTheme(readAurekaTheme(window.localStorage),document.documentElement,readAurekaAppearance(window.localStorage),query.matches)}catch{/* keep current choice */}callback()}
  const onStorage=(event:StorageEvent)=>{if(event.key===THEME_KEY||event.key===MODE_KEY||event.key==='aureka-mode'||event.key===null)sync()}
  const onMedia=()=>{if(currentAppearance()==='system'){applyAurekaTheme(currentTheme(),document.documentElement,'system',query.matches);callback()}}
  window.addEventListener(THEME_EVENT,callback)
  window.addEventListener('storage',onStorage)
  window.addEventListener('pageshow',sync)
  query.addEventListener('change',onMedia)
  return ()=>{window.removeEventListener(THEME_EVENT,callback);window.removeEventListener('storage',onStorage);window.removeEventListener('pageshow',sync);query.removeEventListener('change',onMedia)}
}
export function useAurekaTheme(){return useSyncExternalStore(subscribe,currentTheme,()=>DEFAULT_THEME)}
export function useAurekaAppearance(){return useSyncExternalStore(subscribe,currentAppearance,()=>DEFAULT_APPEARANCE)}
export function useAurekaMode():AurekaMode{return useSyncExternalStore(subscribe,currentMode,()=>'terang')}
function save(theme:AurekaTheme,appearance:AurekaAppearance){
  const value=applyAurekaTheme(theme,document.documentElement,appearance,media().matches)
  try{localStorage.setItem(THEME_KEY,value);localStorage.setItem(MODE_KEY,appearance);localStorage.setItem('aureka-mode',currentMode())}catch{/* session selection still works */}
  window.dispatchEvent(new Event(THEME_EVENT))
  window.dispatchEvent(new Event('aureka-mode-change'))
}
export function setAurekaTheme(theme:AurekaTheme){save(theme,currentAppearance())}
export function setAurekaAppearance(appearance:AurekaAppearance){save(currentTheme(),appearance)}
export function setAurekaMode(mode:AurekaMode){setAurekaAppearance(mode)}
