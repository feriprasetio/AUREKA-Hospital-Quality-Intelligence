import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const sql = read('supabase/migrations/20261203144500_quality_reconciliation_delete_response.sql')
const ui = read('components/QualityReconciliationWorkspace.tsx')
test('deletion is distinct from clinical exclusion and uses explicit destructive confirmation', () => {
  assert.match(ui, /<option value="delete">Hapus isian indikator/)
  assert.match(ui, /draft\.option === 'delete' \? <button/)
  assert.match(ui, /danger: true/)
  assert.match(ui, /p_expected_count: item\.affected_count/)
  assert.match(ui, /quality_reconciliation_delete_bulk/)
  assert.match(ui, /response_deleted: 'Isian indikator dihapus'/)
})
test('delete RPC is authorized and rejects stale or locked groups', () => {
  assert.match(sql, /auth\.uid\(\)/)
  assert.match(sql, /NOT IN \('ADMIN','PMKP'\)/)
  assert.match(sql, /password_rotation_complete/)
  assert.match(sql, /has_quality_room_access\(p_room_id\)/)
  assert.match(sql, /FOR UPDATE OF qr,rr/)
  assert.match(sql, /rr\.review_status='pending'/)
  assert.match(sql, /cardinality\(v_ids\),0\)<>p_expected_count/)
  assert.match(sql, /qr\.status NOT IN \('draft','ready','reopened'\)/)
  assert.match(sql, /REVOKE ALL .* FROM PUBLIC,anon,authenticated/)
})
test('both representations are removed with an auditable reason, never deleting the logbook', () => {
  assert.match(sql, /jsonb_set\(qr\.core_data,'\{indicator_values\}',\(qr\.core_data->'indicator_values'\)-v_code,false\)/)
  assert.match(sql, /DELETE FROM aureka_quality\.quality_record_responses/)
  assert.doesNotMatch(sql, /DELETE FROM aureka_quality\.quality_records\b/)
  assert.match(sql, /'response_deleted'/)
  assert.match(sql, /'response_id',v_item\.response_id/)
  assert.match(sql, /'logbook_retained',true/)
  assert.match(sql, /v_count<>p_expected_count/)
})
