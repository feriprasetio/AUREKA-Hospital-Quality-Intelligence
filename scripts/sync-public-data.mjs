import {createClient} from '@supabase/supabase-js'
import {syncPublicSources} from '../lib/aureka/public-sync-client.ts'

const required=['AUREKA_PUBLIC_SYNC_EMAIL','AUREKA_PUBLIC_SYNC_PASSWORD','AUREKA_PUBLIC_SYNC_ACTOR_ID','AUREKA_PUBLIC_SYNC_PUBLISHABLE_KEY']
if(required.some(key=>!process.env[key])) {
 console.error('Public sync configuration incomplete. No source accessed.')
 process.exitCode=1
} else {
 const actor=process.env.AUREKA_PUBLIC_SYNC_ACTOR_ID
 const client=createClient('https://ktukmjscopggkzrkgnzp.supabase.co',process.env.AUREKA_PUBLIC_SYNC_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}})
 const signal=AbortSignal.timeout(12*60*1000)
 try{
  const {data,error}=await client.auth.signInWithPassword({email:process.env.AUREKA_PUBLIC_SYNC_EMAIL,password:process.env.AUREKA_PUBLIC_SYNC_PASSWORD})
  if(error||data.user?.id!==actor||!data.session)throw new Error('identity')
  const results=await syncPublicSources(client,signal)
  // Only enum status and period; no payloads, identities, server errors or tokens.
  for(const result of results) console.log(result.domain+': '+(result.period??'no-period')+' '+result.status)
  if(results.some(r=>r.status==='error'||r.status==='unavailable'))process.exitCode=1
 }catch{
  console.error('Public sync failed: check automation account, backend and source availability.')
  process.exitCode=1
 }finally{
  try{await client.auth.signOut({scope:'local'})}catch{}
 }
}
