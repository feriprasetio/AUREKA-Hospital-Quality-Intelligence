import { aurekaSupabase } from '@/lib/aureka/supabase'
import {loadPublicInmFrom,loadPublicAggregateFrom} from './public-publication-reader.ts'
export const loadPublicInm=(year:number,month:number,signal:AbortSignal)=>loadPublicInmFrom(aurekaSupabase,year,month,signal)
export const loadPublicAggregate=(domain:'safety'|'risk',year:number,signal?:AbortSignal)=>loadPublicAggregateFrom(aurekaSupabase,domain,year,signal)
