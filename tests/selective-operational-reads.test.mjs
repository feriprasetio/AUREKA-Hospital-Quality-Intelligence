import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('dashboard opts out of unused expensive episode integrity scan; legacy route stays intact',()=>{
 const source=read('components/workspace/ActionableDashboard.tsx')
 const migration=read('supabase/migrations/20261209223105_selective_operational_reads.sql')
 assert.match(source,/aureka_operational_signals_scoped/)
 assert.match(source,/p_include_episode:false/)
 assert.match(source,/r.error.code==='PGRST202'\|\|r.error.code==='42883'/)
 assert.match(migration,/if p_include_episode is true then[\s\S]*with src as materialized[\s\S]*into v_episode;\s*end if;/)
 assert.match(migration,/\$function\$;\s*revoke all/)
 assert.match(migration,/auth.uid\(\) is null/)
 assert.match(migration,/password_rotation_complete/)
 assert.match(migration,/revoke all on function public.aureka_operational_signals_scoped\(integer,bigint,boolean\) from public,anon/)
 assert.doesNotMatch(migration,/SECURITY DEFINER/i)
})
