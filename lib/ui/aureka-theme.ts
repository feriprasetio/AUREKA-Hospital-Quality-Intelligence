export const THEME_KEY = 'aureka-theme'
export const MODE_KEY = 'aureka-mode-preference'
export const THEME_EVENT = 'aureka-theme-change'
export const AUREKA_THEMES = ['alkadrie','minimalis','modern'] as const
export const AUREKA_APPEARANCES = ['terang','gelap','system'] as const
export type AurekaTheme = typeof AUREKA_THEMES[number]
export type AurekaAppearance = typeof AUREKA_APPEARANCES[number]
export type AurekaMode = Exclude<AurekaAppearance,'system'>
export const DEFAULT_THEME: AurekaTheme = 'alkadrie'
export const DEFAULT_APPEARANCE: AurekaAppearance = 'system'
const LEGACY_THEMES: Record<string,AurekaTheme> = {porcelain:'alkadrie','warm-silk':'minimalis','velvet-onyx':'modern'}
export function parseAurekaTheme(value: unknown): AurekaTheme | null {
  return typeof value === 'string' && (AUREKA_THEMES as readonly string[]).includes(value) ? value as AurekaTheme : null
}
export function parseAurekaAppearance(value: unknown): AurekaAppearance | null {
  return typeof value === 'string' && (AUREKA_APPEARANCES as readonly string[]).includes(value) ? value as AurekaAppearance : null
}
export function readAurekaTheme(storage: Pick<Storage,'getItem'> | null): AurekaTheme {
  try {
    const raw=storage?.getItem(THEME_KEY)
    return parseAurekaTheme(raw) ?? (raw && Object.hasOwn(LEGACY_THEMES,raw) ? LEGACY_THEMES[raw] : DEFAULT_THEME)
  } catch { return DEFAULT_THEME }
}
export function readAurekaAppearance(storage: Pick<Storage,'getItem'> | null): AurekaAppearance {
  try {
    const saved=parseAurekaAppearance(storage?.getItem(MODE_KEY))
    if(saved)return saved
    const raw=storage?.getItem(THEME_KEY)
    if(raw==='velvet-onyx')return 'gelap'
    if(raw==='porcelain'||raw==='warm-silk')return 'terang'
    const legacy=storage?.getItem('aureka-mode')
    return legacy==='terang'||legacy==='gelap'?legacy:DEFAULT_APPEARANCE
  } catch { return DEFAULT_APPEARANCE }
}
export function modeForTheme(_theme:AurekaTheme, appearance:AurekaAppearance=DEFAULT_APPEARANCE, systemDark=false):AurekaMode {
  return appearance==='system'?(systemDark?'gelap':'terang'):appearance
}
export function applyAurekaTheme(theme:unknown,root:Pick<HTMLElement,'dataset'>,appearance:unknown=root.dataset.appearance,systemDark=false):AurekaTheme {
  const value=parseAurekaTheme(theme)??DEFAULT_THEME
  const preference=parseAurekaAppearance(appearance)??DEFAULT_APPEARANCE
  root.dataset.theme=value
  root.dataset.appearance=preference
  root.dataset.mode=modeForTheme(value,preference,systemDark)
  return value
}
// Keep the pre-paint and runtime migration rules equivalent; covered by regression tests.
export const THEME_BOOTSTRAP = `(function(){var t='alkadrie',p='system',dark=false;try{var v=localStorage.getItem('aureka-theme'),m=localStorage.getItem('aureka-mode-preference'),old=localStorage.getItem('aureka-mode');if(v==='alkadrie'||v==='minimalis'||v==='modern')t=v;else if(v==='warm-silk')t='minimalis';else if(v==='velvet-onyx')t='modern';if(m==='terang'||m==='gelap'||m==='system')p=m;else if(v==='velvet-onyx')p='gelap';else if(v==='porcelain'||v==='warm-silk')p='terang';else if(old==='terang'||old==='gelap')p=old}catch(e){}try{dark=matchMedia('(prefers-color-scheme: dark)').matches}catch(e){}var d=document.documentElement.dataset;d.theme=t;d.appearance=p;d.mode=p==='system'?(dark?'gelap':'terang'):p})();`
