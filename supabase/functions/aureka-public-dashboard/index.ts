import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.57.0'
import {readIndicatorResultDataset,type PublicInmSourceRecord} from '../aureka-inm-calculate/quality-result-dataset.ts'
import {calculateIndicatorResultsForProfiles} from '../aureka-inm-calculate/quality-results-engine.ts'
import {publicAggregate,publicInm,closedCandidatePeriods} from './public-feed.ts'

const headers={'Access-Control-Allow-Origin':'https://feriprasetio.github.io','Access-Control-Allow-Headers':'apikey,authorization,x-client-info,content-type','Access-Control-Allow-Methods':'GET, OPTIONS','Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}
const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers})
type Feed={inm:ReturnType<typeof publicInm>|null;safety:ReturnType<typeof publicAggregate>;risk:ReturnType<typeof publicAggregate>;read_at:string;unavailable:string[]}
let cached:{feed:Feed;expires:number}|null=null
let inFlight:Promise<Feed>|null=null
async function readFeed():Promise<Feed>{
 const url=Deno.env.get('SUPABASE_URL'),secret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
 if(!url||!secret)throw Error('configuration')
 // Dedicated server-only client; never use request identity or parameters to select source data.
 const service=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}})
 const signal=AbortSignal.timeout(24_000)
 const unavailable:string[]=[]
 const feed:Feed={inm:null,safety:null,risk:null,read_at:new Date().toISOString(),unavailable}
 const aggregate=async()=>{
  try{
   const {data,error}=await service.rpc('aureka_live_dashboard_aggregates').abortSignal(signal)
   if(error||!data)throw Error('aggregate')
   feed.safety=publicAggregate(data.safety,'safety')
   feed.risk=publicAggregate(data.risk,'risk')
  }catch{unavailable.push('safety','risk')}
 }
 const inm=async()=>{
  try{
   const {data:periods,error}=await service.rpc('aureka_live_dashboard_periods').abortSignal(signal)
   if(error)throw Error('periods')
   const candidates=closedCandidatePeriods(periods,new Date())
   const resultsByYear=new Map<number,ReturnType<typeof calculateIndicatorResultsForProfiles>>()
   for(const period of candidates){
    if(signal.aborted)throw Error('deadline')
    const year=Number(period.slice(0,4)),month=Number(period.slice(5))
    if(!resultsByYear.has(year)){
     const scope=async()=>{
      const {data,error}=await service.rpc('aureka_live_dashboard_inm_scope',{p_year:year}).abortSignal(signal)
      if(error||typeof data?.fingerprint!=='string'||data.profiles!==13||!Array.isArray(data.profile_rows)||data.profile_rows.length!==13||!Number.isSafeInteger(data.records)||data.records<0||data.records>100000)throw Error('scope')
      return data
     }
     const before=await scope()
     const dataset=await readIndicatorResultDataset(null,year,null,signal,true,'validated',undefined,async()=>{
      const rows:PublicInmSourceRecord[]=[]
      const seen=new Set<string>()
      for(let offset=0;offset<before.records;offset+=400){
       if(signal.aborted)throw Error('deadline')
       const limit=Math.min(400,before.records-offset)
       const {data,error}=await service.rpc('aureka_live_dashboard_inm_page',{p_year:year,p_offset:offset,p_limit:limit}).abortSignal(signal)
       if(error||!Array.isArray(data)||data.length!==limit)throw Error('page')
       for(const row of data){
        if(!row||typeof row.id!=='string'||seen.has(row.id)||row.status!=='validated'||!Array.isArray(row.review_rows))throw Error('invalid source page')
        seen.add(row.id);rows.push(row)
       }
      }
      return {profiles:before.profile_rows,rows}
     })
     if(dataset.profiles.length!==before.profiles||dataset.rows.length!==before.records)throw Error('coverage')
     const results=calculateIndicatorResultsForProfiles(dataset.profiles,dataset.rows,year,false)
     const after=await scope()
     if(before.fingerprint!==after.fingerprint)throw Error('source changed')
     resultsByYear.set(year,results)
    }
    try{feed.inm=publicInm(resultsByYear.get(year)!,year,month);break}catch{continue}
   }
  }catch{unavailable.push('inm')}
 }
 await Promise.all([aggregate(),inm()])
 if(unavailable.length===3)throw Error('sources unavailable')
 return feed
}
async function load(){
 if(cached&&Date.now()<cached.expires)return cached.feed
 if(inFlight)return inFlight
 inFlight=readFeed().then(feed=>{cached={feed,expires:Date.now()+(feed.unavailable.length?15_000:60_000)};return feed}).finally(()=>{inFlight=null})
 return inFlight
}
Deno.serve(async(req:Request)=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers})
 if(req.method!=='GET'||new URL(req.url).search)return reply(400,{error:'Permintaan tidak tersedia.'})
 try{return reply(200,await load())}catch{return reply(503,{error:'Sumber data publik belum tersedia.'})}
})
