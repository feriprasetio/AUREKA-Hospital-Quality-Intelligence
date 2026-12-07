import { loadEdgeSpmRollup } from '../_shared/quality-wasm.ts'
import { readBoundedJsonObject } from './bounded-json.ts'
import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.57.0'
import {buildSpmVisitSource,hydrateSpmSource} from './spm-shared-source.ts'
import type {IndicatorProfileForResults,ResultRecord} from './quality-results-engine.ts'
const headers={'Access-Control-Allow-Origin':'https://feriprasetio.github.io','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store','Content-Type':'application/json'}
const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers})
Deno.serve(async(req:Request)=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers})
 if(req.method!=='POST')return reply(405,{error:'Metode tidak tersedia.'})
 const auth=req.headers.get('Authorization')||''
 if(!/^Bearer\s+\S+$/i.test(auth))return reply(401,{error:'Autentikasi diperlukan.'})
 try{
 const url=Deno.env.get('SUPABASE_URL')!,anon=Deno.env.get('SUPABASE_ANON_KEY')!,secret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
 if(!url||!anon||!secret)return reply(503,{error:'Konfigurasi sumber belum tersedia.'})
 const caller=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}})
 const {data:{user},error:authError}=await caller.auth.getUser(auth.replace(/^Bearer\s+/i,''))
 if(authError||!user)return reply(401,{error:'Sesi tidak valid.'})
 const parsed=await readBoundedJsonObject(req,4096)
 if(!parsed.ok)return reply(parsed.status,{error:parsed.status===413?'Permintaan terlalu besar.':'Format permintaan tidak valid.'})
 const {year}=parsed.value
 if(typeof year!=='number'||!Number.isInteger(year)||year<1900||year>2200)return reply(400,{error:'Tahun tidak valid.'})
 const {data:allowed,error:gateError}=await caller.rpc('aureka_spm_shared_source_access',{p_year:year})
 if(gateError||allowed!==true)return reply(403,{error:'Cakupan atau definisi sumber SPM belum disahkan.'})
 const server=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}})
 const args={p_year:year,p_actor:user.id}
 const manifest=async()=>{
 const {data,error}=await server.rpc('aureka_spm_shared_source_manifest',args)
 if(error||data?.year!==year||!Array.isArray(data?.profiles)||data.profiles.length!==11||!Number.isSafeInteger(data.records)||data.records<0||data.records>100000||!Array.isArray(data.falls)||data.falls.length!==12||!/^[a-f0-9]{64}$/.test(data.fingerprint))throw new Error('manifest')
 return data as {year:number;profiles:IndicatorProfileForResults[];records:number;fingerprint:string;falls:unknown[]}
 }
 const before=await manifest()
 const rows:ResultRecord[]=[];const reviews:any[]=[];const seen=new Set<string>()
 for(let offset=0;offset<before.records;offset+=400){
  if(req.signal.aborted)throw new Error('aborted')
  const limit=Math.min(400,before.records-offset)
  const {data,error}=await server.rpc('aureka_spm_shared_source_page',{...args,p_offset:offset,p_limit:limit})
  if(error||!Array.isArray(data?.rows)||data.rows.length!==limit||!Array.isArray(data.reviews))throw new Error('page')
  for(const row of data.rows){if(typeof row.id!=='string'||seen.has(row.id))throw new Error('duplicate');seen.add(row.id);rows.push(row)}
  reviews.push(...data.reviews)
 }
 const after=await manifest()
 if(before.fingerprint!==after.fingerprint||rows.length!==before.records)return reply(409,{error:'Data sumber berubah, muat ulang.'})
 const rollup=Deno.env.get('AUREKA_EDGE_QUALITY_WASM')==='1'?await loadEdgeSpmRollup():undefined
 const visite=buildSpmVisitSource(before.profiles,hydrateSpmSource(before.profiles,rows,reviews),year,rollup)
 // Response contains only authorized monthly hospital aggregates; never profiles, row IDs or review payload.
 return reply(200,{year,basis:'shared_quality_results_v1',source_statuses:['ready','validated'],record_count:rows.length,profile_count:11,visite,falls:after.falls})
 }catch(_e){return reply(422,{error:'Sumber SPM belum dapat dihitung secara konsisten.'})}
})
