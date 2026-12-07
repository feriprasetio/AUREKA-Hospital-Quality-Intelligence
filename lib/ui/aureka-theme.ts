export const THEME_KEY = 'aureka-theme'
export const THEME_EVENT = 'aureka-theme-change'
export const AUREKA_THEMES = ['porcelain','warm-silk','velvet-onyx'] as const
export type AurekaTheme = typeof AUREKA_THEMES[number]
export const DEFAULT_THEME: AurekaTheme = 'porcelain'
export function parseAurekaTheme(value: unknown): AurekaTheme | null {
  return typeof value === 'string' && (AUREKA_THEMES as readonly string[]).includes(value) ? value as AurekaTheme : null
}
export function readAurekaTheme(storage: Pick<Storage,'getItem'> | null): AurekaTheme {
  try {
    const value=storage?.getItem(THEME_KEY)
    const theme=parseAurekaTheme(value)
    if(theme)return theme
    return (!value || value==='solid') && storage?.getItem('aureka-mode')==='gelap'?'velvet-onyx':DEFAULT_THEME
  } catch{return DEFAULT_THEME}
}
export function modeForTheme(theme:AurekaTheme):'terang'|'gelap'{return theme==='velvet-onyx'?'gelap':'terang'}
export function applyAurekaTheme(theme:unknown,root:Pick<HTMLElement,'dataset'>):AurekaTheme{
  const value=parseAurekaTheme(theme)??DEFAULT_THEME
  root.dataset.theme=value
  root.dataset.mode=modeForTheme(value)
  return value
}
// Pre-paint script; no React or storage write required.
export const THEME_BOOTSTRAP = `(function(){var t='porcelain';try{var v=localStorage.getItem('aureka-theme');if(v==='porcelain'||v==='warm-silk'||v==='velvet-onyx')t=v;else if((!v||v==='solid')&&localStorage.getItem('aureka-mode')==='gelap')t='velvet-onyx'}catch(e){}var d=document.documentElement.dataset;d.theme=t;d.mode=t==='velvet-onyx'?'gelap':'terang'})();`
