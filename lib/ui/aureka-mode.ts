'use client'
import { useSyncExternalStore } from 'react'
import { THEME_KEY, THEME_EVENT, DEFAULT_THEME, parseAurekaTheme, readAurekaTheme, applyAurekaTheme, modeForTheme, type AurekaTheme } from './aureka-theme'
type AurekaMode = 'terang' | 'gelap'
function currentTheme():AurekaTheme {
  return typeof document==='undefined'?DEFAULT_THEME:parseAurekaTheme(document.documentElement.dataset.theme)??DEFAULT_THEME
}
function subscribe(callback:()=>void){
  const sync=()=>{try{applyAurekaTheme(readAurekaTheme(window.localStorage),document.documentElement)}catch{/* keep current choice */}callback()}
  const onStorage=(event:StorageEvent)=>{if(event.key===THEME_KEY||event.key===null)sync()}
  window.addEventListener(THEME_EVENT,callback)
  window.addEventListener('storage',onStorage)
  window.addEventListener('pageshow',sync)
  return ()=>{window.removeEventListener(THEME_EVENT,callback);window.removeEventListener('storage',onStorage);window.removeEventListener('pageshow',sync)}
}
export function useAurekaTheme(){return useSyncExternalStore(subscribe,currentTheme,()=>DEFAULT_THEME)}
export function setAurekaTheme(theme:AurekaTheme){
  const value=applyAurekaTheme(theme,document.documentElement)
  try{localStorage.setItem(THEME_KEY,value);localStorage.setItem('aureka-mode',modeForTheme(value))}catch{/* session selection still works */}
  window.dispatchEvent(new Event(THEME_EVENT))
  window.dispatchEvent(new Event('aureka-mode-change'))
}
export function useAurekaMode():AurekaMode{return modeForTheme(useAurekaTheme())}
export function setAurekaMode(mode:AurekaMode){
  const current=currentTheme()
  setAurekaTheme(mode==='gelap'?'velvet-onyx':current==='warm-silk'?'warm-silk':'porcelain')
}
