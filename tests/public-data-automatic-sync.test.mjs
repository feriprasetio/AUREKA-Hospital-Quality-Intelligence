import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
const desk=read('components/governance/PublicPublicationDesk.tsx')
const sql=read('supabase/migrations/20261208090000_public_data_automatic_sync.sql')
test('legacy snapshot path is no longer required by the public desk',()=>{
 assert.match(desk,/publicFeedRequest\.load/)
 assert.doesNotMatch(desk,/aureka_auto_sync_public_snapshot|aureka_stage_public_portal_snapshot|setInterval\(/)
 assert.equal(existsSync(new URL('../.github/workflows/public-data-sync.yml',import.meta.url)),false)
 assert.equal(existsSync(new URL('../scripts/sync-public-data.mjs',import.meta.url)),false)
})
test('database contract keeps routine policy separate from sensitive and withdrawn publication',()=>{
 assert.match(sql,/v_actor<>v_policy.approved_by/)
 assert.match(sql,/jsonb_array_length\(p_payload->'indicators'\)=13/)
 assert.match(sql,/v_latest.period_label<p_period_label/)
 assert.match(sql,/withdrawn_at>=v_policy.updated_at/)
 assert.match(sql,/p_domain='inm' and v_role in/)
 assert.match(sql,/aureka_stage_public_portal_snapshot\(p_domain,p_period_label,p_payload\)/)
 assert.match(sql,/aureka_require_inm_server_attestation/)
 assert.match(sql,/aureka_publication_source_contract/)
 assert.match(sql,/revoke all on function public.aureka_auto_sync_public_snapshot\(text,text,jsonb\) from public,anon/)
})
