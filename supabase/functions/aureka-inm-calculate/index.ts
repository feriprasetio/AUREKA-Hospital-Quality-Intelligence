import { loadEdgeObservationSum } from '../_shared/quality-wasm.ts'
import { readBoundedJsonObject } from './bounded-json.ts'
import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.57.0'
import {readIndicatorResultDataset} from './quality-result-dataset.ts'
import {calculateIndicatorResultsForProfiles} from './quality-results-engine.ts'
import {buildPublicInm} from './public-publication-engine.ts'
const headers={'Access-Control-Allow-Origin':'https://feriprasetio.github.io','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store','Content-Type':'application/json'}
const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers})
Deno.serve(async(req:Request)=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers})
 if(req.method!=='POST')return reply(405,{error:'Metode tidak tersedia.'})
 const auth=req.headers.get('Authorization')||''
 if(!/^Bearer\s+\S+$/i.test(auth))return reply(401,{error:'Autentikasi diperlukan.'})
 try{
  const url=Deno.env.get('SUPABASE_URL')!,anon=Deno.env.get('SUPABASE_ANON_KEY')!,secret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  if(!url||!anon||!secret)return reply(503,{error:'Konfigurasi kalkulasi server belum tersedia.'})
  const userClient=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}})
  const {data:{user},error:authError}=await userClient.auth.getUser(auth.replace(/^Bearer\s+/i,''))
  if(authError||!user)return reply(401,{error:'Sesi tidak valid.'})
  const parsed=await readBoundedJsonObject(req,4096)
  if(!parsed.ok)return reply(parsed.status,{error:parsed.status===413?'Permintaan terlalu besar.':'Format permintaan tidak valid.'})
  const {year,month}=parsed.value
  if(typeof year!=='number'||!Number.isInteger(year)||year<2000||year>2099||typeof month!=='number'||!Number.isInteger(month)||month<1||month>12)return reply(400,{error:'Periode INM tidak valid.'})
  const scope=async()=>{
   const {data,error}=await userClient.rpc('aureka_inm_server_scope',{p_year:year})
   if(error||typeof data?.fingerprint!=='string'||!Number.isSafeInteger(data?.profiles)||!Number.isSafeInteger(data?.records))throw new Error('scope')
   return data as {fingerprint:string;profiles:number;records:number}
  }
  const before=await scope()
  const dataset=await readIndicatorResultDataset(userClient,year,null,req.signal,true)
  if(dataset.profiles.length!==before.profiles||dataset.rows.length!==before.records)return reply(409,{error:'Cakupan data sumber tidak lengkap. Hubungi pengelola mutu.'})
  const sum=Deno.env.get('AUREKA_EDGE_QUALITY_WASM')==='1'?await loadEdgeObservationSum():undefined
  const payload=buildPublicInm(calculateIndicatorResultsForProfiles(dataset.profiles,dataset.rows,year,false,sum),year,month)
  const after=await scope()
  if(before.fingerprint!==after.fingerprint)return reply(409,{error:'Data sumber berubah. Muat ulang pratinjau.'})
  const service=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}})
  const period=String(year)+'-'+String(month).padStart(2,'0')
  const {data,error}=await service.rpc('aureka_register_inm_server_attestation',{p_actor:user.id,p_period:period,p_payload:payload,p_fingerprint:after.fingerprint})
  if(error||data!==true)return reply(409,{error:'Bukti sumber server belum dapat disimpan. Muat ulang.'})
  return reply(200,{period,payload,engine:'shared_quality_results_v1'})
 }catch(_error){return reply(422,{error:'Hasil INM tervalidasi belum tersedia, sumber berubah, atau akses tidak memadai.'})}
})
