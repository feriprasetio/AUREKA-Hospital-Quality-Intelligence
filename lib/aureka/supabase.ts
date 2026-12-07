import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { invalidateIndicatorResultDatasetCache } from './browser-indicator-result-cache'

// Satu instance Supabase untuk seluruh aplikasi. Beberapa instance dengan
// storage sesi yang sama dapat saling berebut refresh token
// ("Multiple GoTrueClient instances") sehingga sesi login tidak sinkron.
export const AUREKA_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://ktukmjscopggkzrkgnzp.supabase.co'
export const AUREKA_SUPABASE_PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_6NWrr2xGApSApIjQ0irtvA_U05ZQlFX'

// Bila token akses kedaluwarsa (mis. tab/HP baru bangun dari latar belakang),
// perbarui sesi sekali lalu ulangi permintaan data, alih-alih langsung gagal.
let refreshing: Promise<string | null> | null = null
const refreshAccessToken = (): Promise<string | null> => {
  if (!refreshing) {
    refreshing = aurekaSupabase.auth.refreshSession()
      .then(({ data }) => data.session?.access_token ?? null)
      .catch(() => null)
      .finally(() => { setTimeout(() => { refreshing = null }, 0) })
  }
  return refreshing
}
const fetchWithSessionRetry: typeof fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  // Fetch consumes Request bodies; clone before the first attempt so a 401 can
  // be replayed safely, including POST/PATCH requests with JSON payloads.
  const retryInput = input instanceof Request ? input.clone() : input
  const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase()
  const profile = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined)).get('Content-Profile')
  const qualityWrite = !['GET','HEAD','OPTIONS'].includes(method) && /\/rest\/v1\//.test(url) &&
    (profile === 'aureka_quality' || /\/rpc\/(?:aureka_superadmin_(?![^/?]*preview)|aureka_pmkp_mass_validation|save_quality_|archive_quality_|unified_spm_import|quality_reconciliation_(?!list|preview))/i.test(url))
  const track = (response:Response) => {
    if(response.ok && qualityWrite) invalidateIndicatorResultDatasetCache()
    return response
  }
  const response = track(await fetch(input, init))
  if (response.status !== 401 || /\/auth\/v1\//.test(url)) return response
  const body = await response.clone().text().catch(() => '')
  if (!/jwt expired|PGRST301|PGRST303|invalid jwt|token is expired/i.test(body)) return response
  // A ReadableStream passed via init cannot be replayed safely after consumption.
  if (init?.body instanceof ReadableStream) return response
  const token = await refreshAccessToken()
  if (!token) return response
  const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined))
  headers.set('Authorization', 'Bearer ' + token)
  return track(await fetch(retryInput, { ...init, headers }))
}

export const aurekaSupabase: SupabaseClient = createClient(AUREKA_SUPABASE_URL, AUREKA_SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  global: { fetch: fetchWithSessionRetry },
})

// Never retain datasets through a sign-out or a changed access token.
if(typeof window!=='undefined') {
  let lastToken:string|null=null
  aurekaSupabase.auth.onAuthStateChange((_event,session)=>{
    const token=session?.access_token??null
    if(token!==lastToken) invalidateIndicatorResultDatasetCache()
    lastToken=token
  })
}
