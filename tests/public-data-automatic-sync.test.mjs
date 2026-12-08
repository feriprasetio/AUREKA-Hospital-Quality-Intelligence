import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
const desk=read('components/governance/PublicPublicationDesk.tsx')
const client=read('lib/aureka/public-sync-client.ts')
const sql=read('supabase/migrations/20261208090057_public_data_automatic_sync.sql')
test('public sync selects source periods, schedules active desk checks and has no required draft form',()=>{
 assert.match(client,/aureka_public_sync_periods/)
 assert.match(client,/aureka_auto_sync_public_snapshot/)
 assert.match(desk,/15\*60\*1000/)
 assert.doesNotMatch(desk,/Ambil data dari modul sumber|Ajukan draf untuk persetujuan/)
 assert.match(desk,/controller.abort\(\)/)
 assert.match(desk,/publicationPayloadMatches\(item.payload,fresh\)/)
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
