import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const gateway = read('supabase/functions/aureka-tanya/index.ts')

test('NARA keeps all five providers behind the server-side gateway', () => {
  for (const provider of ['gemini', 'groq', 'nvidia', 'deepseek', 'llm7']) {
    assert.match(gateway, new RegExp(provider + ': keysOf|'+provider+'\\s*:'), 'Missing provider adapter: ' + provider)
  }
  assert.match(gateway, /AI_PROVIDER_ORDER/)
  assert.match(gateway, /AI_ENABLE_DEEPSEEK/)
  assert.match(gateway, /AI_ENABLE_LLM7/)
})


test('NARA scopes cached aggregate snapshots to the deterministic skill domains before provider context is built', () => {
  assert.match(gateway, /scopeSnapshotForSkills\(rawSnapshot, snapshotDomains\)/);
  assert.match(gateway, /const needsAggregateData = !smallTalk && Boolean\(skillPlan\?\.requiresAggregateData\)/);
  assert.match(gateway, /JWT dan RLS Supabase tetap menjadi batas akses utama/);
  assert.match(gateway, /ENGINEERING INTELLIGENCE/);
  assert.match(gateway, /GOVERNANCE INTELLIGENCE/);
});

test('the gateway queries only selected domains and partitions snapshot cache by domain set and selected room', () => {
  assert.match(gateway, /async function snapshot\(db: SupabaseClient, domains: readonly string\[\], roomId: number \| null/);
  assert.match(gateway, /needs\("risk"\) \? fetchAll<Risk>/);
  assert.match(gateway, /needs\("patient_safety"\) \? fetchAll<Incident>/);
  assert.match(gateway, /needs\("quality"\) \? qualityCounts/);
  assert.match(gateway, /needs\("governance"\)[\s\S]*?aureka_gov_infographics_summary_secure/);
  assert.match(gateway, /snapshotCacheKey = authorizationScope \+ "::" \+ snapshotDomains\.join\(","\)/);
  assert.match(gateway, /roomId == null \? "" : "::room:" \+ roomId/);
  assert.match(gateway, /loaded-on-demand-by-skill/);
});

test('engineering keywords are not misclassified as small talk and do not imply live repository access', () => {
  const skills = read('supabase/functions/aureka-tanya/skills.ts')
  assert.ok(skills.includes('supabase|next\\.js|react|typescript'));
  assert.match(gateway, /tidak memiliki akses GitHub, shell, secret, SQL langsung, atau deployment/);
});

test('NARA Privacy Guard blocks common direct identifiers before provider calls', () => {
  assert.match(gateway, /sensitivePatterns/)
  assert.match(gateway, /\\b\\d\{16\}\\b/)
  assert.match(gateway, /nomor\\s\*rekam\\s\*medis/)
  assert.match(gateway, /status: 422|reply\(422/)
})

test('external AI context excludes incident unit/month detail and free-text risk events', () => {
  assert.doesNotMatch(gateway, /contoh_risiko_skor_tertinggi/)
  assert.match(gateway, /catatan_disclosure/)
  assert.match(gateway, /safeCount/)
  assert.match(gateway, /per_jenis: safeCount/)
  assert.doesNotMatch(gateway, /per_unit: count\(incidents\.rows/)
  assert.doesNotMatch(gateway, /per_bulan: Object\.fromEntries\(Object\.entries\(count\(incidents/)
})

test('all five providers are included when their secrets exist; DeepSeek and LLM7 have explicit kill switches', () => {
  assert.match(gateway, /AI_PROVIDER_ORDER/)
  assert.match(gateway, /groq,nvidia,gemini,deepseek,llm7/)
  assert.match(gateway, /x === "deepseek" && Deno\.env\.get\("AI_ENABLE_DEEPSEEK"\) === "false"/)
  assert.match(gateway, /x === "llm7" && Deno\.env\.get\("AI_ENABLE_LLM7"\) === "false"/)
})


test('NARA identity and the single-entry UI are consistent', () => {
  assert.match(gateway, /NARA AI \(AUREKA Intelligence\)/)
  const home = read('components/HomeClient.tsx')
  const landing = read('components/workspace/ActionableDashboard.tsx')
  assert.doesNotMatch(home, /Chat AI|supportTab==='ai'|workspaceCommunicationTrigger|TanyaAureka/)
  assert.match(home, /Pesan Admin/)
  assert.doesNotMatch(landing, /TanyaAureka|hlAi/)
  const nara = read('components/NaraAIWorkspace.tsx')
  assert.match(nara, /NaraIcd10ReviewWorkspace/)
  assert.match(nara, /Validasi ICD-10/)
  assert.match(read('supabase/functions/aureka-tanya/modules.ts'), /Validasi ICD-10 & Koding/)
})

test('top disease ranking is calculated by a protected database function, not an external model', () => {
  assert.match(gateway, /isTopDiseaseQuery/)
  assert.match(gateway, /aureka_nara_clinical_summary/)
  assert.match(gateway, /model: "database:clinical-analytics"/)
  assert.match(gateway, /formatTopDiseaseAnswer/)
  assert.doesNotMatch(gateway, /patient_index.*select\(["']no_rm/)
})

test('clinical analytics uses internal MRN only for secure aggregation and logs accesses', () => {
  const migration = read('supabase/migrations/20261116180000_nara_clinical_intelligence.sql')
  assert.match(migration, /has_quality_room_access/)
  assert.match(migration, /normalize_no_rm/)
  assert.match(migration, /count\(distinct internal_no_rm\)/)
  assert.match(migration, /patients >= 5|count\(distinct internal_no_rm\) >= 5/)
  assert.match(migration, /nara_clinical_access_audit/)
  assert.match(migration, /revoke all on function public\.aureka_nara_clinical_summary/)
})

test('ICD-10 mappings require a human validation reference and a reviewer identity', () => {
  const migration = read('supabase/migrations/20261116180000_nara_clinical_intelligence.sql')
  assert.match(migration, /mapping_status in \('proposed','validated','rejected'\)/)
  assert.match(migration, /validation_reference/)
  assert.match(migration, /validated_by/)
  assert.match(migration, /current_role_code\(\)/)
  assert.match(migration, /v_role not in \('ADMIN','PMKP'\)/)
  const reviewUi = read('components/NaraIcd10ReviewWorkspace.tsx')
  assert.match(reviewUi, /p_validation_reference: status === 'validated' \? reference : null/)
  assert.match(reviewUi, /if \(!title \|\| !reference\)/)
  assert.match(reviewUi, /Hanya Super Admin atau Komite PMKP|hanya tersedia bagi Super Admin atau Komite PMKP/)
})

test('logbook non-submission is calculated from raw counts before suppression', () => {
  assert.match(gateway, /Determine zero-submission units from raw internal counts before n<5 suppression/)
  assert.match(gateway, /return raw\.slice\(k \* 3, k \* 3 \+ 3\)\.reduce\(\(a, b\) => a \+ b, 0\) === 0/)
  assert.doesNotMatch(gateway, /logbookPerUnit\.filter\(\(u\) => !\(u\.per_triwulan/)
})


test('NARA aggregate context covers risk, FMEA, workforce, clinical audit, and IGD consultation metrics without direct identifiers', () => {
  assert.match(gateway, /analisis_fmea/)
  assert.match(gateway, /sumber_daya_manusia_agregat/)
  assert.match(gateway, /audit_klinis/)
  assert.match(gateway, /response_time_konsul_igd/)
  assert.match(gateway, /catatan_disclosure/)
  assert.doesNotMatch(gateway, /staff_directory.*select\(["']\*["']\)/)
  assert.doesNotMatch(gateway, /clinical_pathway_audits.*select\(["']\*["']\)/)
})

test('ICD-10 suggestions remain proposed-only and the NARA reviewer UI enforces manual validation', () => {
  assert.match(gateway, /task === "icd10_suggest"/)
  assert.match(gateway, /aureka_nara_icd10_review_queue/)
  assert.match(gateway, /const payload = \{ code_set: "WHO ICD-10 Version 2019", items: safeRows\.map/)
  assert.match(gateway, /p_status: "proposed", p_validation_reference: null/)
  assert.match(gateway, /Wajib diverifikasi dengan WHO ICD-10 2019/)
  assert.doesNotMatch(gateway, /p_status: "validated".*icd10_suggest/)
  const nara = read('components/NaraAIWorkspace.tsx')
  const review = read('components/NaraIcd10ReviewWorkspace.tsx')
  assert.match(nara, /NaraIcd10ReviewWorkspace/)
  assert.match(nara, /Validasi ICD-10/)
  assert.match(read('supabase/functions/aureka-tanya/modules.ts'), /Validasi ICD-10 & Koding/)
  assert.match(review, /Validasi pemetaan/)
  assert.match(review, /status === 'validated'/)
  assert.match(review, /validation_reference/)
})

test('NARA context includes secure diagnosis, indicator, safety, OPPE/FPPE, and governance aggregates', () => {
  assert.match(gateway, /db\.rpc\("aureka_nara_clinical_summary"/)
  assert.match(gateway, /analisis_diagnosis_klinis/)
  assert.match(gateway, /profil_indikator_mutu/)
  assert.match(gateway, /evaluasi_profesional/)
  assert.match(gateway, /tata_kelola_dan_prioritas/)
  assert.match(gateway, /per_profesi: safeCount/)
  assert.match(gateway, /catatan_disclosure/)
})

test('legacy assistant is absent from Beranda and NARA is the dedicated AI workspace', () => {
  const home = read('components/HomeClient.tsx')
  const landing = read('components/workspace/ActionableDashboard.tsx')
  const nara = read('components/NaraAIWorkspace.tsx')
  assert.doesNotMatch(home, /TanyaAureka|workspaceCommunicationTrigger/)
  assert.doesNotMatch(landing, /TanyaAureka|hlAi/)
  assert.match(home, /Pesan Admin/)
  assert.match(nara, /TanyaAureka key=\{activeId\}[^>]*embedded/)
  assert.doesNotMatch(nara, /Gateway memilih provider|No\. RM hanya digunakan internal/)
})

test('NARA rechecks active role, unit and password-rotation state before cached aggregate reuse', () => {
  assert.match(gateway, /select\("is_active,deactivated_at,must_change_password,role_id,primary_room_id,updated_at"\)/);
  assert.match(gateway, /profileError \|\| !profile\?\.is_active \|\| profile\.deactivated_at/);
  assert.match(gateway, /if \(profile\.must_change_password\)/);
  assert.match(gateway, /const authorizationScope = \[who\.user\.id, profile\.role_id \|\| "none", profile\.primary_room_id \?\? "none", profile\.updated_at \|\| "unknown"\]/);
  assert.ok(gateway.indexOf('if (profile.must_change_password)') < gateway.indexOf('const snapshotCacheKey = authorizationScope'));
});
