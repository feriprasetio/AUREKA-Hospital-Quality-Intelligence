import type { Metadata, Viewport } from 'next'
import { Plus_Jakarta_Sans, IBM_Plex_Mono } from 'next/font/google'
import './aureka-global.css'
/* Dashboard mutu & keselamatan pasien — sheet konsolidasi; sengaja diimpor terakhir agar menang kaskade atas aturan ad* legacy. */
import './aureka-dashboard.css'
import UpdateNotifier from '@/components/layout/UpdateNotifier'
import MobileThemeColor from '@/components/layout/MobileThemeColor'
import { THEME_BOOTSTRAP } from '@/lib/ui/aureka-theme'

const jakarta = Plus_Jakarta_Sans({ subsets: ['latin'], weight: ['400', '500', '600', '700', '800'], display: 'swap', variable: '--font-aureka' })

const mono = IBM_Plex_Mono({ subsets: ['latin'], weight: ['400', '500', '600'], display: 'swap', variable: '--font-aureka-mono' })

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || ''
// Penanda versi build (ditulis ke <meta name="aureka-build">) untuk pemberitahuan versi baru.
const BUILD_ID = (process.env.GITHUB_SHA || '').slice(0, 12) || String(Date.now())

export const metadata: Metadata = {
  title: 'AUREKA: Hospital Quality Intelligence',
  description: 'AUREKA Hospital Quality Intelligence Platform',
  // Bisa dipasang di HP/PC seperti aplikasi ("Tambah ke layar utama").
  manifest: BASE_PATH + '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'AUREKA', statusBarStyle: 'default' },
  other: { 'aureka-build': BUILD_ID },
}

export const viewport: Viewport = {
  // Pertahankan pinch-to-zoom untuk aksesibilitas; input ponsel sebaiknya berukuran minimal 16px.
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#eef1f5' },
    { media: '(prefers-color-scheme: dark)', color: '#0a0d13' },
  ],
}

// Apply validated local appearance values before first paint; hydration sees the same root attributes.
const APPEARANCE_BOOTSTRAP = `(function(){try{
  var keys={textSize:['xs','s','m','l'],density:['compact','comfortable','spacious'],surface:['canvas','soft'],material:['solid','acrylic','aurora'],contrast:['standard','high'],dividers:['subtle','none'],tableDensity:['compact','regular','relaxed'],header:['minimal','standard'],readingWidth:['fluid','focused'],motion:['on','off']};
  var defaults={textSize:'m',density:'comfortable',surface:'canvas',material:'acrylic',contrast:'standard',dividers:'subtle',tableDensity:'regular',header:'minimal',readingWidth:'fluid',motion:'on'};
  var raw=localStorage.getItem('aureka:appearance:v2'),saved=raw?JSON.parse(raw):{};if(!saved||typeof saved!=='object'||Array.isArray(saved))saved={};
  if(!raw){var old=localStorage.getItem('aureka-text-size');if(old==='besar'||old==='sangat-besar')saved.textSize='l';if(localStorage.getItem('aureka-motion')==='off')saved.motion='off'}
  var names={textSize:'text-size',density:'density',surface:'surface',material:'material',contrast:'contrast',dividers:'dividers',tableDensity:'table-density',header:'header',readingWidth:'reading-width',motion:'motion'};
  for(var key in keys){var value=saved[key],allowed=keys[key];var valid=typeof value==='string'&&allowed.indexOf(value)>-1?value:defaults[key];document.documentElement.setAttribute('data-aureka-'+names[key],valid);if(key==='motion')document.documentElement.setAttribute('data-motion',valid)}
}catch(e){document.documentElement.setAttribute('data-aureka-material','acrylic');document.documentElement.setAttribute('data-aureka-surface','canvas');document.documentElement.setAttribute('data-aureka-text-size','m')}})();`

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id" data-skin="arktik" data-theme="alkadrie" data-appearance="system" data-mode="terang" data-aureka-material="acrylic" className={jakarta.variable+' '+mono.variable} suppressHydrationWarning>
      <head>
        {/* Setelah deploy, halaman lama di cache bisa merujuk CSS/JS yang sudah dihapus → muat ulang sekali dengan versi terbaru. */}
        <script dangerouslySetInnerHTML={{ __html: '(function(){var K=\'aureka-stale-reload\';function fresh(){try{if(sessionStorage.getItem(K))return;sessionStorage.setItem(K,\'1\')}catch(e){}var u=new URL(location.href);u.searchParams.set(\'v\',Date.now().toString(36));location.replace(u.toString())}window.addEventListener(\'error\',function(e){var t=e.target;if(t&&(t.tagName===\'LINK\'||t.tagName===\'SCRIPT\')&&/\\/_next\\//.test(t.href||t.src||\'\'))fresh()},true);window.addEventListener(\'unhandledrejection\',function(e){var r=e.reason;if(r&&(/ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Loading CSS chunk/i.test(String(r&&r.name)+\' \'+String(r&&r.message))))fresh()});window.addEventListener(\'load\',function(){var bad=[].some.call(document.querySelectorAll(\'link[rel=stylesheet][href*="/_next/"]\'),function(l){return !l.sheet});if(bad){fresh();return}try{sessionStorage.removeItem(K)}catch(e){}var u=new URL(location.href);if(u.searchParams.has(\'v\')){u.searchParams.delete(\'v\');history.replaceState(history.state,\'\',u.toString())}})})();' }} />
        <script dangerouslySetInnerHTML={{ __html: APPEARANCE_BOOTSTRAP }} />
        {/* Tema Arktik: mode "terang" atau "gelap"; pilihan disimpan per perangkat. */}
        <script dangerouslySetInnerHTML={{ __html: "try{for(var i=0;i<localStorage.length;i++){if(/^sb-.+-auth-token$/.test(localStorage.key(i)||\'\')){document.documentElement.setAttribute(\'data-ak-booting\',\'1\');setTimeout(function(){document.documentElement.removeAttribute(\'data-ak-booting\')},6000);break}}}catch(e){}try{if(!localStorage.getItem(\'aureka:appearance:v2\')){var ts=localStorage.getItem(\'aureka-text-size\');if(ts===\'besar\'||ts===\'sangat-besar\')document.documentElement.setAttribute(\'data-text-size\',ts);if(localStorage.getItem(\'aureka-motion\')===\'off\')document.documentElement.setAttribute(\'data-motion\',\'off\')}}catch(e){}window.addEventListener(\'error\',function(e){var t=String((e&&e.message)||\'\')+String(e&&e.error&&e.error.name||\'\');if(/ChunkLoadError|Loading chunk|Failed to load chunk/i.test(t)){try{if(!sessionStorage.getItem(\'aureka-chunk-reload\')){sessionStorage.setItem(\'aureka-chunk-reload\',\'1\');location.reload()}}catch(x){}}});window.addEventListener(\'load\',function(){setTimeout(function(){try{sessionStorage.removeItem(\'aureka-chunk-reload\')}catch(x){}},10000)});" }} />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP }} />
      </head>
      <body>{children}<MobileThemeColor /><UpdateNotifier /></body>
    </html>
  )
}
