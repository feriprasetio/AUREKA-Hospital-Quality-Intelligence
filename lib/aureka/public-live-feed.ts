import {AUREKA_SUPABASE_URL,AUREKA_SUPABASE_PUBLISHABLE_KEY} from './supabase'
import {createExpiringRequestCache} from './expiring-request-cache'
import {readWithDeadline} from '../ui/read-deadline'
export type PublicIndicator={code?:string;title?:string;actual?:number|null;target?:number|null;unit?:string;operator?:string;period?:string;numerator?:number|null;denominator?:number|null;status?:string;definition?:string;source?:string;trend?:Array<{period:string;actual:number|null;target:number|null}>}
export type PublicAggregate={label?:string;category?:string;period?:string;count?:number;total?:number;closed?:number}
export type PublicDomain={period:string;payload:{indicators?:PublicIndicator[];classifications?:PublicAggregate[];monthly?:PublicAggregate[];actions?:PublicAggregate[];levels?:PublicAggregate[];controls?:PublicAggregate[]}}
export type LivePublicFeed={inm:PublicDomain|null;safety:PublicDomain|null;risk:PublicDomain|null;read_at:string;unavailable:string[]}
const domains=['inm','safety','risk'] as const
export const publicFeedRequest=createExpiringRequestCache(async():Promise<LivePublicFeed>=>{
 const response=await readWithDeadline(signal=>fetch(AUREKA_SUPABASE_URL+'/functions/v1/aureka-public-dashboard',{method:'GET',headers:{apikey:AUREKA_SUPABASE_PUBLISHABLE_KEY},credentials:'omit',signal}),undefined,30_000)
 if(!response.ok)throw Error('Layanan data publik belum tersedia.')
 const data=await response.json()
 if(!data||typeof data.read_at!=='string'||!Array.isArray(data.unavailable)||!domains.every(d=>data[d]===null||(data[d]&&typeof data[d].period==='string'&&data[d].payload&&typeof data[d].payload==='object')))throw Error('Kontrak sumber publik tidak valid.')
 return {inm:data.inm,safety:data.safety,risk:data.risk,read_at:data.read_at,unavailable:data.unavailable.filter((d:unknown)=>domains.includes(d as typeof domains[number]))}
},60_000)
