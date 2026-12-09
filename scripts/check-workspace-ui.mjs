/**
 * Isolated UI regression check against the current static export or dev server.
 * Requires Node 22 and a headless Chromium CDP endpoint (default :9222).
 * Every Supabase request is intercepted; these fixtures never reach a backend.
 * This is NOT an authentication, RLS, RPC, or production-data acceptance test.
 */
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { callBrowserFunction } from './cdp-browser-call.mjs'
import { wasCancelledInterception } from './cdp-interception-cancellation.mjs'

const appUrl = process.env.AUREKA_UI_URL || 'http://localhost:3000/'
const cdpUrl = process.env.AUREKA_CDP_URL || 'http://localhost:9222'
const artifacts = process.env.AUREKA_UI_ARTIFACTS || '/tmp/aureka-workspace-ui'
// Use AUREKA_UI_FOCUSED=0 only when diagnosing a checkout with legacy navigation.
const currentSmoke = process.env.AUREKA_UI_FOCUSED !== '0'
mkdirSync(artifacts, { recursive: true })
const pages = await (await fetch(cdpUrl + '/json')).json()
const page = pages.find(item => item.type === 'page')
assert.ok(page, 'A Chromium page must be available through CDP')
const socket = new WebSocket(page.webSocketDebuggerUrl)
await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }))
let sequence = 0
const pending = new Map()
const exceptions = []
const requests = []
const checks = []
const measurements = []
const themeMatrix = []
let themePerformance = null
const interceptions = new Set()
const cancelledNetworkRequests = new Set()
let stopping = false
let stopRequests
const requestsStopped = new Promise(resolve => { stopRequests = resolve })
const isCancelledInterception = error => stopping && /Fetch domain is not enabled|Invalid InterceptionId|Invalid interceptionId|Invalid request id|No resource with given identifier|Target closed|Session closed/.test(error.message)
let testRole = 'ADMIN'
let personalValidationOwner = false
let personalValidationReconciled = false
let personalValidationValidated = false
const personalValidationCalls = []
let publicReadAttempts = 0
let documentReadAttempts = 0
let qrLookupAttempts = 0
let qrSubmitUncertain = false
let failQualityReads = false
let failDashboardPic = false
let failPatientReads=false
let icdMode = 'episodes'
let failInvalidRm=false
let failQualitySave = false
let summaryJobs=[]
let summaryJobScope=null
let summaryRequests=[]
let failFppeWrites = false
let fppeWriteGate = null
let fppeRecords = []
let pathwayTemplates = []
const testWidths = process.env.AUREKA_UI_WIDTHS?.split(',').map(Number) || [1440, 1366, 1024, 768, 390, 375, 320]
assert.ok(testWidths.length && testWidths.every(width => Number.isInteger(width) && width >= 320 && width <= 2560), 'UI widths must be integers from 320 to 2560')
const uid = '11111111-1111-4111-8111-111111111111'
const user = {
  id: uid, aud: 'authenticated', role: 'authenticated', email: 'workspace-ui@example.invalid',
  app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: { full_name: 'Pengguna Uji Antarmuka' }, created_at: '2026-01-01T00:00:00Z',
}
const token = [
  { alg: 'HS256', typ: 'JWT' },
  { sub: uid, exp: Math.floor(Date.now() / 1000) + 86400, aud: 'authenticated', role: 'authenticated' },
].map(value => Buffer.from(JSON.stringify(value)).toString('base64url')).join('.') + '.isolated-ui-test'
const rooms = [
  { id: 1, name: 'Informasi dan Pengaduan', code: 'INFO', is_active: true },
  { id: 5, name: 'Instalasi Farmasi', code: 'FARM', is_active: true },
  { id: 11, name: 'Instalasi Rawat Jalan', code: 'RAJAL', is_active: true },
]
const profiles = ['Respon Komplain', 'Mengerti Informasi'].map((title, index) => ({
  id: `20000000-0000-4000-8000-00000000000${index + 1}`,
  code: `1.${index + 1}`, title, room_id: 1, profile_year: 2026,
  status: 'published', is_active: true, measurement_grain: 'event',
  schema_json: { measurement_type: 'compliance', header_label: title },
  options_json: [{ label: 'Sesuai', code: 1 }, { label: 'Tidak sesuai', code: 2 }],
  target_text: '≥ 75%',
}))
let qualityRecords = Array.from({ length: 14 }, (_, index) => ({
  id: `30000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
  room_id: 1, profile_year: 2026, measurement_grain: 'event', status: 'ready', entered_by: uid,
  record_date: `2026-10-${String(index + 1).padStart(2, '0')}`,
  created_at: '2026-10-15T00:00:00Z', updated_at: '2026-10-16T00:00:00Z',
  core_data: {
    patient_name: `Catatan Uji ${String(index + 1).padStart(2, '0')}`,
    medical_record_no: `UI-${String(index + 1).padStart(4, '0')}`,
    unit_name: rooms[0].name, admission_at: `2026-10-${String(index + 1).padStart(2, '0')}T08:00`,
    form_fields: {
      'Nama Pasien': `Catatan Uji ${String(index + 1).padStart(2, '0')}`,
      'No. Rekam Medis': `UI-${String(index + 1).padStart(4, '0')}`,
      'Unit Pelayanan': 'Unit Uji', 'Level Masalah': 'Ringan',
      'Tanggal Aduan': `2026-10-${String(index + 1).padStart(2, '0')}T08:00`,
      'Tanggal Tindak Lanjut': `2026-10-${String(index + 1).padStart(2, '0')}T09:00`,
      'Kronologis Ringkas': 'Data sintetis untuk pengujian antarmuka, bukan rekam pasien.',
    },
    indicator_values: { '1.1': { answer: 'Sesuai', code: 1 }, '1.2': { answer: 'Sesuai', code: 1 } },
  },
}))
const risks = Array.from({ length: 19 }, (_, index) => ({
  id: `40000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
  risk_code: `UI-RISK-${index + 1}`, risk_event: `Risiko sintetis ${index + 1}`,
  unit_id: 1, unit_name: rooms[0].name, likelihood: 1, impact: 1, risk_score: 1,
  risk_level: 'Sangat Rendah', category: 'Operasional', status: 'Open',
  causes: 'Skenario uji antarmuka', created_at: '2026-10-01T00:00:00Z', created_by: uid,
}))
let incidents = [{
  id: '50000000-0000-4000-8000-000000000001', incident_code: 'UI-IKP-001',
  incident_date: '2026-10-15', incident_time: '08:00', unit_name: rooms[0].name,
  incident_type: 'KNC', summary: 'Insiden sintetis untuk pengujian antarmuka', status: 'draft',
  form_data: {}, created_at: '2026-10-15T00:00:00Z',
}]
const staff = [{
  id: '60000000-0000-4000-8000-000000000001', employee_code: 'UI-STAF-001',
  display_name: 'Tenaga Uji Antarmuka', profession_group: 'Dokter', position_title: 'Dokter Umum',
  directory_status: 'available', verification_status: 'verified', is_active: true,
}]

const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++sequence
  pending.set(id, { resolve, reject })
  socket.send(JSON.stringify({ id, method, params }))
})
const fulfill = (requestId, data, code = 200, extra = []) => send('Fetch.fulfillRequest', {
  requestId, responseCode: code,
  responseHeaders: [
    { name: 'Content-Type', value: 'application/json' },
    { name: 'Access-Control-Allow-Origin', value: '*' },
    { name: 'Access-Control-Allow-Headers', value: '*' },
    { name: 'Access-Control-Allow-Methods', value: 'GET,POST,PATCH,DELETE,HEAD,OPTIONS' },
    ...extra,
  ],
  body: Buffer.from(JSON.stringify(data)).toString('base64'),
})

const isBackendRequest = url => url.origin !== new URL(appUrl).origin && /^\/(auth|rest|storage|functions)\/v1(?:\/|$)/.test(url.pathname)

const handlePausedRequest = async ({ request, requestId }) => {
  const url = new URL(request.url)
  if (url.origin === new URL(appUrl).origin) {
    await send('Fetch.continueRequest', { requestId })
    return
  }
  if (!isBackendRequest(url)) {
    await send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' })
    return
  }
  const resource = url.pathname.split('/').at(-1)
  const body = request.postData ? JSON.parse(request.postData) : {}
  requests.push({ resource, method: request.method, role: testRole })
  try {
    if (request.method === 'OPTIONS') return await fulfill(requestId, {})
    if (url.pathname.includes('/auth/v1/token')) return await fulfill(requestId, { access_token: token, token_type: 'bearer', expires_in: 86400, refresh_token: 'isolated-ui-test', user })
    if (url.pathname.includes('/auth/v1/user')) return await fulfill(requestId, user)
    if (resource === 'aureka_public_report_link_info') {
      if(body.p_token==='synthetic-ui-report-token'){
        if(++qrLookupAttempts===1)return await fulfill(requestId,{message:'Synthetic QR read failure'},503)
        return await fulfill(requestId,{room_name:'Unit Uji'})
      }
      return await fulfill(requestId,null)
    }
    if (resource === 'aureka_public_submit_incident') {
      assert.equal(body.p_token,'synthetic-ui-report-token')
      assert.ok(body.p_payload.A1)
      if(qrSubmitUncertain)return await fulfill(requestId,{ok:true}) // Missing reference: not a confirmed receipt.
      return await fulfill(requestId,{ok:true,reference:'UI123456'})
    }
    if (resource === 'aureka-public-dashboard') {
      assert.equal(request.method,'GET')
      assert.equal(url.search,'')
      if (++publicReadAttempts === 1) return await fulfill(requestId, { message: 'Synthetic temporary failure' }, 503)
      return await fulfill(requestId, {inm:null,safety:null,risk:null,read_at:'2026-12-08T00:00:00Z',unavailable:[]})
    }
    if (resource === 'aureka_verify_artifact_signature') {
      if (++documentReadAttempts === 1) return await fulfill(requestId, { message: 'Synthetic temporary failure' }, 503)
      return await fulfill(requestId, { valid: true, artifact_code: 'UJI-DOKUMEN' })
    }
    if (resource === 'aureka_get_my_profile') return await fulfill(requestId, [{
      user_id: uid, full_name: user.user_metadata.full_name, email: user.email, username: 'workspace.ui',
      primary_room_id: 1, role_id: testRole.toLowerCase(), role_code: testRole,
      is_active: true, must_change_password: false,
    }])
    // Explicit boolean fixtures, not a live authorization assertion. The old
    // fallback [] denied every permission, including directory access for ADMIN.
    if(resource==='aureka_operational_signals'||resource==='aureka_operational_signals_scoped')return await fulfill(requestId,{year:body.p_year,room_id:body.p_room,as_of:'2026-12-01',scope:'authorized_records_only',quality:{records:10,ready:7,submitted_audits:0,submitted_reviews:0},episode_integrity:null,safety:{records:1,review_over_48h:0},risk:{open_due:0,open_very_high:0,mitigation_due:0},program:{overdue:0,awaiting_evaluation:0}})
    if(resource==='aureka_superadmin_validation_preview')return await fulfill(requestId,{year:body.p_year,room_id:body.p_room,total:10,eligible:2,validated:3,states:[{state:'eligible',count:2},{state:'validated',count:3},{state:'record_review_required',count:5}]})
    if (resource === 'aureka_pmkp_mass_validation') {
      personalValidationCalls.push(body.p_operation)
      if (body.p_operation==='access') return await fulfill(requestId, testRole==='ADMIN'&&personalValidationOwner)
      if (testRole!=='ADMIN'||!personalValidationOwner) return await fulfill(requestId,{message:'Synthetic forbidden'},403)
      const year=body.p_year
      if(body.p_operation==='preview'){
        const validated=personalValidationValidated?2:0
        const eligible=personalValidationValidated?0:personalValidationReconciled?2:1
        const states=[{state:'validated',count:validated},{state:'eligible',count:eligible},{state:'response_pending',count:2-validated-eligible}]
        return await fulfill(requestId,{validation:{year,room_id:null,total:2,eligible,validated,states},exact:{year,room_id:null,eligible_responses:personalValidationReconciled?0:1,eligible_records:personalValidationReconciled?0:1}})
      }
      if(body.p_operation==='reconcile'){
        assert.equal(body.p_limit,1)
        personalValidationReconciled=true
        return await fulfill(requestId,{year,room_id:null,responses_changed:1,records_changed:1,remaining_responses:0,remaining_records:0})
      }
      if(body.p_operation==='validate'){
        assert.ok(personalValidationReconciled)
        assert.equal(body.p_limit,2)
        personalValidationValidated=true
        return await fulfill(requestId,{year,room_id:null,validated_now:2,remaining_eligible:0})
      }
      return await fulfill(requestId,{message:'Unexpected operation'},400)
    }
    if (resource === 'aureka_has_permission') {
      const grants = {
        'hr.read.directory': ['ADMIN','PMKP','MANAGEMENT','KABID','DIREKTUR','PIC'],
        'hr.read.performance': ['DIREKTUR'],
        'hr.read.pic_performance': ['ADMIN','PMKP','MANAGEMENT','KABID','PIC'],
        'quality.read.aggregate': ['ADMIN','PMKP','MANAGEMENT','KABID','DIREKTUR','DEWAN_PENGAWAS','PIC','VALIDATOR'],
        'realcost.read.aggregate': ['ADMIN'],
        'realcost.read.detail': ['ADMIN'],
        'realcost.import': ['ADMIN'],
      }
      return await fulfill(requestId, (grants[body.p_permission] || []).includes(testRole))
    }
    if (resource === 'aureka_indicator_result_read_page') {
      return await fulfill(requestId, { code: 'PGRST202', message: 'RPC belum tersedia pada fixture' }, 404)
    }
    if (resource === 'aureka_actionable_pic_month') {
      if (failDashboardPic) return await fulfill(requestId, { message: 'Synthetic PIC read failure' }, 503)
      const first = body.p_month + 'T08:00:00+07:00'
      const room = body.p_room ?? 1
      return await fulfill(requestId, {
        month: body.p_month, generated_at: first, scope_complete: true,
        rows: [
          { user_id: uid, pic_name: 'PIC Melapor Uji', room_id: room, room_name: rooms[0].name, records: 1, first_input_at: first, last_input_at: first },
          { user_id: 'pic-missing-fixture', pic_name: 'PIC Belum Melapor Uji', room_id: room, room_name: rooms[0].name, records: 0, first_input_at: null, last_input_at: null },
        ],
      })
    }
    if (resource === 'aureka_actionable_safety') return await fulfill(requestId, {
      year: body.p_year, generated_at: '2026-11-30T08:00:00+07:00',
      latest: { id: incidents[0].id, incident_code: incidents[0].incident_code, incident_type: 'KNC', unit_name: rooms[0].name, incident_date: incidents[0].incident_date, reported_at: null, case_category: null, status: 'draft' },
      draft_count: 1, submitted_count: 0, fmea_candidates: body.p_include_fmea ? 0 : null,
    })
    if (resource === 'list_import_summary_jobs') {
      return await fulfill(requestId,{room_id:body.p_room_id,year:body.p_year,rows:summaryJobScope?.room===body.p_room_id&&summaryJobScope?.year===body.p_year?summaryJobs:[]})
    }
    if (resource === 'enqueue_import_summary_job') {
      summaryJobScope={room:body.p_room_id,year:body.p_year}
      summaryRequests.push(body.p_request_id)
      const id='70000000-0000-4000-8000-'+String(summaryRequests.length).padStart(12,'0')
      summaryJobs=[{id,status:'queued',created_at:'2026-11-29T00:00:00Z',finished_at:null,result:null},...summaryJobs]
      return await fulfill(requestId,id)
    }
    if (resource === 'cancel_import_summary_job') {
      const job=summaryJobs.find(r=>r.id===body.p_job_id&&r.status==='queued')
      if(job){job.status='cancelled';job.finished_at='2026-11-29T00:01:00Z'}
      return await fulfill(requestId,Boolean(job))
    }
    if (resource === 'aureka_patient_record_analytics') {
      if (body.p_year === 2028) return await fulfill(requestId, { message: 'Synthetic analytics failure' }, 503)
      const observed = body.p_year === 2026
      const episodes = observed ? 4 : 0
      return await fulfill(requestId, {
        allowed: true, year: body.p_year, scope_room_id: body.p_room,
        episodes, unique_patients: episodes, inpatient_episodes: episodes,
        discharged_inpatients: observed ? 3 : 0, active_inpatients: observed ? 1 : 0,
        valid_mrn: episodes, invalid_mrn: 0, diagnosis_available: episodes, diagnosis_missing: 0,
        icd10_coded: 0, diagnosis_uncoded: episodes, los_count: observed ? 2 : 0,
        average_los: observed ? 2 : null,
        monthly: Array.from({ length: 12 }, (_, i) => ({ month: i + 1, count: i === 9 ? episodes : 0 })),
        top_icd10: [], los_bands: observed ? [{ label: '1–3 hari', count: 2 }] : [],
        units: observed ? [{ unit: 'Unit sintetis', episodes, inpatient: episodes, active: 1, average_los: 2, los_count: 2 }] : [],
      })
    }
    if (resource === 'aureka_dpjp_icd10_workspace') {
      if (icdMode === 'missing') return await fulfill(requestId, { code: 'PGRST202', message: 'Synthetic missing RPC' }, 404)
      if (icdMode === 'summary') return await fulfill(requestId, { code: '42501', message: 'Synthetic clinical access denial' }, 403)
      return await fulfill(requestId, { actor: uid, can_override: true, truncated: false, episodes: [
        { id: 'icd1', room_id: 1, unit: 'Perina', diagnosis: 'Diagnosis utama: BBLR; KMK IUGR; DD/DBD/DF', no_rm: 'ICD-FIXTURE-1', los_days: 4, explicit_icd10: null, primary_diagnosis: 'BBLR' },
        { id: 'icd2', room_id: 2, unit: 'Dewasa', diagnosis: 'Thallasemia mayor CHF CKD pro trasnfusi; frasa sintetis', no_rm: 'ICD-FIXTURE-2', los_days: 2, explicit_icd10: null, primary_diagnosis: null },
      ] })
    }
    if (resource === 'aureka_multidiagnosis_case_mix') {
      return await fulfill(requestId, {
        year: body.p_year, room_id: body.p_room, records: 5, records_with_terms: 5, terms: 5,
        records_multi_diagnosis: 0, coded_records: 5, coded_terms: 5, validated_terms: 5,
        proposed_terms: 0, context_review_terms: 0, unmapped_terms: 0, closed_source_verified: 0,
        multi_code_records: 0, age_known_closed: 0, age_groups: [], unit_groups: [],
        minimum_group: 5, basis: 'all_nonarchived_records_including_unvalidated', method: 'multi_label_descriptive_v1',
        top_codes: [{ code:'P07.1', title:'Low birth weight', n:5, validated_n:5, proposed_n:0, closed_n:0,
          mean_los:null, median_los:null, p25_los:null, p75_los:null }],
      })
    }
    if (resource === 'aureka_patient_directory_page') {
      if (body.p_invalid ? failInvalidRm : failPatientReads) return await fulfill(requestId, { message: 'Synthetic patient list failure' }, 503)
      const patientRows = Array.from({ length: 51 }, (_, i) => ({
        id: String(i + 1), no_rm: 'UI-RM-' + String(i + 1).padStart(3, '0'), nama_pasien: 'Pasien Sintetis ' + (i + 1),
        total_episode: 1, last_seen: '2026-10-01', unit_terakhir: rooms[0].name, diagnosis_terakhir: 'Diagnosis sintetis',
        invalid_rm: false,
      }))
      const invalidRow = { ...patientRows[0], id: 'invalid', no_rm: 'INVALID-RM', invalid_rm: true }
      const all = (body.p_invalid ? [invalidRow] : patientRows).filter(row =>
        !body.p_query || [row.no_rm, row.nama_pasien].some(value => value.toLowerCase().includes(String(body.p_query).toLowerCase())))
      assert.match(request.headers.Prefer || request.headers.prefer, /count=exact/)
      const offset = Number(url.searchParams.get('offset'))
      assert.equal(url.searchParams.get('limit'), '25')
      const pageRows = all.slice(offset, offset + 25)
      const range = pageRows.length ? offset + '-' + (offset + pageRows.length - 1) : '*'
      return await fulfill(requestId, pageRows, 200, [
        { name: 'Content-Range', value: range + '/' + all.length },
        { name: 'Access-Control-Expose-Headers', value: 'Content-Range' },
      ])
    }
    if (resource === 'aureka_patient_directory_detail') {
      assert.equal(body.p_id, 'invalid')
      return await fulfill(requestId, {
        diagnosis_terakhir: 'Diagnosis sintetis lengkap untuk episode bermasalah.',
        episodes: [{ id: 'invalid', unit: rooms[0].name, record_date: '2026-10-01', dpjp: 'Dokter Sintetis' }],
      })
    }
    if(resource==='aureka_patient_index_overview'||resource==='aureka_patient_index_summary')return await fulfill(requestId,{total:51,dengan_nik:0,terhubung_simrs:0})
    if(resource==='aureka_quality_room_reporting_status')return await fulfill(requestId,[{room_id:1,month:10,total:4,latest_report_at:'2026-10-15T00:00:00Z',latest_period:'2026-10-01'}])
    if(resource==='aureka_pic_performance_dashboard')return await fulfill(requestId,{role:testRole,window_days:body.p_days,generated_at:'2026-11-28T00:00:00Z',rows:[{user_id:uid,pic_name:'PIC Sintetis',email:user.email,room_id:1,room_name:rooms[0].name,records_total:12,records_window:4,records_draft:1,records_ready:2,records_validated:9,records_archived:0,last_created_at:'2026-11-27T00:00:00Z',last_record_date:'2026-11-27',last_status:'validated'}]})
    if(resource==='aureka_gov_program_activity_list')return await fulfill(requestId,{activities:[{id:'activity-fixture',program_year:body.p_year,title:'Kegiatan sintetis',description:'Uji UI',expected_output:'Output uji',owner_room_id:1,responsible_person:'PIC Uji',start_date:body.p_year+'-01-01',end_date:body.p_year+'-03-01',status:'in_progress',progress_percent:30}]})
    if(resource==='aureka_gov_program_list')return await fulfill(requestId,{priority_areas:[{id:'priority-fixture',program_year:body.p_year,code:'AP-UI',title:'Area sintetis',problem_statement:'Masalah uji',rationale:'Dasar uji',target_outcome:'Sasaran uji',priority:'tinggi',owner_room_id:1,responsible_person:'PIC Uji',due_date:body.p_year+'-12-01',status:'berjalan'}],role:testRole,can_manage:testRole==='ADMIN',can_evaluate:testRole==='ADMIN',recommendations:[{id:'rec-fixture',code:'UI-REC',source:'audit',issued_by_level:'DIREKTUR',title:'Rekomendasi sintetis',description:'Uji UI',priority:'sedang',program_year:body.p_year,given_at:'2026-11-01',status:'aktif'}],actions:[{id:'act-fixture',recommendation_id:'rec-fixture',title:'RTL sintetis',description:'Uji UI',responsible_level:'UNIT',assigned_room_id:1,room_name:rooms[0].name,due_date:'2026-12-30',status:'berjalan',improvement_method:'PDSA',cycle_plan:'Plan fixture',cycle_do:'Do fixture',cycle_study_check:'Study fixture',cycle_act:'Act fixture',last_evaluation:null}]})
    if(resource==='aureka_gov_audit_log')return await fulfill(requestId,[{id:1,actor_name:'Auditor sintetis',actor_role:'ADMIN',action:'update',object_type:'recommendation',object_id:'rec-fixture',detail:{test:'fixture'},created_at:'2026-11-28T00:00:00Z'},{id:2,actor_name:'Auditor sintetis',actor_role:'PMKP',action:'create',object_type:'recommendation',object_id:'rec-fixture',detail:{private:'never-in-activity'},created_at:'2026-11-27T00:00:00Z'},{id:3,actor_name:'Other synthetic',actor_role:'ADMIN',action:'client_error',object_type:'ui_error',object_id:'rec-fixture',detail:{test:'other-type'},created_at:'2026-11-28T01:00:00Z'}])
    if(resource==='quality_reconciliation_list_v2')return await fulfill(requestId,{profile_year:body.p_profile_year,response_groups:[{room_id:1,room_name:rooms[0].name,profile_year:2026,indicator_id:profiles[0].id,indicator_code:'1.1',indicator_title:'Respon Komplain',source_label:'Sesuai',source_code:'1',mapping_status:'pending',affected_count:3,auto_fixable:true,suggested_target_label:'Sesuai',suggested_target_code:1,options:[{label:'Sesuai',code:1}]}],warning_groups:[],recent_audit:[],summary:{response_group_count:1,response_record_count:3,auto_fixable_group_count:1,auto_fixable_record_count:3,warning_group_count:0,warning_record_count:0}})
    if(resource==='list_assignable_staff')return await fulfill(requestId,Number(body.p_room_id)===1?[
      ...staff.map(r=>({...r,already_locked_here:true})),
      {...staff[0],id:'available-staff-fixture',display_name:'Dokter Kandidat Uji',employee_code:'UI-STAF-002',already_locked_here:false},
    ]:[])
    if (resource === 'aureka_get_my_account') return await fulfill(requestId, [{ username: 'workspace.ui', email: user.email }])
    if (resource === 'save_quality_logbook') {
      if (failQualitySave) return await fulfill(requestId, { message: 'Penyimpanan ditolak pada skenario uji', code: '42501' }, 403)
      const id = body.p_record_id || '30000000-0000-4000-8000-999999999999'
      qualityRecords = [{ id, ...body.p_payload, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }, ...qualityRecords.filter(row => row.id !== id)]
      return await fulfill(requestId, id)
    }
    if (resource === 'archive_quality_logbook') {
      qualityRecords = qualityRecords.filter(row => row.id !== body.p_record_id)
      return await fulfill(requestId, true)
    }
    if (resource === 'oppe_fppe_evaluations' && ['POST', 'PATCH'].includes(request.method)) {
      if (failFppeWrites) return await fulfill(requestId, { message: 'Penyimpanan FPPE ditolak pada uji antarmuka', code: '42501' }, 403)
      if (fppeWriteGate) {
        const gate = fppeWriteGate
        fppeWriteGate = null
        gate.started()
        await Promise.race([gate.wait, requestsStopped])
        if (stopping) return
      }
      const id = request.method === 'POST' ? '70000000-0000-4000-8000-000000000001' : url.searchParams.get('id')?.replace(/^eq\./, '')
      const row = { ...fppeRecords.find(record => record.id === id), id, ...body, updated_at: new Date().toISOString() }
      fppeRecords = [row, ...fppeRecords.filter(record => record.id !== id)]
      return await fulfill(requestId, request.method === 'POST' ? row : null)
    }
    if (resource === 'risk_register' && request.method === 'PATCH') {
      const ids = url.searchParams.get('id') ?? ''
      assert.equal(url.searchParams.get('status'), 'eq.Open', 'Bulk status must compare the reviewed status')
      const changed = risks.filter(row => ids.includes(row.id) && row.status === 'Open').slice(0, 1)
      for (const row of changed) row.status = body.status
      return await fulfill(requestId, changed.map(row => ({ id: row.id })))
    }
    if (resource === 'clinical_pathway_templates' && request.method === 'POST') {
      for (const row of Array.isArray(body) ? body : [body]) {
        pathwayTemplates = [...pathwayTemplates.filter(template => template.code !== row.code), { id: `80000000-0000-4000-8000-${String(pathwayTemplates.length + 1).padStart(12, '0')}`, ...row }]
      }
      return await fulfill(requestId, null)
    }
    if (failQualityReads && resource === 'indicator_profiles') return await fulfill(requestId, { message: 'Sumber data sengaja tidak tersedia pada uji antarmuka', code: 'PGRST000' }, 503)
    const sources = {
      master_rooms: rooms, indicator_profiles: profiles, quality_records: qualityRecords,
      risk_register: risks, incidents, staff_directory: staff, oppe_fppe_evaluations: fppeRecords,
      clinical_pathway_templates: pathwayTemplates,
      staff_team_assignments: [{ id:'assignment-fixture',staff_id: staff[0].id, room_id: 1, assignment_status: 'active', is_locked: true,assigned_at:'2026-11-01T00:00:00Z' }],
      standard_operating_procedures:[{id:'spo-fixture',title:'SPO Sintetis',document_number:'UI-SPO-01',revision_number:'01',issue_date:'2026-11-01',status:'approved',related_units:['Unit Uji'],procedure_steps:[{step_number:1,content:'Langkah sintetis terbaru'}],updated_at:'2026-11-01T00:00:00Z'},{id:'spo-fixture-old',title:'SPO Sintetis terdahulu',document_number:'UI-SPO-01',revision_number:'00',issue_date:'2026-10-01',status:'archived',related_units:['Unit Uji'],procedure_steps:[{step_number:1,content:'Langkah sintetis lama'}],updated_at:'2026-10-01T00:00:00Z'},{id:'spo-fixture-other',title:'SPO berbeda',document_number:'UI-SPO-02',revision_number:'02',issue_date:'2026-10-01',status:'approved',related_units:['Unit Uji'],procedure_steps:[{step_number:1,content:'Bukan revisi dokumen ini'}],updated_at:'2026-10-01T00:00:00Z'}],
    }
    let rows = sources[resource] || []
    for (const [key, value] of url.searchParams) {
      if (value.startsWith('eq.') && rows.some(row => key in row)) rows = rows.filter(row => String(row[key]) === value.slice(3))
    }
    const total = rows.length
    const offset = Number(url.searchParams.get('offset') || 0)
    const limit = Number(url.searchParams.get('limit') || rows.length || 1)
    rows = rows.slice(offset, offset + limit)
    const accept = Object.entries(request.headers).find(([key]) => key.toLowerCase() === 'accept')?.[1] || ''
    const data = accept.includes('vnd.pgrst.object') ? rows[0] || null : rows
    await fulfill(requestId, data, 200, [{ name: 'Content-Range', value: rows.length ? `${offset}-${offset + rows.length - 1}/${total}` : `*/${total}` }])
  } catch (error) {
    if (isCancelledInterception(error)) return
    // Let the existing request-level handler distinguish a cancelled interception from a genuine failure.
    if (/Invalid InterceptionId/i.test(error.message)) throw error
    exceptions.push('Mock handler: ' + error.message)
    await fulfill(requestId, { message: 'Isolated UI fixture failed' }, 500)
  }
}

socket.addEventListener('message', event => {
  const message = JSON.parse(event.data)
  if (message.id) {
    const task = pending.get(message.id)
    if (task) {
      pending.delete(message.id)
      message.error ? task.reject(new Error(JSON.stringify(message.error))) : task.resolve(message.result)
    }
    return
  }
  if (message.method === 'Runtime.exceptionThrown' && !stopping) {
    exceptions.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text)
  }
  if (message.method === 'Network.loadingFailed' && message.params.canceled) {
    cancelledNetworkRequests.add(message.params.requestId)
  }
  if (message.method !== 'Fetch.requestPaused' || stopping) return
  const { networkId, request } = message.params
  const operation = handlePausedRequest(message.params)
    .catch(async error => {
      if (isCancelledInterception(error)) return
      if (/Invalid InterceptionId/i.test(error.message)) {
        if (!isBackendRequest(new URL(request.url))) return
        // Chromium can reject fulfillment before emitting Network.loadingFailed.
        // Suppress only an invalid interception with matching cancellation evidence.
        if (await wasCancelledInterception(error, networkId, cancelledNetworkRequests)) return
      }
      exceptions.push('Request interception: ' + request.method + ' ' + new URL(request.url).pathname + ': ' + error.message)
    })
    .finally(() => interceptions.delete(operation))
  interceptions.add(operation)
})

const evaluate = async expression => {
  const response = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text)
  return response.result.value
}
const call = (fn, ...args) => callBrowserFunction(send, fn, args)
const wait = async (expression, description = expression) => {
  const deadline = Date.now() + 40000
  while (Date.now() < deadline) {
    if (typeof expression === 'function' ? await expression() : await evaluate(`Boolean(${expression})`)) return
    await new Promise(resolve => setTimeout(resolve, 120))
  }
  throw new Error('Timed out: ' + description)
}
const click = async selector => {
  const found = await call(function (selector) {
    const element = document.querySelector(selector)
    if (!element) return false
    element.click()
    return true
  }, selector)
  assert.ok(found, 'Missing control: ' + selector)
}
const clickText = async (selector, text) => {
  const found = await call(function (selector, text) {
    const element = Array.from(document.querySelectorAll(selector)).find(el => el.textContent.includes(text))
    if (!element) return false
    element.click()
    return true
  }, selector, text)
  assert.ok(found, 'Missing action: ' + text)
}
const fill = (selector, value, tag = 'HTMLInputElement') => call(function (selector, value, tag) {
  const element = document.querySelector(selector)
  if (!element) throw Error('Missing field')
  const prototype = tag === 'HTMLSelectElement' ? HTMLSelectElement.prototype : tag === 'HTMLInputElement' ? HTMLInputElement.prototype : tag === 'HTMLTextAreaElement' ? HTMLTextAreaElement.prototype : null
  if (!prototype) throw Error('Unsupported field type')
  Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, value)
  element.dispatchEvent(new Event(tag === 'HTMLSelectElement' ? 'change' : 'input', { bubbles: true }))
}, selector, value, tag)
const key = async (key, code = key) => {
  const windowsVirtualKeyCode = { Enter: 13, Tab: 9, Escape: 27, ArrowDown: 40, ArrowUp: 38, Home: 36, End: 35 }[key] || 0
  const event = { key, code, windowsVirtualKeyCode }
  await send('Input.dispatchKeyEvent', { type: 'keyDown', ...event, ...(key === 'Enter' ? { text: '\r', unmodifiedText: '\r' } : {}) })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', ...event })
}
const check = async (name, action) => {
  await action()
  checks.push(name)
  console.log('PASS ' + name)
}
const viewport = (width, height = 900) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width <= 768 })
const screenshot = async name => {
  await evaluate("Promise.all(Array.from(document.querySelectorAll('[role=\"dialog\"]')).flatMap(e=>e.getAnimations({subtree:true})).filter(a=>Number.isFinite(a.effect?.getTiming().iterations)).map(a=>a.finished.catch(()=>{}))).then(()=>undefined)")
  const image = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
  writeFileSync(`${artifacts}/${name}.png`, Buffer.from(image.data, 'base64'))
}
const layout = async label => {
  await wait("innerWidth>768?!document.querySelector('[data-mobile-material=true]'):!!document.querySelector('[data-mobile-material=true] .materialMobileDock')", 'Responsive shell settled')
  const sizes = await evaluate(`(()=>{const root=document.querySelector('.workspaceRoot'),content=document.querySelector('.workspaceContent');return{viewport:innerWidth,document:document.documentElement.scrollWidth,available:document.documentElement.clientWidth,root:root.getBoundingClientRect().width,content:content.getBoundingClientRect().width}})()`)
  measurements.push({ label, ...sizes })
  assert.ok(sizes.document <= sizes.viewport + 1, label + ' horizontal overflow: ' + JSON.stringify(sizes))
  if (sizes.viewport <= 768) assert.ok(sizes.content >= sizes.available - 2, label + ' leaves an unused page column: ' + JSON.stringify(sizes))
  assert.ok(sizes.content > 300 || sizes.viewport < 340, label + ' content is unusably narrow')
  const clippedControls = await evaluate(`Array.from(document.querySelectorAll('.moduleEnter button,.moduleEnter input,.moduleEnter select,.moduleEnter textarea,.workspaceHeaderProfile')).filter(e=>e.getClientRects().length&&!e.closest('.workspaceTableViewport,[role="dialog"],.oppePrintOnly,.adActionFilterScroll,.adKpis,.workspacePillStrip,.rmLevelChips,.cpLibFilter')).filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.right>innerWidth+1||r.left<0)}).map(e=>({label:e.getAttribute('aria-label')||e.title||e.textContent.slice(0,70)||e.tagName,className:e.className,left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right}))`)
  assert.deepEqual(clippedControls, [], label + ' has clipped controls')
  const headerCollisions = await evaluate(`(()=>{const header=document.querySelector('.workspaceHeaderBar'),search=header.querySelector('.workspaceGlobalSearch'),context=document.querySelector('.spatialWorkspaceContext');if(!header||!search||!context)return ['missing header/search/context'];const box=e=>e.getBoundingClientRect(),h=box(header),s=box(search),c=box(context),issues=[];const overlap=(a,b)=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1;const children=Array.from(header.children).filter(e=>e.getClientRects().length&&getComputedStyle(e).display!=='none'&&box(e).width>0&&box(e).height>0);const phone=innerWidth<=768;if(getComputedStyle(header).display!==(phone?'flex':'grid'))issues.push('unexpected header display');if(phone&&h.height>64)issues.push('phone header too tall');if(getComputedStyle(search).position!=='relative')issues.push('search out of flow');if(s.top<h.top-1||s.bottom>h.bottom+1||s.left<h.left-1||s.right>h.right+1)issues.push('search outside header');if(overlap(s,c))issues.push('search overlaps breadcrumb/scope');for(let i=0;i<children.length;i++){const a=box(children[i]);if(a.left<h.left-1||a.right>h.right+1||a.top<h.top-1||a.bottom>h.bottom+1)issues.push('header child outside: '+children[i].className);for(let j=i+1;j<children.length;j++)if(overlap(a,box(children[j])))issues.push('header overlap: '+children[i].className+' / '+children[j].className)}return issues})()`)
  assert.deepEqual(headerCollisions, [], label + ' header geometry conflict')
}
const goModule = async (id,label) => {
  await evaluate('window.scrollTo(0,0)')
  const ids={home:'dashboard',quality:'quality_indicators',safety:'patient_safety',risk:'risk_management',staff:'human_resources',analytics:'recommendations',settings:'account_preferences'}
  await click('.arcticQuickTrigger')
  await clickText('.commandScope button','Modul')
  await wait("document.querySelector('#arctic-module-query')")
  await click('[data-arctic-quick='+ids[id]+']')
  if(id==='quality')await evaluate("location.hash='#indikator-mutu/form-logbook'")
  await wait(() => call(function (id) { return document.querySelector('.moduleEnter')?.dataset.workspaceContainer === id }, id), 'Module '+id)
  await wait("!document.querySelector('.moduleEnter > .aurekaAsyncState.loading')")
  await layout(label)
}
const goSection = async (id, label) => {
  await evaluate('window.scrollTo(0,0)')
  if (await evaluate('innerWidth <= 720')) await fill('.workspaceContextSelect select', id, 'HTMLSelectElement')
  else await clickText('.workspaceContextNav button', label)
  await wait(() => call(function (id) { return document.querySelector('.workspaceContextSelect select')?.value === id }, id), 'Section '+id)
}
const goView = async (selector, value, label) => {
  if (await evaluate('innerWidth <= 720')) await fill(selector + ' select', value, 'HTMLSelectElement')
  else await clickText(selector + ' button', label)
  await wait(() => call(function (selector, value) { return document.querySelector(selector)?.value === value }, selector+' select',value), 'View '+value)
}
const login = async (role, legacy = true) => {
  testRole = role
  await send('Storage.clearDataForOrigin', { origin: new URL(appUrl).origin, storageTypes: 'all' })
  const destination = new URL(appUrl)
  destination.searchParams.delete('arctic')
  destination.searchParams.delete('nav')
  await send('Page.navigate', { url: destination.href })
  await wait("document.querySelector('button.aurekaPublicPrimary')")
  await wait("document.documentElement.dataset.aurekaHydrated==='true'", 'React hydration before clicking the login action')
  await click('button.aurekaPublicPrimary')
  await wait("document.querySelector('#password')")
  await fill('#email', user.email)
  await fill('#password', 'isolated-ui-test-only')
  await evaluate("document.querySelector('.authArcticForm').requestSubmit()")
  await wait("document.querySelector('.workspaceDesk')")
}

// Canonical spatial shell is permanent; data-first is an independent preference.
const spatialSettings = async ({position,mode,preview}={}) => {
  await click('#spatial-settings-trigger')
  await wait("document.querySelector('.spatialSettingsPanel')")
  if(position) await clickText('.spatialPositionChoices button',position)
  if(mode) await clickText('.spatialModeChoices button',({Expanded:'Lengkap',Compact:'Ringkas',Hidden:'Tersembunyi'})[mode]||mode)
  if(typeof preview==='boolean'){
    await click('.spatialSettingsAdvanced summary')
    const selector='.spatialSettingsAdvanced input[type=checkbox]'
    if(await call(function (selector) { return document.querySelector(selector).checked }, selector)!==preview) await click(selector)
  }
  await clickText('.spatialSettingsFooter button','Selesai')
  await wait("!document.querySelector('.spatialSettingsPanel')")
  if(typeof preview==='boolean') await wait(preview?"document.querySelector('[data-arctic-preview=true]')":"!document.querySelector('[data-arctic-preview=true]')")
}
const enterArctic = async () => {
  await spatialSettings({position:'Atas',mode:'Expanded',preview:true})
  await wait("document.querySelector('[data-arctic-shell=continuum][data-spatial-position=top][data-arctic-preview=true]')")
}
const leaveArctic = async () => {
  await spatialSettings({preview:false})
  await wait("document.querySelector('[data-arctic-shell=continuum]') && !document.querySelector('[data-arctic-preview=true]')")
  assert.equal(await evaluate("new URLSearchParams(location.search).has('arctic')"),false)
}
const openQuickActions = async () => {
  if(!await evaluate("Boolean(document.querySelector('.arcticMegaMenu[data-actions=true]'))")) await click('.arcticActionsTrigger')
  await wait("document.querySelector('.spatialAdvancedShortcuts')")
  if(!await evaluate("document.querySelector('.spatialAdvancedShortcuts').open"))await click('.spatialAdvancedShortcuts summary')
}
const openImportOperations = async () => {
  await click('.workspaceImportButton')
  await clickText('.aicTabs button','Operasi impor')
  await wait("document.querySelector('[data-arctic-operations-center]')")
}
const openReconciliation = async () => {
  // Login resolves the shell before permission-scoped hash routing is ready.
  await wait("document.querySelector('[data-actionable-dashboard]') && location.hash==='#beranda'")
  await evaluate("location.hash='#indikator-mutu/rekonsiliasi'")
  await wait("location.hash.includes('/rekonsiliasi') && document.querySelector('.moduleEnter')?.dataset.workspaceContainer==='quality' || (location.hash!=='#indikator-mutu/rekonsiliasi'?(location.hash='#indikator-mutu/rekonsiliasi'):dispatchEvent(new HashChangeEvent('hashchange')),false)",'Canonical reconciliation route')
}
const logoutWorkspace = async () => {
  await click('.workspaceHeaderProfile')
  await wait("document.querySelector('.spatialAccountActions')")
  await clickText('.spatialAccountActions button','Keluar dari AUREKA')
  await wait("document.querySelector('.aurekaPublic')")
}

let stopInterceptionPromise
const stopInterception = () => stopInterceptionPromise ??= (async () => {
  stopping = true
  stopRequests()
  // Unload the test document before unmocking so background refreshes cannot reach a backend.
  await send('Page.navigate', { url: 'about:blank' })
  await Promise.all([...interceptions])
  await send('Fetch.disable')
  await send('Network.setBlockedURLs', { urls: [] })
})()

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Network.enable')
  await send('Network.setBlockedURLs', { urls: ['wss://*'] })
  await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] })
  await viewport(1366)
  await check('public feed shows recovery and only reports empty on success', async () => {
    await send('Page.navigate', { url: appUrl })
    await wait("document.querySelector('.aurekaPublicPreview[role=alert]')")
    assert.equal(await evaluate("document.body.textContent.includes('Belum ada data yang memenuhi syarat tampilan')"), false)
    await clickText('.aurekaPublicPreview button', 'Coba lagi')
    await wait("document.body.textContent.includes('Belum ada data yang memenuhi syarat tampilan')")
  })
  await check('public INM catalog provides searchable and expandable accessible rows', async () => {
    await wait("document.querySelectorAll('.aurekaPublicCatalog li').length===13")
    await clickText('.aurekaPublicClusterFilters button','Pencegahan Infeksi')
    await wait("document.querySelectorAll('.aurekaPublicCatalog li').length===2")
    await fill('#public-inm-search','Kebersihan Tangan')
    await wait("document.querySelectorAll('.aurekaPublicCatalog li').length===1")
    await fill('#public-inm-search','')
    await clickText('.aurekaPublicClusterFilters button','Semua')
    await wait("document.querySelectorAll('.aurekaPublicCatalog li').length===13")
    await fill('#public-inm-search','Kebersihan Tangan')
    await wait("document.querySelectorAll('.aurekaPublicCatalog li').length===1")
    assert.match(await evaluate("document.querySelector('.aurekaPublicCatalog li').textContent"),/Kebersihan Tangan/i)
    await click('.aurekaPublicDetailButton')
    await wait("document.querySelector('.aurekaPublicCatalogDetail')")
    assert.equal(await evaluate("document.querySelector('.aurekaPublicDetailButton').getAttribute('aria-expanded')"),'true')
    await fill('#public-inm-search','zzzz-no-indicator')
    await wait("document.querySelector('.aurekaPublicCatalog').textContent.includes('Tidak ada indikator sesuai pencarian')")
    await fill('#public-inm-search','')
    await wait("document.querySelectorAll('.aurekaPublicCatalog li').length===13")
    await viewport(390)
    await wait("!document.querySelector('.aurekaPublicCatalogDetail')")
    await click('.aurekaPublicDetailButton')
    await wait("document.querySelector('dialog.aurekaPublicSheet[open]')")
    await click('dialog.aurekaPublicSheet button')
    await wait("!document.querySelector('dialog.aurekaPublicSheet')")
    assert.ok(await evaluate("document.querySelector('.aurekaPublicCatalog').getBoundingClientRect().right<=innerWidth+1"))
    await screenshot('arctic-public-inm-390')
    await viewport(1366)
  })
  await check('legacy training preference no longer blocks the public feed', async () => {
    await evaluate("localStorage.setItem('aureka-latihan', '1'); window.legacyTrainingReload = true")
    const before = publicReadAttempts
    await send('Page.reload')
    await wait("!window.legacyTrainingReload && document.body?.textContent.includes('Belum ada data yang memenuhi syarat tampilan')")
    assert.ok(publicReadAttempts > before, 'Reload did not reach the backend mock')
    assert.equal(await evaluate("Boolean(document.querySelector('[role=alertdialog]'))"), false)
  })
  await check('certificate query deep link prefills the existing input and scrolls to verification', async () => {
    const url=new URL(appUrl)
    url.searchParams.set('kode','cert-synthetic-123')
    await send('Page.navigate',{url:url.href})
    await wait("document.querySelector('#public-cert-code')?.value==='CERT-SYNTHETIC-123'")
    await wait("document.getElementById('trust')?.getBoundingClientRect().top < innerHeight")
    assert.equal(await evaluate("Boolean(document.querySelector('.aurekaPublicVerifyForm'))"),true)
  })
  await check('public document verification can retry a temporary failure', async () => {
    await evaluate("location.hash = '#v/fixture'")
    await wait("document.querySelector('.legalVerifyCard h1')?.textContent === 'Verifikasi gagal'")
    await clickText('.legalVerifyCard button', 'Coba lagi')
    await wait("document.querySelector('.legalVerifyCard h1')?.textContent === 'Persetujuan terverifikasi'")
    assert.equal(documentReadAttempts, 2)
  })
  await check('public incident QR validates required fields and prevents duplicate submission',async()=>{
    const url=new URL('lapor/',appUrl)
    await send('Page.navigate',{url:url.href})
    await wait("document.body?.textContent.includes('Kode QR diperlukan.')")
    assert.equal(await evaluate("Boolean(document.querySelector('.plCard form'))"),false)
    url.searchParams.set('t','synthetic-ui-report-token')
    await send('Page.navigate',{url:url.href})
    await wait("document.querySelector('.plCard [role=alert]')")
    await clickText('.plCard button','Coba lagi')
    await wait("document.querySelector('#pl-A1') && document.querySelector('.plHead').textContent.includes('Unit Uji')")
    await viewport(390)
    await fill('#pl-A1','Laporan uji sintetis untuk memeriksa formulir.','HTMLTextAreaElement')
    await fill('#pl-A2','')
    const before=requests.filter(r=>r.resource==='aureka_public_submit_incident'&&r.method==='POST').length
    await evaluate("document.querySelector('.plCard form').requestSubmit()")
    await wait("document.querySelector('#pl-A2').getAttribute('aria-invalid')==='true'")
    assert.equal(requests.filter(r=>r.resource==='aureka_public_submit_incident'&&r.method==='POST').length,before)
    await fill('#pl-A2','2026-01-01')
    await click('#pl-A7')
    await evaluate("(()=>{const f=document.querySelector('.plCard form');f.requestSubmit();f.requestSubmit()})()")
    await wait("document.querySelector('.plDone')?.textContent.includes('UI123456')")
    assert.equal(requests.filter(r=>r.resource==='aureka_public_submit_incident'&&r.method==='POST').length,before+1)
    await screenshot('public-incident-confirmation-390')
    qrSubmitUncertain=true
    await clickText('.plDone button','Buat laporan lain')
    await wait("document.querySelector('#pl-A1')")
    await fill('#pl-A1','Skenario sintetis tanpa konfirmasi penerimaan.','HTMLTextAreaElement')
    await fill('#pl-A2','2026-01-01')
    await click('#pl-A7')
    const unknownStart=requests.filter(r=>r.resource==='aureka_public_submit_incident'&&r.method==='POST').length
    await evaluate("document.querySelector('.plCard form').requestSubmit()")
    await wait("document.querySelector('.plErr')?.textContent.includes('Status pengiriman belum dapat dipastikan')")
    assert.equal(await evaluate("Boolean(document.querySelector('.plDone'))"),false)
    assert.equal(await evaluate("document.querySelector('#pl-A1').value"),'Skenario sintetis tanpa konfirmasi penerimaan.')
    assert.equal(await evaluate("document.querySelector('.plCard button[type=submit]').disabled"),true)
    await evaluate("document.querySelector('.plCard form').requestSubmit()")
    assert.equal(requests.filter(r=>r.resource==='aureka_public_submit_incident'&&r.method==='POST').length,unknownStart+1)
    await screenshot('public-incident-unconfirmed-390')
    qrSubmitUncertain=false
    await viewport(1366)
  })
  await check('auth screens preserve navigation and clear password when switching flow',async()=>{
    await send('Page.navigate',{url:appUrl})
    await wait("document.querySelector('button.aurekaPublicPrimary') && document.documentElement.dataset.aurekaHydrated==='true'")
    await click('button.aurekaPublicPrimary')
    await wait("document.querySelector('#password')")
    await viewport(320)
    await evaluate("document.querySelector('.authArcticForm').requestSubmit()")
    await wait("document.querySelector('.authArcticAlert[role=alert]')?.textContent.includes('Lengkapi username/email')")
    await fill('#email',user.email)
    await fill('#password','isolated-ui-test-only')
    await clickText('.authArcticForgot','Lupa kata sandi?')
    await wait("document.querySelector('#forgotEmail')")
    await clickText('.authArcticBack','Kembali ke login')
    await wait("document.querySelector('#password')")
    assert.equal(await evaluate("document.querySelector('#password').value"),'')
    assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth+1"))
    assert.ok(await evaluate("Boolean(document.querySelector('.authArcticEntry .authArcticShellSingle')) && !document.querySelector('.authArcticArt')"),'Login must have the compact shell without decorative artwork')
    assert.ok(await evaluate("document.querySelector('.authArcticEntryHome').getBoundingClientRect().top >= document.querySelector('.authArcticShellSingle').getBoundingClientRect().bottom"),'Home action must follow the form')
    await click('.authArcticEntry .pwToggle')
    assert.equal(await evaluate("document.querySelector('#password').type"),'text')
    await click('.authArcticEntry .pwToggle')
    assert.equal(await evaluate("document.querySelector('#password').type"),'password')
    await screenshot('auth-login-320')
    await viewport(1366)
    assert.ok(await evaluate("document.querySelector('.authArcticShellSingle').getBoundingClientRect().width <= 421"),'Desktop login must stay compact')
    await screenshot('auth-login-1366')
    const entryStyle = "(()=>{const q=s=>document.querySelector(s),cs=s=>getComputedStyle(q(s));return {width:q('.authArcticShellSingle').getBoundingClientRect().width,brand:q('.authArcticTopbar .brand').textContent,cardPadding:cs('.authArcticCard').padding,fieldRadius:cs('#password').borderRadius,buttonBackground:cs('.authArcticWide').backgroundColor,togglePosition:cs('.pwToggle').position}})()"
    const loginStyle = await evaluate(entryStyle)
    await viewport(320)
    await clickText('.authArcticSwitch button','Daftar akun unit')
    await wait("document.querySelector('#signupRoom')?.options.length>1")
    assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth+1"))
    assert.ok(await evaluate("Boolean(document.querySelector('.authArcticEntry[data-auth-view=signup] .authArcticShellSingle')) && !document.querySelector('.authArcticArt')"),'Registration must use the same compact shell')
    assert.ok(await evaluate("document.querySelector('.authArcticEntryHome').getBoundingClientRect().top >= document.querySelector('.authArcticShellSingle').getBoundingClientRect().bottom"),'Registration home action must follow the form')
    await click('.authArcticEntry .pwToggle')
    assert.equal(await evaluate("document.querySelector('#password').type"),'text')
    await click('.authArcticEntry .pwToggle')
    assert.equal(await evaluate("document.querySelector('#password').type"),'password')
    await screenshot('auth-signup-320')
    await viewport(1366)
    assert.deepEqual(await evaluate(entryStyle),loginStyle,'Desktop login and registration must use the same visual styles')
    await screenshot('auth-signup-1366')
    await clickText('.authArcticSwitch button','Masuk di sini')
    await wait("document.querySelector('.authArcticEntry[data-auth-view=login]')")
    assert.equal(await evaluate("document.querySelector('#password').value"),'')
  })
  await login('ADMIN', false)
  await wait("document.querySelector('[data-actionable-dashboard]')")
  await check('single dashboard prioritizes performance and decisions without embedded administration',async()=>{
    await viewport(1366)
    await wait("document.querySelector('.adOverview .adCardAction') && document.querySelector('.adActionPanel')")
    const hierarchy=await evaluate(`(()=>{const q=s=>document.querySelector(s),top=s=>q(s).getBoundingClientRect().top;const card=q('.adCardAction'),style=getComputedStyle(card.closest('.adCard')),panel=getComputedStyle(q('.adActionPanel'));return {order:top('.adOverview')<top('.adDeck'),heading:parseFloat(getComputedStyle(q('.adHead h1')).fontSize),metric:parseFloat(getComputedStyle(q('.adValue')).fontSize),edge:parseFloat(style.borderTopWidth),panelRule:parseFloat(panel.borderTopWidth),shadow:style.boxShadow,panelShadow:panel.boxShadow,cardBg:style.backgroundColor,panelBg:panel.backgroundColor,overviewLabel:q('.adOverview h2').textContent,duplicate:!!q('[data-actionable-dashboard] .commandCentre,[data-actionable-dashboard] .adAdministration,[data-actionable-dashboard] .adTools')}})()`)
    assert.ok(hierarchy.order,JSON.stringify(hierarchy))
    assert.ok(await evaluate("Array.from(document.querySelectorAll('.phoneHeaderOnly')).every(el=>getComputedStyle(el).display==='none')"),'phone-only controls leaked into desktop header')
    assert.ok(hierarchy.heading>=28&&hierarchy.metric>=25&&hierarchy.edge>=2&&hierarchy.shadow==='none'&&hierarchy.panelShadow==='none'&&hierarchy.cardBg==='rgba(0, 0, 0, 0)'&&hierarchy.panelBg==='rgba(0, 0, 0, 0)',JSON.stringify(hierarchy))
    assert.equal(hierarchy.overviewLabel,'Ringkasan kinerja')
    assert.equal(hierarchy.duplicate,false)
    await screenshot('reconstructed-dashboard-desktop-1366')
    await viewport(390)
    await layout('Reconstructed dashboard 390')
    const cards=await evaluate("document.querySelectorAll('.adKpis > .adCard').length")
    assert.ok(cards>1,'Expected synthetic dashboard cards')
    assert.equal(await evaluate("document.querySelectorAll('.adKpiDots button').length"),cards)
    assert.equal(await evaluate("getComputedStyle(document.querySelector('.adKpis')).scrollSnapType"),'x mandatory')
    for(let i=1;i<=cards;i++){
      await click('.adKpiDots button:nth-child('+i+')')
      await wait("document.querySelector('.adKpiDots button:nth-child("+i+")').getAttribute('aria-current')==='true'")
      await wait(()=>call(function(i){const strip=document.querySelector('.adKpis'),card=strip.children[i-1],a=strip.getBoundingClientRect(),b=card.getBoundingClientRect();return b.left>=a.left-2&&b.right<=a.right+2},i),'KPI card fully reachable: '+i)
    }
    await click('.adKpiDots button:first-child')
    await wait("document.querySelector('.adKpiDots button:first-child').getAttribute('aria-current')==='true'")
    await click('.materialMobileDock button:last-child')
    await wait("document.querySelector('.materialMobileMenu')")
    assert.ok(await evaluate("Array.from(document.querySelectorAll('.materialMobileMenu button')).some(b=>b.textContent.includes('Audit Clinical Pathway'))"))
    await key('Escape')
    await wait("!document.querySelector('.materialMobileMenu')")
    assert.ok(await evaluate("document.querySelector('.adOverview').getBoundingClientRect().top<document.querySelector('.adDeck').getBoundingClientRect().top"))
    await screenshot('reconstructed-dashboard-phone-390')
    await viewport(1366)
  })

  await check('mobile incident editor and risk register preserve reachable actions', async()=>{
    await viewport(390,844)
    await wait("document.querySelector('[data-mobile-material=true] .materialMobileDock')")
    await clickText('.materialMobileDock button','Insiden')
    await wait("document.querySelector('.moduleEnter')?.dataset.workspaceContainer==='safety'")
    await clickText('.materialMobileFabGroup button','+ Lapor IKP')
    await wait("document.querySelector('.psModalSheet[data-mobile-sheet-panel=true]')")
    await wait("(()=>{const p=document.querySelector('.psModalSheet'),r=p.getBoundingClientRect(),b=p.parentElement.getBoundingClientRect();return r.bottom<=b.bottom+1&&r.left>=-1&&r.right<=innerWidth+1&&parseFloat(getComputedStyle(p).borderTopLeftRadius)===24})()")
    await key('Escape')
    await wait("!document.querySelector('.psModalSheet')")
    await clickText('.materialMobileDock button','Ringkasan')
    await wait("document.querySelector('[data-actionable-dashboard]')")
    await viewport(1366)
  })
  await check('personal PMKP validation is hidden for non-owner ADMIN and runs audited pipeline only for owner',async()=>{
    assert.equal(personalValidationCalls.length,0,'dashboard must not request validation access')
    await openReconciliation()
    await wait(()=>personalValidationCalls.includes('access'))
    assert.equal(await evaluate("Boolean(document.querySelector('[data-pmkp-personal-validation]'))"),false)
    assert.deepEqual(personalValidationCalls,['access'])
    personalValidationOwner=true
    personalValidationCalls.length=0
    await login('ADMIN',false)
    await openReconciliation()
    await wait("document.querySelector('[data-pmkp-validate-all]')")
    await click('[data-pmkp-formal-disclosure] summary')
    await viewport(320)
    await layout('PMKP personal validation 320px')
    assert.ok(await evaluate(`(()=>{const p=document.querySelector('.adValidationControls'),i=p.querySelector('input').getBoundingClientRect(),b=p.querySelector('button').getBoundingClientRect();return i.bottom<=b.top+1&&i.height>=44&&b.height>=44})()`),'Validation year and primary action must stack at narrow widths')
    await viewport(1366)
    await click('[data-pmkp-validate-all]')
    await wait("document.querySelector('[role=alertdialog]')")
    assert.deepEqual(personalValidationCalls,['access','preview'])
    await clickText('[role=alertdialog] button','Setujui dan jalankan')
    await wait("document.querySelector('[data-pmkp-personal-validation] [role=status]')?.textContent.includes('2 record tervalidasi')")
    await wait("!document.querySelector('[data-pmkp-validate-all]').disabled")
    assert.deepEqual(personalValidationCalls,['access','preview','reconcile','preview','validate','preview'])
    assert.equal(personalValidationValidated,true)
    personalValidationOwner=false
    await login('ADMIN',false)
    await wait("document.querySelector('[data-actionable-dashboard]')")
  })
  await wait("document.querySelector('[data-actionable-dashboard] .adHead')")
  await check('Realcost worker reads an actual synthetic XLSX and supports cancellation', async () => {
    await viewport(1366)
    // Canonical hash is independent of sidebar/capsule spatial preference.
    await evaluate("location.hash='#peningkatan-kinerja-klinis/realcost'")
    await wait("document.querySelector('.moduleEnter')?.dataset.workspaceContainer==='clinical'")
    await wait("Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='Lihat Audit Realcost'&&!b.disabled)")
    await clickText('button','Lihat Audit Realcost')
    const input = '.moduleEnter input[type=file][accept*=".xlsx"]'
    await wait(() => call(function (selector) { const input=document.querySelector(selector); return Boolean(input && !input.disabled) }, input), 'Workbook input enabled')
    const module = await import('exceljs-hardened')
    const ExcelJS = module.default ?? module
    const { REALCOST_COST_COMPONENTS } = await import('../lib/aureka/realcost-engine.ts')
    const book = new ExcelJS.Workbook()
    book.addWorksheet('Notes').getCell('A1').value = 'Synthetic note'
    const sheet = book.addWorksheet('Raw')
    sheet.addRow(['ADMISSION_DATE','DISCHARGE_DATE','INACBG','TARIF_INACBG','TARIF_RS','TOTAL_TARIF','LOS',...REALCOST_COST_COMPONENTS.map(c=>c.key)])
    for (let i=0;i<500;i++) sheet.addRow(['2026-01-01','2026-01-02','A',0,0,0,1,...REALCOST_COST_COMPONENTS.map(()=>0)])
    const encoded = Buffer.from(await book.xlsx.writeBuffer()).toString('base64')
    const select = () => call(function (selector, encoded) {
      const input=document.querySelector(selector)
      const data=new DataTransfer()
      data.items.add(new File([Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))],'synthetic.xlsx',{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}))
      input.files=data.files
      input.dispatchEvent(new Event('change',{bubbles:true}))
    }, input, encoded)
    await select()
    await wait("Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='Batalkan pembacaan') || document.body.innerText.includes('Pratinjau pemeriksaan workbook')")
    const cancelled = await evaluate("(()=>{const b=Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Batalkan pembacaan');if(b){b.click();return true}return false})()")
    if (cancelled) {
      await wait("document.body.innerText.includes('Pembacaan workbook dibatalkan')")
      await select()
    }
    await wait("document.body.innerText.includes('Pratinjau pemeriksaan workbook')",'Realcost Web Worker preview')
    assert.ok(await evaluate("Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='Impor 500 episode'&&!b.disabled)"))
    await clickText('button','Batalkan pratinjau')
    await wait("!document.body.innerText.includes('Pratinjau pemeriksaan workbook')")
    await evaluate("location.hash='#beranda'")
    await wait("document.querySelector('[data-actionable-dashboard] .adHead')")
  })
  await check('Patient directory aliases, exact pagination, header search, invalid RM, and lazy drawer', async () => {
    await viewport(1366)
    await evaluate("location.hash='#beranda'")
    await wait("document.querySelector('[data-actionable-dashboard]')")
    const start = requests.length
    await evaluate("location.hash='#pasien/register-pasien/ikhtisar'")
    await wait("document.querySelectorAll('.piTable .piRow').length === 25")
    assert.equal(await evaluate('location.hash'), '#pasien/register-pasien/direktori-pasien')
    assert.equal(requests.slice(start).filter(request => request.method === 'POST' && request.resource === 'aureka_patient_directory_page').length, 1)
    assert.ok(!requests.slice(start).some(request => /aureka_patient_index_(summary|overview)|aureka_patient_directory_detail/.test(request.resource)))
    assert.equal(await evaluate("document.querySelectorAll('.piTable thead th').length"), 5)
    assert.equal(await evaluate("document.querySelector('.piTitle .piPill').textContent"), '51')
    await clickText('.piFooter button', 'Berikutnya')
    await wait("document.querySelector('.piTable tbody').textContent.includes('UI-RM-026')")
    assert.equal(await evaluate("document.querySelectorAll('.piTable .piRow').length"), 25)
    await click('.arcticQuickTrigger')
    await wait("document.querySelector('#workspaceGlobalSearchInput')")
    const searchStart = requests.length
    await fill('#workspaceGlobalSearchInput', 'Pasien Sintetis 5')
    await fill('#workspaceGlobalSearchInput', 'Pasien Sintetis 51')
    await wait("document.querySelector('.piTable tbody').textContent.includes('UI-RM-051')")
    assert.equal(await evaluate("document.querySelectorAll('.piTable .piRow').length"), 1)
    assert.equal(requests.slice(searchStart).filter(request => request.method === 'POST' && request.resource === 'aureka_patient_directory_page').length, 1)
    assert.match(await evaluate("document.querySelector('.piFooter').textContent"), /Halaman 1 \/ 1/)
    await clickText('.commandApplyFilter', 'Terapkan filter')
    await wait("!document.querySelector('.akModalRoot')")
    await click('.piReset')
    await wait("document.querySelectorAll('.piTable .piRow').length === 25")
    failInvalidRm = true
    try {
      await click('.piChip')
      await wait("document.querySelector('.piWrap [role=alert]')")
      assert.equal(await evaluate("document.querySelectorAll('.piTable .piRow').length"), 0)
    } finally { failInvalidRm = false }
    await clickText('.piWrap [role=alert] button', 'Muat ulang')
    await wait("document.querySelector('.piTable tbody').textContent.includes('INVALID-RM')")
    await click('.piRow .piRm')
    await wait("document.querySelector('.ptDiag')?.textContent.includes('Diagnosis sintetis lengkap')")
    await wait("document.querySelector('.ptMeta')?.textContent.includes('Dokter Sintetis')")
    assert.equal(requests.slice(start).filter(request => request.method === 'POST' && request.resource === 'aureka_patient_directory_detail').length, 1)
    await key('Escape')
    await click('.piReset')
    await wait("document.querySelectorAll('.piTable .piRow').length === 25")
    await evaluate("Promise.all(document.querySelector('.piWrap').getAnimations({subtree:true}).map(animation => animation.finished.catch(() => {})))")
    await screenshot('arctic-patient-directory')
    await click('.workspaceThemeButton')
    await viewport(390, 844)
    await wait("innerWidth === 390 && !!document.querySelector('.materialMobileDock')")
    assert.equal(await evaluate("getComputedStyle(document.querySelector('.piTable thead')).position"), 'sticky')
    assert.equal(await evaluate("getComputedStyle(document.querySelector('.piTable .piRow')).display"), 'table-row')
    assert.ok(await evaluate("document.querySelector('.piWrap').getBoundingClientRect().right <= innerWidth + 1"))
    await screenshot('arctic-patient-directory-mobile')
    await viewport(1366)
    await wait("innerWidth === 1366 && !document.querySelector('.materialMobileDock')")
    await click('.workspaceThemeButton')
    await evaluate("location.hash='#beranda'")
    await wait("document.querySelector('[data-actionable-dashboard]')")
  })
  await check('ICD-10 route maps episodes, keeps the same table for aggregate access, and retries a missing RPC', async () => {
    const start = requests.length
    await evaluate("location.hash='#pasien/register-pasien/pola-perawatan'")
    await wait("document.querySelector('.dpjpIcdTable tbody')?.textContent.includes('P07.1')")
    assert.equal(await evaluate('location.hash'), '#pasien/register-pasien/pola-perawatan/icd')
    assert.equal(requests.slice(start).filter(r=>r.method==='POST'&&r.resource==='aureka_dpjp_icd10_workspace').length, 1)
    for (const code of ['P05.9', 'D56.1', 'I50.9', 'N18.9']) {
      assert.ok(await evaluate(`document.querySelector('.dpjpIcdTable tbody').textContent.includes('${code}')`), code)
    }
    await clickText('.dpjpIcdScope button', 'Diagnosis utama')
    await wait("document.querySelectorAll('.dpjpIcdTable tbody tr').length === 1")
    await clickText('.dpjpIcdScope button', 'Semua diagnosis')
    await clickText('.dpjpIcdTable button', 'P05.9')
    await wait("document.querySelector('.dpjpIcdDrawer')?.textContent.includes('KMK / IUGR')")
    await clickText('.dpjpIcdDrawerNav button', 'Daftar pasien')
    await wait("document.querySelector('.dpjpIcdDrawer')?.textContent.includes('ICD-FIXTURE-1')")
    await key('Escape')
    await click('.arcticQuickTrigger')
    await wait("document.querySelector('#workspaceGlobalSearchInput')")
    await fill('#workspaceGlobalSearchInput', 'thallasemia')
    await wait("document.querySelectorAll('.dpjpIcdTable tbody tr').length === 1")
    await fill('#workspaceGlobalSearchInput', '')
    await clickText('.commandApplyFilter', 'Terapkan filter')
    await wait("document.querySelectorAll('.dpjpIcdTable tbody tr').length > 1")
    await clickText('.dpjpIcdTable button', 'Belum terpetakan')
    await wait("document.querySelector('.dpjpIcdOverride input[name=code]')")
    await fill('.dpjpIcdOverride input[name=code]', 'A01.0')
    await clickText('.dpjpIcdOverride button', 'Simpan koreksi')
    await wait("document.querySelector('.dpjpIcdDrawer h2')?.textContent.includes('Typhoid fever')")
    await clickText('.dpjpIcdOverride button', 'Reset')
    await key('Escape')
    await wait("!document.querySelector('.dpjpIcdDrawer')")
    icdMode = 'summary'
    await clickText('.dpjpIcdActions button', 'Muat ulang')
    await wait("document.querySelector('.dpjpIcdWorkspace [role=status]')?.textContent.includes('memerlukan izin klinis')")
    assert.equal(await evaluate("document.querySelector('.dpjpIcdTable tbody').textContent.includes('P07.1')"), true)
    assert.equal(await evaluate("document.querySelector('.dpjpIcdTable tbody button')"), null)
    icdMode = 'missing'
    await clickText('.dpjpIcdActions button', 'Muat ulang')
    await wait("document.querySelector('.dpjpIcdWorkspace [role=alert]')?.textContent.includes('belum tersedia')")
    assert.equal(requests.slice(start).filter(r=>r.method==='POST'&&r.resource==='aureka_multidiagnosis_case_mix').length, 1)
    icdMode = 'episodes'
    await clickText('.dpjpIcdActions button', 'Muat ulang')
    await wait("document.querySelector('.dpjpIcdTable tbody')?.textContent.includes('D56.1')")
    await screenshot('icd10-dpjp-workspace')
    await viewport(390, 844)
    await wait("innerWidth === 390 && !!document.querySelector('.materialMobileDock')")
    await layout('ICD-10 mobile')
    await screenshot('icd10-dpjp-mobile')
    await viewport(1366)
    await evaluate("location.hash='#beranda'")
    await wait("document.querySelector('[data-actionable-dashboard]')")
  })
  if (currentSmoke) {
    await check('three adaptive themes in both appearances change canvas and header and survive reload',async()=>{
      const cases=[
        ['alkadrie','rgb(246, 248, 247)','rgb(255, 255, 255)','terang'],
        ['alkadrie','rgb(11, 20, 16)','rgb(20, 32, 26)','gelap'],
        ['minimalis','rgb(248, 250, 252)','rgb(255, 255, 255)','terang'],
        ['minimalis','rgb(9, 9, 11)','rgb(20, 20, 22)','gelap'],
        ['modern','rgb(243, 246, 251)','rgb(16, 34, 61)','terang'],
        ['modern','rgb(10, 17, 32)','rgb(13, 24, 43)','gelap']
      ]
      for(const [theme,canvas,topbar,mode] of cases){
        await click('#spatial-settings-trigger')
        await click('[data-theme-option="'+theme+'"]')
        await clickText('[aria-label="Mode tampilan"] button',mode==='gelap'?'Gelap':'Terang')
        await wait(()=>call(function(theme,mode){return document.documentElement.dataset.theme===theme&&document.documentElement.dataset.mode===mode&&localStorage.getItem('aureka-theme')===theme},theme,mode))
        await clickText('.spatialSettingsFooter button','Selesai')
        const actual=await evaluate("({canvas:getComputedStyle(document.querySelector('.workspaceRoot')).backgroundColor,topbar:getComputedStyle(document.querySelector('.workspaceHeaderBar')).backgroundColor})")
        assert.deepEqual(actual,{canvas,topbar})
        const motif=await evaluate(`(()=>{const el=document.querySelector('.corakInsangProfile'),p=el?.parentElement;if(!el||!p)return null;const r=el.getBoundingClientRect(),b=p.getBoundingClientRect(),style=getComputedStyle(el);return{count:document.querySelectorAll('[class*="corakInsang"]').length,parent:p.classList.contains('workspaceHeaderProfile'),contained:r.left>=b.left-1&&r.right<=b.right+1&&r.top>=b.top-1&&r.bottom<=b.bottom+1,visible:r.width>0&&r.height>0,opacity:Number(style.opacity),pointer:style.pointerEvents,ink:style.getPropertyValue('--insang-ink').trim(),detail:style.getPropertyValue('--insang-detail').trim()}})()`)
        assert.ok(motif?.count===1&&motif.parent&&motif.contained&&motif.visible&&motif.pointer==='none'&&motif.opacity>=.1&&motif.opacity<=.2,JSON.stringify(motif))
        const expectedInsang={'alkadrie/terang':['#087a3c','#b58a16'],'alkadrie/gelap':['#4ade80','#ffc810'],'minimalis/terang':['#71717a','#a1a1aa'],'minimalis/gelap':['#a1a1aa','#d4d4d8'],'modern/terang':['#93bbff','#60a5fa'],'modern/gelap':['#93bbff','#60a5fa']}
        assert.deepEqual([motif.ink,motif.detail],expectedInsang[theme+'/'+mode])
        await screenshot('theme-'+theme+'-'+mode)
        // Actual compact left/right rails: active and inactive glyphs must share
        // the same 20px geometry, centered independently of the corner marker.
        const savedPosition=await evaluate("document.querySelector('.workspaceRoot').dataset.spatialPosition")
        const savedMode=await evaluate("document.querySelector('.workspaceRoot').dataset.spatialMode")
        for(const [position,label] of [['left','Kiri'],['right','Kanan']]){
          await spatialSettings({position:label,mode:'Compact'})
          await wait(()=>call(function(position){const nav=document.querySelector('.spatialNavigation');return nav?.dataset.position===position&&nav?.dataset.mode==='compact'},position),'Compact rail '+position)
          for(const width of [1366,820]){
            await viewport(width)
            await wait(()=>call(function(width){return innerWidth===width},width),'Rail viewport '+width)
            await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
            const geometry=await call(function(){
              const nav=document.querySelector('.spatialNavigation')
              const strip=nav.querySelector('.arcticCategoryStrip')
              const stripRect=strip.getBoundingClientRect()
              const buttons=[...strip.querySelectorAll('.spatialCategoryNode>button[data-arctic-category]')].filter(b=>b.getClientRects().length)
              const problems=[]
              const shell=document.querySelector('.workspaceRoot'),header=document.querySelector('.workspaceHeaderBar'),navStyle=getComputedStyle(nav)
              const expectedRail=document.createElement('span');expectedRail.style.color=getComputedStyle(document.documentElement).getPropertyValue('--clinical-rail');document.body.append(expectedRail)
              const railColor=getComputedStyle(expectedRail).color;expectedRail.remove()
              if(navStyle.backgroundColor!==railColor||navStyle.backgroundColor===getComputedStyle(shell).backgroundColor||navStyle.backgroundColor===getComputedStyle(header).backgroundColor)problems.push('Sidebar surface is not distinct from shell and header')
              if(parseFloat(nav.dataset.position==='left'?navStyle.borderRightWidth:navStyle.borderLeftWidth)<1)problems.push('Sidebar divider missing')
              for(const button of buttons){
                const r=button.getBoundingClientRect(),icon=button.querySelector('.spatialGlyph'),g=icon?.getBoundingClientRect()
                const active=button.getAttribute('aria-current')==='true',marker=getComputedStyle(button,'::after')
                const name=button.dataset.arcticCategory
                if(!g||Math.abs(g.width-20)>1||Math.abs(g.height-20)>1||Math.abs((g.left+g.right-r.left-r.right)/2)>1||Math.abs((g.top+g.bottom-r.top-r.bottom)/2)>1)problems.push(name+' icon clipped or shifted')
                if(r.width<43||r.height<43||r.left<stripRect.left-1||r.right>stripRect.right+1)problems.push(name+' target clipped')
                if(active&&(marker.position!=='absolute'||marker.pointerEvents!=='none'||marker.content==='none'))problems.push(name+' active marker participates in layout')
              }
              return {count:buttons.length,active:buttons.filter(b=>b.getAttribute('aria-current')==='true').length,problems}
            })
            assert.ok(geometry.count>=4&&geometry.active===1, 'Compact rail categories unavailable '+JSON.stringify(geometry))
            assert.deepEqual(geometry.problems,[],theme+'/'+mode+' '+position+' '+width+'px')
            if(width===1366)await screenshot('compact-rail-'+theme+'-'+mode+'-'+position)
          }
        }
        await viewport(1366)
        await spatialSettings({position:({left:'Kiri',right:'Kanan',top:'Atas',bottom:'Bawah'})[savedPosition],mode:({expanded:'Expanded',compact:'Compact',hidden:'Hidden'})[savedMode]})
      }
      await send('Page.reload')
      await wait("document.querySelector('.workspaceHeaderBar') && document.documentElement.dataset.theme==='modern' && document.documentElement.dataset.mode==='gelap'")
      assert.equal(await evaluate("localStorage.getItem('aureka-theme')"),'modern')
      assert.equal(await evaluate("localStorage.getItem('aureka-mode-preference')"),'gelap')
      await click('#spatial-settings-trigger')
      await click('[data-theme-option="alkadrie"]')
      await clickText('[aria-label="Mode tampilan"] button','Terang')
      await clickText('.spatialSettingsFooter button','Selesai')
    })
    await check('narrow phone header and short visible dialog remain usable in both themes', async () => {
      const originalMode=await evaluate('document.documentElement.dataset.mode')
      const chooseTheme=async mode=>{await click('#spatial-settings-trigger');await clickText('[aria-label="Mode tampilan"] button',mode==='gelap'?'Gelap':'Terang');await clickText('.spatialSettingsFooter button','Selesai');await wait(()=>call(function(mode){return document.documentElement.dataset.mode===mode},mode),'Theme '+mode)}
      for(const mode of ['terang','gelap']){
        if(await evaluate('document.documentElement.dataset.mode')!==mode)await chooseTheme(mode)
        await wait(()=>call(function(mode){return document.documentElement.dataset.mode===mode},mode),'Theme '+mode)
        for(const width of [320,360,390,412,430]){
          await viewport(width,844)
          await wait(()=>call(function(width){return innerWidth===width},width),'Narrow viewport '+width)
          await layout('Responsive header '+mode+' '+width)
          const oneRow=await evaluate(`(()=>{const h=document.querySelector('.workspaceHeaderBar').getBoundingClientRect(),b=document.querySelector('.arcticQuickTrigger').getBoundingClientRect();return h.height<=64&&b.width>=40&&b.height>=44&&b.right<=innerWidth})()`)
          assert.ok(oneRow,'Phone header must remain one row with a single 44px palette trigger')
          await click('.arcticQuickTrigger')
          await clickText('.commandScope button','Data halaman')
          await wait("document.querySelector('#workspaceGlobalSearchInput')?.getBoundingClientRect().width>=70")
          assert.equal(await evaluate("document.querySelectorAll('.akModal input[type=search]').length"),1)
          await key('Escape')
          await wait("!document.querySelector('.akModalRoot')")

        }
        await viewport(360,844)
        await click('.arcticQuickTrigger')
        await wait("document.querySelector('.akModalRoot') && document.querySelector('#arctic-module-query')")
        await viewport(360,330)
        await wait("document.querySelector('.akModalRoot').style.getPropertyValue('--ak-visible-height') && visualViewport.height<=331")
        await screenshot('responsive-short-dialog-'+mode)
        assert.ok(await evaluate(`(()=>{const root=document.querySelector('.akModalRoot').getBoundingClientRect(),panel=document.querySelector('.akModal').getBoundingClientRect(),close=document.querySelector('.akModalClose').getBoundingClientRect(),body=document.querySelector('.akModalBody');return root.height<=visualViewport.height+1&&panel.top>=root.top-1&&panel.bottom<=root.bottom+1&&close.height>=44&&close.bottom<=panel.bottom+1&&body.clientHeight>0})()`),'Short dialog clipped')
        await key('Escape')
        await wait("!document.querySelector('.akModalRoot')")
        await viewport(1366)
      }
      if(await evaluate('document.documentElement.dataset.mode')!==originalMode)await chooseTheme(originalMode)
      await wait(()=>call(function(mode){return document.documentElement.dataset.mode===mode},originalMode),'Restore theme')
    })
    await check('all twelve primary workspaces fit all six palettes across four viewports', async () => {
      const destinations = [
        ['#beranda', 'home'], ['#nara-ai', 'nara'], ['#pasien/register-pasien/direktori-pasien', 'patients'],
        ['#indikator-mutu/form-logbook', 'quality'], ['#peningkatan-kinerja-klinis/clinical-pathway', 'clinical'],
        ['#keselamatan-pasien/incidents', 'safety'], ['#manajemen-risiko/register', 'risk'],
        ['#analitik-rumah-sakit', 'insights'], ['#program/recommendations', 'analytics'],
        ['#sekretariat/register', 'secretariat'], ['#sumber-daya-manusia/team', 'staff'], ['#pengaturan/profile', 'settings'],
      ]
      const families=['alkadrie','minimalis','modern']
      const modes=['terang','gelap']
      const widths=[1440,820,390,320]
      const choose=async(theme,mode)=>{
        await viewport(1366)
        await wait("innerWidth===1366")
        await click('#spatial-settings-trigger')
        await click('[data-theme-option="'+theme+'"]')
        await clickText('[aria-label="Mode tampilan"] button',mode==='gelap'?'Gelap':'Terang')
        await wait(()=>call(function(theme,mode){return document.documentElement.dataset.theme===theme&&document.documentElement.dataset.mode===mode},theme,mode),'Palette '+theme+'/'+mode)
        await clickText('.spatialSettingsFooter button','Selesai')
        await wait("!document.querySelector('.spatialSettingsPanel')")
      }
      await send('Performance.enable')
      await send('DOM.enable')
      await send('CSS.enable')
      await send('CSS.startRuleUsageTracking')
      const initial=await send('Performance.getMetrics')
      try {
        for (const theme of families) for (const mode of modes) {
          await choose(theme,mode)
          for (const width of widths) {
            await viewport(width)
            await wait(()=>call(function(width){return innerWidth===width},width),'Matrix viewport '+width)
            for (const [hash,module] of destinations) {
              const start=performance.now()
              await call(function(hash){location.hash=hash;window.scrollTo({top:0,behavior:'instant'})},hash)
              await wait(()=>call(function(module){return document.querySelector('.moduleEnter')?.dataset.workspaceContainer===module},module),module)
              await wait("!document.querySelector('.moduleEnter > .aurekaAsyncState.loading')")
              if (module === 'nara') {
                await wait("document.querySelector('.moduleEnter .naraCompactHeader .naraLiveFace .naraDot')")
                assert.ok(await evaluate("(()=>{const h=document.querySelector('.naraCompactHeader'),face=h.querySelector('.naraLiveFace'),r=face.getBoundingClientRect();return h.getBoundingClientRect().height<=56.5&&Math.abs(r.width-36)<.5&&Math.abs(r.height-36)<.5&&r.left>=-1&&r.right<=innerWidth+1&&h.querySelectorAll('button').length===2})()"),'NARA header must fit 56px and show a 36px mascot with two actions')
                assert.ok(await evaluate("!document.querySelector('.moduleEnter :is(.naraLiveActions,.naraTrace,.naraRouting,.naraEngineBadge)')"),'Studio should omit system controls')
              }
              await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
              const readyMs=Math.round(performance.now()-start)
              await layout(`${module} ${theme}/${mode} ${width}px`)
              if(module==='nara'){
                assert.ok(await evaluate("(()=>{const f=document.querySelector('.moduleEnter .tanyaComposer'),input=f?.querySelector('input[type=file]'),text=f?.querySelector('textarea'),clip=f?.querySelector('.naraAttachButton');if(!f||!input?.hidden||!text||!clip||getComputedStyle(f).position!=='sticky')return false;const r=f.getBoundingClientRect();return [text,clip,...f.querySelectorAll('.naraModuleChip,.naraUnitChip,[type=submit]')].every(e=>{const a=e.getBoundingClientRect();return a.width>0&&a.left>=r.left-1&&a.right<=r.right+1&&a.right<=innerWidth+1})})()"),'NARA sticky composer and compact actions must fit their container')
                if(width<=768){
                  await click('.moduleEnter .naraUnitChip')
                  await wait("document.querySelector('.moduleEnter [aria-label=\"Pilih konteks ruangan\"]')")
                  await layout(`NARA open unit picker ${theme}/${mode} ${width}px`)
                  await click('.moduleEnter .naraUnitChip')
                }
              }
              const state=await evaluate("({theme:document.documentElement.dataset.theme,mode:document.documentElement.dataset.mode,canvas:getComputedStyle(document.querySelector('.workspaceRoot')).backgroundColor,header:getComputedStyle(document.querySelector('.workspaceHeaderBar')).backgroundColor})")
              assert.equal(state.theme,theme)
              assert.equal(state.mode,mode)
              const palette=await evaluate("(()=>{const s=getComputedStyle(document.documentElement),rgb=v=>{const e=document.createElement('span');e.style.color=v;document.body.append(e);const color=getComputedStyle(e).color;e.remove();return color};return {canvas:rgb(s.getPropertyValue(document.querySelector('.moduleEnter')?.dataset.workspaceContainer==='nara'?'--theme-canvas-bg':'--clinical-canvas').trim()),header:rgb(s.getPropertyValue('--theme-topbar-bg').trim())}})()")
              assert.equal(state.canvas,palette.canvas,'Canvas token mismatch '+module)
              assert.equal(state.header,palette.header,'Header token mismatch '+module)
              themeMatrix.push({theme,mode,width,module,readyMs,...state})
              if(width===1440||width===390)await screenshot(`matrix-${theme}-${mode}-${module}-${width}`)
            }
          }
        }
        assert.equal(themeMatrix.length,families.length*modes.length*widths.length*destinations.length)
      } finally {
        const final=await send('Performance.getMetrics')
        const usage=await send('CSS.stopRuleUsageTracking')
        const metricMap=entries=>Object.fromEntries(entries.map(({name,value})=>[name,value]))
        const before=metricMap(initial.metrics),after=metricMap(final.metrics)
        const times=themeMatrix.map(x=>x.readyMs).sort((a,b)=>a-b)
        const percentile=q=>times.length?times[Math.min(times.length-1,Math.ceil(q*times.length)-1)]:null
        themePerformance={scope:'isolated Chromium; fixture data; harness navigation latency, not field Web Vitals',caseCount:times.length,medianReadyMs:percentile(.5),p95ReadyMs:percentile(.95),maxReadyMs:percentile(1),layoutCountDelta:after.LayoutCount-before.LayoutCount,layoutDurationSeconds:after.LayoutDuration-before.LayoutDuration,scriptDurationSeconds:after.ScriptDuration-before.ScriptDuration,jsHeapUsedBytes:after.JSHeapUsedSize,observedRuleRanges:usage.ruleUsage.length,usedRuleRanges:usage.ruleUsage.filter(r=>r.used).length}
        writeFileSync(`${artifacts}/theme-matrix.json`,JSON.stringify({cases:themeMatrix,performance:themePerformance},null,2))
        console.log('Theme matrix performance:',JSON.stringify(themePerformance))
        await send('CSS.disable')
        await send('Performance.disable')
      }
      await choose('alkadrie','terang')
      await evaluate("location.hash='#beranda'")
      await wait("document.querySelector('[data-actionable-dashboard]')||(location.hash!=='#beranda'?(location.hash='#beranda'):dispatchEvent(new HashChangeEvent('hashchange')),false)",'Dashboard after hash')
    })
    await check('dashboard links to incident register without validation work queues', async () => {
      await wait("Array.from(document.querySelectorAll('.adList button')).some(b=>b.querySelector('strong')?.textContent==='IKP masih draf')")
      assert.equal(await evaluate("Boolean(document.querySelector('[data-actionable-dashboard] .adAdministration,[data-actionable-dashboard] .adMode input'))"),false)
      assert.ok(await evaluate("document.querySelector('.adOverview').textContent.includes('Data tercatat')"))
      assert.equal(await evaluate("Array.from(document.querySelectorAll('.adList button')).some(b=>b.textContent.includes('Logbook menunggu validasi')||b.textContent.includes('Logbook layak validasi massal'))"),false)
      assert.ok(await evaluate(`(()=>{const group=document.querySelector('.adActionFilters'),buttons=[...group.querySelectorAll('button')];return getComputedStyle(group).flexWrap==='nowrap'&&buttons.every(b=>getComputedStyle(b).whiteSpace==='nowrap'&&Math.abs(b.offsetTop-buttons[0].offsetTop)<=1)})()`),'Queue filters must be one non-wrapping row')
      for(const [label,status] of [['Perlu tindakan','attention'],['Belum tersedia','unknown'],['Nihil','clear']]){
        await clickText('.adActionFilters button',label)
        await wait(()=>call(function(label){return Array.from(document.querySelectorAll('.adActionFilters button')).some(b=>b.textContent.includes(label)&&b.getAttribute('aria-pressed')==='true')},label),'Action filter '+label)
        const counts=await call(function(status){const panel=document.querySelector('.adActionPanel'),active=panel.querySelector('.adActionFilters button[aria-pressed=true]'),rows=Array.from(panel.querySelectorAll('.adList button'));return {count:Number(active.querySelector('b').textContent),rows:rows.length,consistent:rows.every(b=>b.dataset.actionStatus===status)}},status)
        assert.ok(counts.consistent && counts.count===counts.rows,JSON.stringify(counts))
      }
      await clickText('.adActionFilters button','Semua')
      await wait("document.querySelector('.adActionFilters button:first-child').getAttribute('aria-pressed')==='true'")
      await evaluate("Array.from(document.querySelectorAll('.adList button')).find(b=>b.querySelector('strong')?.textContent==='IKP masih draf').click()")
      await wait("document.querySelector('#ps-register-status')?.value==='draft' && document.querySelector('#ps-register-year')?.value==='2026'")
      await evaluate("location.hash='#beranda'")
      // Perpindahan hash bisa tertelan bila transisi tampilan modul sebelumnya belum selesai; picu ulang hashchange sampai dashboard tampil.
      await wait("document.querySelector('[data-actionable-dashboard]')||(location.hash!=='#beranda'?(location.hash='#beranda'):dispatchEvent(new HashChangeEvent('hashchange')),false)",'Dashboard after register')
      assert.equal(await evaluate("Boolean(document.querySelector('[data-actionable-dashboard] .adAdministration'))"),false)
    })
    await check('2026 centrally managed reporting is not treated as missing PIC compliance', async () => {
      const dashboard='[data-actionable-dashboard]'
      await wait("document.querySelector('[data-actionable-dashboard]')")
      assert.equal(await evaluate("document.querySelector('[data-actionable-dashboard] .adKpis')?.textContent.includes('PIC sudah melapor')"),false)
      assert.equal(await evaluate("Array.from(document.querySelectorAll('.adList button')).some(b=>b.textContent.includes('PIC belum melapor'))"),false)
      await wait("document.querySelector('[data-actionable-dashboard] .adKpis')?.textContent.includes('Draf · belum dilaporkan')")
      assert.equal(await evaluate("document.querySelector('[data-actionable-dashboard] .adCard:last-child .adValue')?.textContent"),'0')
      const before=requests.filter(r=>r.resource==='aureka_actionable_pic_month').length
      await evaluate("location.hash='#indikator-mutu/monitoring/kinerja-pic'")
      await wait("document.querySelector('[data-pic-transition]')")
      assert.equal(requests.filter(r=>r.resource==='aureka_actionable_pic_month').length,before)
      await evaluate("location.hash='#beranda'")
      await wait("document.querySelector('[data-actionable-dashboard]')")
      // Advance only the browser clock in this synthetic session, then restore it.
      await evaluate(`(()=>{const Native=Date;window.__nativePicDate=Native;window.Date=new Proxy(Native,{construct(t,args){return Reflect.construct(t,args.length?args:['2027-01-02T00:00:00+07:00'])},get(t,k){return Reflect.get(t,k)}})})()`)
      try{
        await clickText(dashboard+' .adHead button','Segarkan data')
        await wait("document.querySelector('[data-actionable-dashboard] .adKpis')?.textContent.includes('1 / 2')")
        assert.equal(await evaluate("Boolean(document.querySelector('[data-pmkp-transition]'))"),false)
        failDashboardPic=true
        await clickText(dashboard+' .adHead button','Segarkan data')
        await wait("document.querySelector('[data-actionable-dashboard] .adKpis .adValue')?.textContent==='Belum tersedia'")
        await wait("document.querySelector('.adSourceStatus [role=status]')?.textContent.includes('gagal dibaca') && document.querySelector('.adSourceStatus [data-state=error]')")
        failDashboardPic=false
        await clickText('.adSourceSummary button','Coba lagi')
        await wait("document.querySelector('[data-actionable-dashboard] .adKpis')?.textContent.includes('1 / 2')")
        await clickText(dashboard+' .adList button','PIC belum melapor')
        await wait("document.querySelector('.adPicMonitor tbody')?.textContent.includes('PIC Belum Melapor Uji')")
        assert.equal(await evaluate("document.querySelector('.adPicMonitor select')?.value"),'missing')
        assert.equal(await evaluate("document.querySelector('.adPicMonitor tbody tr')?.textContent.includes('PIC Melapor Uji')"),false)
      }finally{
        failDashboardPic=false
        await evaluate("window.Date=window.__nativePicDate;delete window.__nativePicDate;location.hash='#beranda'")
      }
      await wait("document.querySelector('[data-actionable-dashboard]')")
    })
    await check('canonical navigation opens the quality workspace', async () => {
      const trigger = '[data-arctic-category="quality_patient_safety"]'
      const entry = '.spatialChildren:not([hidden]) button[title="Indikator Mutu"], .arcticMegaMenu [data-arctic-destination="quality_indicators"]'
      if (!await call(function (selector) { return Boolean(document.querySelector(selector)) }, entry)) await click(trigger)
      await wait(() => call(function (selector) { return Boolean(document.querySelector(selector)) }, entry), 'Navigation entry')
      await click(entry)
      await wait("document.querySelector('.moduleEnter')?.dataset.workspaceContainer === 'quality'")
      await wait("!document.querySelector('.moduleEnter > .aurekaAsyncState.loading')")
      assert.match(await evaluate('location.hash'), /^#indikator-mutu/)
      await layout('Indikator Mutu')
      await evaluate("location.hash = '#beranda'")
      await wait("document.querySelector('[data-actionable-dashboard]')")
    })
    await check('logbook unit directory search filters real authorized rooms and restores results', async()=>{
      await evaluate("location.hash='#indikator-mutu/form-logbook'")
      await wait("document.querySelector('#aq-room-overview-search') && document.querySelector('.aqRoomOverviewCard')")
      await evaluate("document.querySelector('#aq-room-overview-search').scrollIntoView({block:'center'})")
      await wait("(()=>{const e=document.querySelector('#aq-room-overview-search'),r=e?.getBoundingClientRect();return r&&r.width>=120&&r.height>=44&&getComputedStyle(e).visibility==='visible'&&document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===e})()",'Logbook search physically visible and clickable')
      const total=await evaluate("document.querySelectorAll('.aqRoomOverviewCard').length")
      assert.ok(total>0)
      const first=await evaluate("document.querySelector('.aqRoomOverviewName strong').textContent")
      await fill('#aq-room-overview-search',first)
      await wait("document.querySelector('.aqRoomOverviewCard')")
      assert.ok(await evaluate("Array.from(document.querySelectorAll('.aqRoomOverviewName strong')).every(el=>el.textContent.toLocaleLowerCase('id-ID').includes(document.querySelector('#aq-room-overview-search').value.toLocaleLowerCase('id-ID')))"))
      await fill('#aq-room-overview-search','zzzzzz-no-room-zzzzzz')
      await wait("document.querySelector('.aqRoomOverviewResult').textContent.startsWith('0 dari')")
      assert.equal(await evaluate("document.querySelectorAll('.aqRoomOverviewCard').length"),0)
      await clickText('.aqRoomOverviewSearch button','Hapus')
      await wait(()=>call(function(total){return document.querySelectorAll('.aqRoomOverviewCard').length===total},total),'restore all rooms')
      await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
      await screenshot('reconstructed-logbook-unit-directory')
      await evaluate("location.hash='#beranda'")
      await wait("document.querySelector('[data-actionable-dashboard]')")
    })
    await check('staff picker selects an eligible candidate by keyboard without submitting', async () => {
      const writes = requests.filter(request => request.resource === 'staff_team_assignments' && request.method === 'POST').length
      await evaluate("location.hash = '#sumber-daya-manusia/team'")
      await wait("Array.from(document.querySelectorAll('.moduleEnter button')).some(button=>button.textContent==='Lihat Tim dan Penugasan')")
      await clickText('.moduleEnter button', 'Lihat Tim dan Penugasan')
      await wait("document.querySelector('.stForm [role=combobox]') && !document.querySelector('.stForm [role=combobox]').disabled")
      const picker = '.stForm [role=combobox]'
      await call(function (selector) { document.querySelector(selector).focus() }, picker)
      await fill(picker, 'UI-STAF-002')
      await wait("document.querySelectorAll('.stPickerPopup [role=option]').length === 1")
      await key('ArrowUp')
      assert.equal(await evaluate("document.getElementById(document.activeElement.getAttribute('aria-activedescendant'))?.textContent.includes('Dokter Kandidat Uji')"), true)
      await key('Enter')
      await wait(() => call(function (selector) { return document.querySelector(selector)?.value === 'Dokter Kandidat Uji' }, picker), 'Candidate selection')
      assert.equal(requests.filter(request => request.resource === 'staff_team_assignments' && request.method === 'POST').length, writes)
      await evaluate("location.hash = '#beranda'")
      await wait("document.querySelector('[data-actionable-dashboard]')")
    })
    await check('data display preference is reversible and survives reload', async () => {
      await click('#spatial-settings-trigger')
      await wait("document.querySelector('.spatialSettingsAdvanced')")
      await click('.spatialSettingsAdvanced summary')
      await click('.spatialSettingsAdvanced input')
      await wait("document.querySelector('[data-arctic-preview=true]')")
      await clickText('.spatialSettingsFooter button', 'Selesai')
      await send('Page.reload')
      await wait("document.querySelector('[data-arctic-preview=true] [data-actionable-dashboard]')")
      await click('#spatial-settings-trigger')
      await wait("document.querySelector('.spatialSettingsAdvanced')")
      await click('.spatialSettingsAdvanced summary')
      await click('.spatialSettingsAdvanced input')
      await wait("!document.querySelector('[data-arctic-preview=true]')")
      await clickText('.spatialSettingsFooter button', 'Selesai')
      await wait("!document.querySelector('.spatialSettingsAdvanced')")
    })
    await check('dashboard and navigation dialog fit light and dark device widths', async () => {
      for (const width of [320,360,390,430,720,721,768,820,1024,1280,1440,1920]) {
        await viewport(width)
        await wait(() => call(function (width) { return innerWidth === width }, width), 'Viewport '+width)
        for (const mode of ['terang','gelap']) {
          if (await evaluate('document.documentElement.dataset.mode') !== mode){await click('#spatial-settings-trigger');await clickText('[aria-label="Mode tampilan"] button',mode==='gelap'?'Gelap':'Terang');await clickText('.spatialSettingsFooter button','Selesai')}
          await wait(() => call(function (mode) { return document.documentElement.dataset.mode === mode }, mode), 'Display mode '+mode)
          await layout(`Dashboard ${mode} ${width}px`)
          if (![320,768,1440].includes(width)) continue
          await evaluate("document.querySelector('#spatial-settings-trigger').focus()")
          await click('#spatial-settings-trigger')
          await wait("document.querySelector('[role=dialog] .spatialSettingsPanel')")
          assert.ok(await evaluate(`(()=>{const r=document.querySelector('[role=dialog]').getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1&&r.height<=innerHeight+1})()`), `Navigation dialog overflows at ${width}px in ${mode}`)
          await key('Escape')
          // Di HP tombol pengaturan disembunyikan (dibuka dari menu akun), jadi fokus tidak bisa kembali ke tombol itu.
          await wait("!document.querySelector('.spatialSettingsPanel') && document.activeElement.id==='spatial-settings-trigger'")
          await screenshot(`dashboard-${mode}-${width}`)
        }
      }
      await viewport(1366)
    })
  } else {
  await wait("document.querySelector('[data-actionable-dashboard] .adHead')")
  await check('default card capsule layout and remembered data-first opt-in', async () => {
    await wait("document.querySelector('[data-arctic-shell=continuum]') && !document.querySelector('[data-arctic-preview=true]')")
    assert.equal(await evaluate("Boolean(document.querySelector('aside.sidebar'))"),false)
    assert.ok(await evaluate("Boolean(document.querySelector('[data-actionable-dashboard]'))"),'Dashboard is independent of data-first preference')
    assert.equal(await evaluate("document.querySelector('[data-arctic-shell]').dataset.spatialPosition"),'left')
    await spatialSettings({preview:true})
    assert.equal(await evaluate("localStorage.getItem('aureka-data-first')"),'1')
    await send('Page.reload')
    await wait("document.querySelector('[data-arctic-shell=continuum][data-arctic-preview=true]') && document.querySelector('[data-actionable-dashboard]')")
    await leaveArctic()
    assert.equal(await evaluate("new URLSearchParams(location.search).has('nav')"),false)
  })
  await check('authenticated desktop frame', () => layout('Overview'))
  await screenshot('overview-1366')
  }
  await check('durable import summary jobs use actual server state and scoped export', async () => {
    await openImportOperations()
    const root='[data-arctic-operations-center]'
    const panel='[data-arctic-import-summary-jobs]'
    await wait(root&&"document.querySelector('[data-arctic-operations-center]')")
    await clickText(root+' button','Buka pusat operasi')
    if(await evaluate("Boolean(document.querySelector('[data-arctic-operations-center] select'))")){
      await fill(root+' select','1','HTMLSelectElement')
    }
    await wait("document.querySelector('[data-arctic-import-summary-jobs]')")
    await clickText(panel+' button','Buka pekerjaan server')
    await wait("document.querySelector('[data-arctic-import-summary-jobs]')?.textContent.includes('Belum ada pekerjaan')")
    await clickText(panel+' button','Antrekan ringkasan baru')
    await wait("document.querySelector('[data-arctic-import-summary-jobs]')?.textContent.includes('Dalam antrean')")
    assert.equal(summaryRequests.length,1)
    assert.equal(summaryJobScope.room,1)
    assert.equal(await evaluate("Boolean(document.querySelector('[data-arctic-import-summary-jobs] table')?.textContent.includes('Unduh CSV'))"),false)
    await clickText(panel+' button','Batalkan')
    await wait("document.querySelector('[data-arctic-import-summary-jobs] table')?.textContent.includes('Dibatalkan')")
    await clickText(panel+' button','Antrekan ringkasan baru')
    await wait("document.querySelector('[data-arctic-import-summary-jobs] table')?.textContent.includes('Dalam antrean')")
    assert.equal(summaryRequests.length,2)
    assert.notEqual(summaryRequests[0],summaryRequests[1])
    Object.assign(summaryJobs[0],{status:'completed',finished_at:'2026-11-29T00:01:00Z',result:{scope:'all_modes',sample_limit:50,sample_count:4,staging:1,validated:1,committed:2,cancelled:0,snapshot_at:'2026-11-29T00:01:00Z'}})
    await clickText(panel+' button','Muat ulang pekerjaan')
    await wait("document.querySelector('[data-arctic-import-summary-jobs] table')?.textContent.includes('4 batch')")
    await evaluate("window.summaryDownload={};window.summaryBlobFactory=URL.createObjectURL;window.summaryAnchorClick=HTMLAnchorElement.prototype.click;URL.createObjectURL=function(b){window.summaryDownload.text=b.text();return window.summaryBlobFactory.call(URL,b)};HTMLAnchorElement.prototype.click=function(){if(this.download){window.summaryDownload.filename=this.download;return}return window.summaryAnchorClick.call(this)}")
    try{
      await clickText(panel+' button','Unduh CSV')
      await wait("window.summaryDownload.filename")
      assert.match(await evaluate("window.summaryDownload.text"),/committed,2/)
      assert.match(await evaluate("window.summaryDownload.filename"),/^ringkasan-impor-mutu-1-\d{4}\.csv$/)
    }finally{await evaluate("URL.createObjectURL=window.summaryBlobFactory;HTMLAnchorElement.prototype.click=window.summaryAnchorClick;delete window.summaryDownload;delete window.summaryBlobFactory;delete window.summaryAnchorClick")}
    await clickText(root+' button','Tutup pusat operasi')
    await key('Escape')
  })
  await check('dialog shortcuts require a safe explicitly registered action', async () => {
    const result = await evaluate(`(()=>{
      const dialog=document.createElement('section')
      dialog.setAttribute('aria-modal','true')
      dialog.innerHTML='<form><input><button type="button">Terbitkan</button><button type="button" data-form-action="save">Simpan</button></form>'
      document.body.append(dialog)
      let published=0,saved=0
      const [publish,save]=dialog.querySelectorAll('button')
      publish.onclick=()=>published++
      save.onclick=()=>saved++
      const press=(key, extra={})=>dialog.querySelector('input').dispatchEvent(new KeyboardEvent('keydown',{key,ctrlKey:true,bubbles:true,cancelable:true,...extra}))
      press('Enter')
      press('s',{isComposing:true})
      press('s',{repeat:true})
      press('s')
      save.removeAttribute('data-form-action')
      press('s')
      dialog.remove()
      return {published,saved}
    })()`)
    assert.deepEqual(result, { published: 0, saved: 1 })
  })
  if (currentSmoke) {
    await check('dashboard honors the configured PIC permission across eight roles', async () => {
      for (const role of ['ADMIN','PMKP','MANAGEMENT','KABID','DIREKTUR','DEWAN_PENGAWAS','PIC','VALIDATOR']) {
        const requestStart = requests.length
        await login(role, false)
        await wait("document.querySelector('[data-actionable-dashboard] .adFooter [role=status]')?.textContent.includes('Data sesuai kewenangan')")
        assert.equal(await evaluate("Boolean(document.querySelector('[data-pmkp-transition]'))"),false,role)
        assert.equal(await evaluate("document.querySelector('[data-actionable-dashboard] .adKpis')?.textContent.includes('PIC sudah melapor')"),false,role)
        assert.equal(requests.slice(requestStart).some(request=>request.resource==='aureka_actionable_pic_month'),false,role)
        await layout('Dashboard ' + role)
        if (role === 'PMKP') {
          await clickText('[data-actionable-dashboard] .adKpis button', 'Indikator memenuhi standar')
          await wait("document.querySelector('.qraActions select')")
          assert.equal(await evaluate("document.querySelector('.qraActions select').value"), '', 'PMKP drill-down lost its hospital-wide scope')
          assert.match(await evaluate('location.hash'), /^#indikator-mutu\/hasil-capaian/)
          await fill('.qraActions select', '5', 'HTMLSelectElement')
          await wait("document.querySelector('.qraActions select').value==='5'")
          await fill('.qraActions select', '', 'HTMLSelectElement')
          await wait("document.querySelector('.qraActions select').value===''")
          assert.equal(await call(function (key) { return sessionStorage.getItem(key) }, 'aureka-quality-room:'+uid), 'all')
          await evaluate('window.beforeQualityScopeReload = true')
          await send('Page.reload')
          await wait("!window.beforeQualityScopeReload && document.querySelector('.qraActions button')?.textContent.includes('Muat ulang')")
          assert.equal(await evaluate("document.querySelector('.qraActions select').value"), '', 'PMKP all-units preference was lost on reload')
        }
        await click('.workspaceHeaderProfile')
        await wait("document.querySelector('.spatialAccountActions')")
        await clickText('.spatialAccountActions button', 'Keluar dari AUREKA')
        await wait("document.querySelector('.aurekaPublic')")
      }
    })
  }
  if (!currentSmoke) {
  await check('Arctic incident register puts data before optional intelligence', async () => {
    await enterArctic()
    await evaluate("location.hash = '#keselamatan-pasien/incidents'")
    await wait("document.querySelector('.psTable tbody')?.textContent.includes('UI-IKP-001')")
    await wait("document.querySelector('.ps [data-arctic-support=summary]') && document.querySelector('.ps [data-arctic-support=distribution]')")
    const tableBeforeSupport = await evaluate(`(()=>{const table=document.querySelector('.psTable');const panels=[...document.querySelectorAll('.ps [data-arctic-support], .ps .qrPanel')];return panels.length>=2&&panels.every(p=>Boolean(table.compareDocumentPosition(p)&Node.DOCUMENT_POSITION_FOLLOWING))})()`)
    assert.equal(tableBeforeSupport, true)
    assert.equal(await evaluate("document.querySelector('.ps [data-arctic-support=distribution]').open"), false)
    await fill('#ps-register-status', 'closed', 'HTMLSelectElement')
    await wait("document.querySelector('.psEmpty')?.textContent.includes('Tidak ada laporan sesuai filter')")
    await fill('#ps-register-status', 'all', 'HTMLSelectElement')
    await wait("document.querySelector('.psTable tbody')?.textContent.includes('UI-IKP-001')")
    await click('.ps [data-arctic-support=distribution] summary')
    await wait("document.querySelector('.ps [data-arctic-support=distribution]').open")
    await click('.ps [data-arctic-support=distribution] summary')
    await click('.psTable tbody button')
    await wait("document.querySelector('.psModalSheet')")
    await key('Escape')
    await wait("!document.querySelector('.psModalSheet')")
    assert.ok(await evaluate("Boolean(document.querySelector('[data-continuum-table-frame] [data-arctic-grid=incident]'))"),'Incident register uses shared solid data surface')
    assert.equal(await evaluate("getComputedStyle(document.querySelector('[data-arctic-grid=incident] thead th')).backgroundColor"),'rgb(237, 243, 249)')
    await screenshot('arctic-incident-register-1366')
    await wait("document.querySelector('#ps-register-qr .qrPanel')")
    await click('button[aria-controls="ps-register-qr"]')
    assert.equal(await evaluate("document.activeElement.id"), 'ps-register-qr')
    await evaluate('window.scrollTo(0,0)')
    await click('.workspaceThemeButton')
    await wait("document.documentElement.dataset.mode==='gelap'")
    assert.equal(await evaluate("document.querySelector('.psTable tbody').textContent.includes('UI-IKP-001')"), true)
    assert.equal(await evaluate("getComputedStyle(document.querySelector('[data-arctic-grid=incident] thead th')).backgroundColor"),'rgb(27, 43, 62)')
    await screenshot('arctic-incident-register-dark-1366')
    for (const width of [1024, 768, 390]) {
      await viewport(width)
      await wait(() => call(function (width) { return innerWidth === width }, width), 'Viewport '+width)
      const geometry = await evaluate(`(()=>{const region=document.querySelector('.ps .workspaceTableViewport');const r=region.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width,viewport:innerWidth}})()`)
      assert.ok(geometry.left>=-1 && geometry.right<=geometry.viewport+1 && geometry.width>0, 'Incident table clipped: '+JSON.stringify(geometry))
      assert.equal(await evaluate("document.querySelector('label[for=ps-register-status]').control.id"), 'ps-register-status')
      await screenshot('arctic-incident-register-dark-'+width)
    }
    await viewport(1366)
    await click('.workspaceThemeButton')
    await wait("document.documentElement.dataset.mode==='terang'")
    await evaluate("location.hash = '#beranda'")
    await wait("document.querySelector('[data-actionable-dashboard]')")
    await leaveArctic()
  })
  await check('Arctic opt-in shell keeps category ownership, keyboard dismissal and rollback', async () => {
    await enterArctic()
    await wait("document.querySelector('[data-arctic-shell=continuum]')")
    assert.equal(await evaluate("Boolean(document.querySelector('aside.sidebar,.workspaceNativeNavigation'))"), false)
    assert.equal(await evaluate("document.querySelectorAll('[data-arctic-category]').length"), 8)
    await click('[data-arctic-category=quality_patient_safety]')
    await wait("document.querySelector('[data-arctic-destination=patient_safety]')")
    assert.equal(await evaluate("document.querySelectorAll('.arcticCategoryStrip button[aria-controls]').length"),1)
    assert.equal(await evaluate("document.querySelector('.arcticCategoryStrip button[aria-expanded=true]').getAttribute('aria-controls')"),await evaluate("document.querySelector('.arcticMegaMenu').id"))
    await key('Escape')
    await wait("!document.querySelector('.arcticMegaMenu')")
    assert.equal(await evaluate("document.activeElement.dataset.arcticCategory"),'quality_patient_safety')
    await click('[data-arctic-category=quality_patient_safety]')
    await click('[data-arctic-destination=patient_safety]')
    await wait("document.querySelector('.moduleEnter')?.dataset.workspaceContainer==='safety'")
    await wait("document.querySelector('[data-arctic-category=quality_patient_safety]')?.getAttribute('aria-current')==='true'")
    await screenshot('arctic-shell-desktop')
    await viewport(390)
    await wait("innerWidth===390")
    // HP: Dashboard hanya satu modul, jadi tab langsung membuka dashboard tanpa menu pilihan.
    await click('[data-arctic-category=command_center]')
    await wait("document.querySelector('.moduleEnter')?.dataset.workspaceContainer==='home'&&!document.querySelector('.arcticMegaMenu')")
    await wait("document.querySelector('[data-actionable-dashboard]')")
    assert.ok(await evaluate("document.querySelector('[data-actionable-dashboard] h1').textContent.includes('Dashboard mutu')"))
    assert.ok(await evaluate("document.querySelector('[data-actionable-dashboard]').getBoundingClientRect().right<=innerWidth+1"),'Executive deck clipped on mobile')
    await screenshot('arctic-shell-mobile')
    for(const width of [320,360,390,412]){
      await viewport(width,844)
      await wait("innerWidth==="+width)
      await click('[data-arctic-category=quality_patient_safety]')
      await wait("document.querySelector('.arcticMegaMenu')")
      assert.equal(await evaluate("document.querySelector('[data-arctic-category=quality_patient_safety]').getAttribute('aria-controls')"),await evaluate("document.querySelector('.arcticMegaMenu').id"))
      assert.ok(await evaluate("document.querySelector('.arcticMegaHead button').getBoundingClientRect().width>=44 && document.querySelector('.arcticMegaHead button').getBoundingClientRect().height>=44"),'Category close must be a 44px touch target')
      assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth+1"),'Category bar overflow at '+width)
      await key('Escape')
      await wait("!document.querySelector('.arcticMegaMenu')")
    }
    await viewport(1366)
    await leaveArctic()
    await wait("document.querySelector('[data-arctic-shell=continuum]')&&!document.querySelector('[data-arctic-preview=true]')")
    assert.equal(await evaluate("new URLSearchParams(location.search).has('arctic')"),false)
    await wait("document.querySelector('[data-actionable-dashboard]')")
  })
  await check('Arctic session pins use actual section destinations and clear on rollback', async () => {
    await enterArctic()
    await wait("document.querySelector('[data-actionable-dashboard]')")
    await openQuickActions()
    await wait("document.querySelector('[data-arctic-pin-current]')")
    await click('[data-arctic-pin-current]')
    await wait("document.querySelector('[data-arctic-pin=\"home:\"]')")
    await evaluate("location.hash='#keselamatan-pasien/incidents'")
    await wait("document.querySelector('[data-continuum-archetype=data-grid]') && document.querySelector('.arcticGridFooter')")
    await openQuickActions()
    await wait("document.querySelector('[data-arctic-pin-current]')")
    await click('[data-arctic-pin-current]')
    await wait("document.querySelector('[data-arctic-pin=\"safety:incidents\"]')")
    await click('[data-arctic-pin=\"home:\"]')
    await wait("document.querySelector('.moduleEnter')?.dataset.workspaceContainer==='home'")
    await click('[data-arctic-pin=\"safety:incidents\"]')
    await wait("document.querySelector('.arcticGridFooter') && location.hash==='#keselamatan-pasien/incidents'")
    await openQuickActions()
    await wait("document.querySelector('[data-arctic-pin-left]')")
    await click('[data-arctic-pin-left]')
    await wait("document.querySelector('[data-arctic-pin]')?.dataset.arcticPin==='safety:incidents'")
    // Reorder, undo and redo through the real navigation controls.
    await click('[data-arctic-pin-undo]')
    await wait("document.querySelector('[data-arctic-pin]')?.dataset.arcticPin==='home:'")
    await click('[data-arctic-pin-redo]')
    await wait("document.querySelector('[data-arctic-pin]')?.dataset.arcticPin==='safety:incidents'")
    // Stub only the host clipboard, keeping the real URL construction and click handler.
    const originalLocation=await evaluate("location.href")
    await evaluate("(()=>{const u=new URL(location.href);u.searchParams.set('synthetic_private_filter','do-not-copy');history.replaceState(history.state,'',u);window.__arcticClipboard=[];window.__arcticClipboardDescriptor=Object.getOwnPropertyDescriptor(navigator,'clipboard');Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.__arcticClipboard.push(value)}}});return true})()")
    try{
      await click('[data-arctic-copy-page]')
      await wait("window.__arcticClipboard?.length===1")
      const copied=await evaluate("window.__arcticClipboard[0]")
      const expected=new URL(originalLocation)
      expected.search=''
      expected.hash='#keselamatan-pasien/incidents'
      assert.equal(copied,expected.href,'Clipboard must use only the authorized canonical page, not query parameters')
      await wait("document.querySelector('.arcticNavigationToast')?.textContent.includes('Tautan halaman disalin')")
    }finally{
      await call(function (originalLocation) { const d=window.__arcticClipboardDescriptor;if(d)Object.defineProperty(navigator,'clipboard',d);else delete navigator.clipboard;delete window.__arcticClipboard;delete window.__arcticClipboardDescriptor;history.replaceState(history.state,'',originalLocation);return true }, originalLocation)
    }
    await spatialSettings({mode:'Hidden'})
    await wait("document.querySelector('[data-spatial-mode=hidden]') && !document.querySelector('.arcticCategoryStrip') && document.querySelector('.arcticGridFooter')")
    await spatialSettings({mode:'Expanded'})
    await wait("document.querySelectorAll('[data-arctic-pin]').length===2")
    await openQuickActions()
    await wait("document.querySelector('[data-arctic-remember]')")
    await click('[data-arctic-remember]')
    await wait("sessionStorage.getItem('aureka:continuum:session:v1')")
    const snapshot=await evaluate("JSON.parse(sessionStorage.getItem('aureka:continuum:session:v1'))")
    assert.deepEqual(Object.keys(snapshot).sort(),['pins','scope','version'])
    assert.deepEqual(snapshot.pins,['safety:incidents','home:'])
    assert.match(snapshot.scope,/^[0-9a-f]{64}$/)
    await key('Escape')
    await send('Page.reload')
    await wait("document.querySelector('[data-arctic-shell=continuum][data-arctic-preview=true]') && document.querySelector('.arcticGridFooter')")
    await openQuickActions()
    await wait("document.querySelector('[data-arctic-restore]')")
    await click('[data-arctic-restore]')
    await wait("document.querySelectorAll('[data-arctic-pin]').length===2")
    await screenshot('arctic-session-pins')
    await openQuickActions()
    assert.equal(await evaluate("document.querySelector('[data-arctic-pin-undo]')?.disabled"),true,'Restored session must not restore undo history')
    await key('Escape')
    await click('.arcticPinClose')
    await wait("document.querySelectorAll('[data-arctic-pin]').length===1")
    await openQuickActions()
    await click('[data-arctic-pin-undo]')
    await wait("document.querySelectorAll('[data-arctic-pin]').length===2")
    await click('[data-arctic-pin-redo]')
    await wait("document.querySelectorAll('[data-arctic-pin]').length===1")
    await key('Escape')
    await leaveArctic()
    assert.equal(await evaluate("sessionStorage.getItem('aureka:continuum:session:v1')"),null)
    await enterArctic()
    assert.equal(await evaluate("document.querySelectorAll('[data-arctic-pin]').length"),0)
    await leaveArctic()
    await evaluate("location.hash='#beranda'")
    await wait("document.querySelector('[data-actionable-dashboard]')")
  })
  await check('Arctic quick navigation and paginated incident grid use real scoped rows', async () => {
    await enterArctic()
    await wait("document.querySelector('[data-arctic-shell=continuum]')")
    await click('[data-arctic-category=quality_patient_safety]')
    await wait("document.querySelector('[data-arctic-category-skills]')")
    await click('[data-arctic-category-skills]')
    await wait("document.querySelector('[data-arctic-skill=risk-register-review]')")
    assert.equal(await evaluate("document.querySelectorAll('[data-arctic-skill]').length"),4)
    assert.equal(await evaluate("Boolean(document.querySelector('[data-arctic-skill=governance-action-review]'))"),false)
    await key('Escape')
    await click('[data-arctic-category=director_supervisory_board]')
    await click('[data-arctic-category-skills]')
    await wait("document.querySelector('[data-arctic-skill=governance-action-review]')")
    assert.equal(await evaluate("document.querySelectorAll('[data-arctic-skill]').length"),1)
    await key('Escape')
    await click('[data-arctic-category=quality_patient_safety]')
    await click('[data-arctic-category-skills]')
    await wait("document.querySelector('[data-arctic-skill=risk-register-review]')")
    await click('[data-arctic-skill=risk-register-review]')
    await wait("document.querySelector('[data-arctic-risk-review]')")
    await evaluate("document.dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true,bubbles:true,cancelable:true}))")
    await wait("document.querySelector('#arctic-module-query')")
    await fill('#arctic-module-query','keselamatan pasien')
    await wait("document.querySelector('[data-arctic-quick=patient_safety]')")
    await fill('#arctic-module-query','TidakAdaModul987')
    await wait("document.querySelector('.arcticQuickBody').textContent.includes('Tidak ditemukan')")
    await fill('#arctic-module-query','keselamatan pasien')
    await click('[data-arctic-quick=patient_safety]')
    await wait("document.querySelector('.moduleEnter')?.dataset.workspaceContainer==='safety'")
    const original=incidents
    incidents=Array.from({length:61},(_,i)=>({...original[0],id:'50000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),incident_code:'UI-IKP-'+String(i+1).padStart(3,'0')}))
    try {
      await evaluate("location.hash='#keselamatan-pasien/incidents'")
      await wait("document.querySelector('.arcticGridFooter')")
      await wait("Array.from(document.querySelectorAll('.ps button')).some(b=>b.textContent.includes('Refresh')&&!b.disabled)")
      await clickText('.ps button','Refresh')
      await wait("document.querySelector('.arcticGridFooter').textContent.includes('dari 61')")
      assert.equal(await evaluate("document.querySelectorAll('.psTable tbody tr').length"),25)
      await clickText('.arcticGridFooter button','Berikutnya')
      await wait("document.querySelector('.arcticGridFooter').textContent.includes('26–50')")
      await clickText('.arcticGridSort','Kode')
      await clickText('.arcticGridSort','Kode')
      await wait("document.querySelector('.psTable tbody tr').textContent.includes('UI-IKP-061')")
      await clickText('.arcticGridColumnControls > button','Kolom')
      await wait("document.querySelector('#ps-grid-columns')")
      assert.equal(await evaluate("Array.from(document.querySelectorAll('#ps-grid-columns input')).filter(e=>e.disabled&&e.checked).length"),3)
      await evaluate("Array.from(document.querySelectorAll('#ps-grid-columns label')).find(e=>e.textContent==='Ringkasan').querySelector('input').click()")
      await wait("!document.querySelector('[data-arctic-grid] th[data-column=summary]')")
      assert.equal(await evaluate("document.querySelectorAll('[data-arctic-grid] tbody tr:first-child td').length"),6)
      await clickText('#ps-grid-columns button','Reset kolom')
      await wait("document.querySelector('[data-arctic-grid] th[data-column=summary]')")
      await click('[data-incident-column-left=unit_name]')
      await wait("document.querySelector('[data-arctic-grid] th:nth-child(2)').dataset.column==='unit_name'")
      await fill('select[data-incident-add-sort]','status','HTMLSelectElement')
      await wait("document.querySelector('[aria-label=\"Balik urutan status\"]')")
      await click('[data-incident-save-view]')
      await clickText('#ps-grid-columns button','Reset kolom')
      await clickText('#ps-grid-columns button','Reset urutan')
      await wait("document.querySelector('[data-arctic-grid] th:nth-child(2)').dataset.column==='incident_date'")
      await click('[data-incident-restore-view]')
      await wait("document.querySelector('[data-arctic-grid] th:nth-child(2)').dataset.column==='unit_name' && document.querySelector('[aria-label=\"Balik urutan status\"]')")
      await clickText('.arcticGridColumnControls > button','Kolom')
      await click('[data-incident-advanced]')
      await wait("document.querySelector('#ps-grid-advanced')")
      await fill('input[aria-label="Tanggal awal insiden"]','2099-01-01','HTMLInputElement')
      await wait("document.querySelector('.psEmpty')?.textContent.includes('Tidak ada laporan sesuai filter')")
      await clickText('#ps-grid-advanced button','Reset filter lanjutan')
      await wait("document.querySelector('.arcticGridFooter').textContent.includes('dari 61')")
      await click('[data-incident-advanced]')
      await fill('#ps-register-search','UI-IKP-060')
      await wait("document.querySelector('.arcticGridFooter').textContent.includes('dari 1')")
      assert.equal(await evaluate("document.querySelectorAll('.psTable tbody tr').length"),1)
      await fill('#ps-register-search','')
      await screenshot('arctic-incident-grid')
    } finally { incidents=original }
    await leaveArctic()
    await wait("document.querySelector('[data-arctic-shell=continuum]')&&!document.querySelector('[data-arctic-preview=true]')")
    await evaluate("location.hash='#beranda'")
    await wait("document.querySelector('[data-actionable-dashboard]')")
  })
  await check('Arctic data-first entry keeps actual domain registers and summary access', async () => {
    await enterArctic()
    await wait("document.querySelector('[data-arctic-shell=continuum]')")
    await evaluate("location.hash='#sekretariat'")
    await wait("document.querySelector('.secTableToolbar')")
    assert.equal(await evaluate("document.querySelector('.secWorkspace .arcticDomainSummary').open"),false)
    await click('.secWorkspace .arcticDomainSummary summary')
    await wait("document.querySelector('.secWorkspace .arcticDomainSummary').open")
    await evaluate("location.hash='#sumber-daya-manusia/training'")
    await wait("document.querySelector('input[aria-label=\"Cari kegiatan IHT\"]')")
    await evaluate("location.hash='#sumber-daya-manusia/student-orientation'")
    await wait("document.querySelector('input[aria-label=\"Cari mahasiswa orientasi\"]')")
    assert.equal(await evaluate("document.querySelector('.studentOrientation .arcticDomainSummary').open"),false)
    await wait("location.hash==='#sumber-daya-manusia/student-orientation'")
    await click('[data-arctic-category=hospital_management]')
    await wait("document.querySelector('[data-arctic-destination=human_resources]')")
    await click('[data-arctic-destination=human_resources]')
    await wait("document.querySelector('.moduleEnter')?.dataset.workspaceSubcontainer==='Tenaga Kerja'")
    try {
      await wait("document.querySelector('input[aria-label=\"Cari tenaga kerja\"]')")
    } catch(error) {
      console.log('Synthetic staff diagnostic:', await evaluate("JSON.stringify({hash:location.hash,container:document.querySelector('.moduleEnter')?.dataset.workspaceSubcontainer,hasDirectory:!!document.querySelector('.sdPanel'),hasSummary:!!document.querySelector('.sdBlueprintVisuals'),hasListAction:!!document.querySelector('.sdBlueprintActions'),hasMetadata:!!document.querySelector('.msw'),mainText:document.querySelector('.moduleEnter')?.innerText.slice(0,350)})"))
      throw error
    }
    assert.equal(await evaluate("document.querySelector('.sdPanel .arcticDomainSummary').open"),false)
    await screenshot('arctic-staff-data-first')
    await leaveArctic()
    await wait("document.querySelector('[data-arctic-shell=continuum]')&&!document.querySelector('[data-arctic-preview=true]')")
    await evaluate("location.hash='#beranda'")
    await wait("document.querySelector('[data-actionable-dashboard]')")
  })
  await check('Shared data-first surfaces keep real rows and on-demand summaries across nine domains', async () => {
    await enterArctic()
    const views=[
      ['#indikator-mutu/monitoring','.hlReportingPanel','.hlReportingTable','Informasi dan Pengaduan'],
      ['#indikator-mutu/monitoring/kinerja-pic','.picPerf','.ppTable','PIC Sintetis'],
      ['#indikator-mutu/spm','.spmWorkspace','[data-continuum-spm-monthly]','Tidak ada indikator'],
      ['#program/recommendations','.govWorkspace','.govRecList','RTL sintetis'],
      ['#indikator-mutu/spo','.spoWorkspace','.rmTable','SPO Sintetis'],
      ['#sumber-daya-manusia/team','.staffTeam','.rmTable','Tenaga Uji Antarmuka'],
      ['#sekretariat/program-kerja/area-prioritas','.annualProgramWorkspace','.rmTable','Area sintetis'],
      ['#sekretariat/program-kerja/timeline','.annualProgramWorkspace','.rmTable','Kegiatan sintetis'],
      ['#pengaturan/audit-log','.govWorkspace','.rmTable','Auditor sintetis'],
    ]
    for(const [hash,root,table,expected] of views){
      await call(function (hash) { location.hash=hash }, hash)
      await wait(() => call(function (selector, expected) { return Boolean(document.querySelector(selector)?.textContent.includes(expected)) }, root+' '+table,expected), 'Table content '+hash)
      assert.equal(await call(function (selector) { return document.querySelector(selector).open }, root+' [data-continuum-summary]'),false,hash)
      await click(root+' [data-continuum-summary] summary')
      await wait(() => call(function (selector) { return Boolean(document.querySelector(selector)?.open) }, root+' [data-continuum-summary]'), 'Summary opened')
      assert.ok(await call(function (selector, expected) { return Boolean(document.querySelector(selector)?.textContent.includes(expected)) }, root+' '+table,expected))
      await click(root+' [data-continuum-summary] summary')
      if(hash==='#program/recommendations'){
        await wait("document.querySelector('.govRecList [data-continuum-read-grid]')")
        await fill('.govRecList [data-read-grid-search]','NOT-FOUND-RTL','HTMLInputElement')
        await wait("document.querySelector('.govRecList .rmTable').textContent.includes('Tidak ada RTL sesuai pencarian')")
        await fill('.govRecList [data-read-grid-search]','RTL sintetis','HTMLInputElement')
        await wait("document.querySelector('.govRecList .rmTable').textContent.includes('RTL sintetis')")
        await click('[data-governance-review] summary')
        await click('[data-governance-review] [data-arctic-report-studio] summary')
        await wait("document.querySelector('[data-governance-review] [data-report-preview]').textContent.includes('RTL dalam cakupan')")
        assert.equal(await evaluate("document.querySelector('[data-governance-review] [data-report-csv]').disabled"),true)
      }
      if(hash==='#indikator-mutu/spo'){
        await clickText('.spoWorkspace .rmTable button','SPO Sintetis')
        await wait("document.querySelector('.spoEditor')")
        await clickText('.spoEditor button','Bandingkan revisi tersimpan')
        await wait("document.querySelector('[data-spo-revision-comparison] .rmTable')?.textContent.includes('Langkah sintetis lama')")
        assert.ok(await evaluate("document.querySelector('[data-spo-revision-comparison] .rmTable').textContent.includes('Langkah sintetis terbaru')"))
        assert.equal(await evaluate("Array.from(document.querySelectorAll('[data-spo-revision-comparison] select option')).some(o=>o.textContent.includes('Revisi 02'))"),false)
        await key('Escape')
        await wait("!document.querySelector('[data-spo-revision-comparison]')")
        await clickText('.spoEditorTop button','Kembali ke Register')
        await wait("document.querySelector('.spoRegister .rmTable')")
      }
      if(hash==='#indikator-mutu/monitoring'){
        await click('.hlReportingPanel [data-read-grid-typed-filters] summary')
        await fill('.hlReportingPanel [data-read-grid-filter=months]','13','HTMLInputElement')
        await wait("document.querySelector('.hlReportingPanel [data-read-grid-count]').textContent.includes('0 hasil')")
        await fill('.hlReportingPanel [data-read-grid-filter=months]','','HTMLInputElement')
        await wait("document.querySelector('.hlReportingTable').textContent.includes('Informasi dan Pengaduan')")
        await click('.hlReportingPanel [data-read-grid-typed-filters] summary')
        await wait("document.querySelector('.hlReportingPanel [data-read-grid-search]')")
        await fill('.hlReportingPanel [data-read-grid-search]','NOT-FOUND-ROOM','HTMLInputElement')
        await wait("document.querySelector('.hlReportingTable').textContent.includes('Tidak ada ruangan sesuai pencarian')")
        await fill('.hlReportingPanel [data-read-grid-search]','Informasi dan Pengaduan','HTMLInputElement')
        await wait("document.querySelector('.hlReportingTable').textContent.includes('Informasi dan Pengaduan')")
        await fill('.hlReportingPanel [data-read-grid-search]','','HTMLInputElement')
      }
      if(hash==='#indikator-mutu/spm'){
        await wait("document.querySelector('.spmWorkspace [data-continuum-read-grid]')")
        assert.equal(await evaluate("Boolean(document.querySelector('.spmWorkspace [data-read-grid-search]'))"),false)
        await click('.spmWorkspace [data-continuum-read-grid] details summary')
        await fill('.spmWorkspace [data-read-grid-sort]','status','HTMLSelectElement')
        await wait("document.querySelector('.spmWorkspace [data-continuum-read-grid] details li')")
      }
    }
    await wait("document.querySelector('[data-continuum-read-grid]')")
    await fill('[data-read-grid-search]','NOT-FOUND-AUDIT','HTMLInputElement')
    await wait("document.querySelector('.rmTable').textContent.includes('Tidak ada catatan sesuai pencarian')")
    await wait("document.querySelector('[data-read-grid-count]').textContent.includes('0 hasil')")
    assert.ok(await evaluate("document.querySelector('[data-read-grid-page]').textContent.includes('1 / 1') && document.querySelector('[aria-label=\"Halaman pertama\"]').disabled && document.querySelector('[aria-label=\"Halaman terakhir\"]').disabled"))
    await click('[aria-label="Hapus kata pencarian"]')
    await wait("document.querySelector('[data-read-grid-search]').value==='' && document.querySelector('.rmTable').textContent.includes('Auditor sintetis')")
    await fill('[data-read-grid-search]','Auditor sintetis','HTMLInputElement')
    await wait("document.querySelector('.rmTable').textContent.includes('Auditor sintetis')")
    await click('[data-continuum-read-grid] details summary')
    await fill('[data-read-grid-sort]','time','HTMLSelectElement')
    await wait("document.querySelector('[data-continuum-read-grid] details li')")
    await click('[data-read-grid-columns] summary')
    await wait("document.querySelector('[data-read-grid-column=detail]')")
    assert.equal(await evaluate("document.querySelector('[data-read-grid-column=time]').disabled"),true)
    await click('[data-read-grid-column=detail]')
    await wait("!document.querySelector('.rmTable th[data-read-column=detail]')")
    await click('[data-read-grid-left=role]')
    await wait("document.querySelector('.rmTable th:nth-child(2)').dataset.readColumn==='role'")
    await click('[data-read-grid-save]')
    await click('[data-read-grid-reset]')
    await wait("document.querySelector('.rmTable th[data-read-column=detail]')")
    await click('[data-read-grid-restore]')
    await wait("!document.querySelector('.rmTable th[data-read-column=detail]') && document.querySelector('.rmTable th:nth-child(2)').dataset.readColumn==='role'")
    assert.ok(await evaluate("document.querySelector('.rmTable').textContent.includes('Auditor sintetis')"))
    await click('[data-read-grid-undo]')
    await wait("document.querySelector('.rmTable th[data-read-column=detail]')")
    await click('[data-read-grid-redo]')
    await wait("!document.querySelector('.rmTable th[data-read-column=detail]')")
    await clickText('.rmTable button','Riwayat objek')
    await wait("document.querySelector('[data-audit-object-activity]')")
    assert.equal(await evaluate("document.querySelector('[data-audit-object-activity] table tbody').rows.length"),2)
    assert.equal(await evaluate("document.querySelector('[data-audit-object-activity]').textContent.includes('never-in-activity')"),false)
    assert.equal(await evaluate("document.querySelector('[data-audit-object-activity]').textContent.includes('Error tampilan')"),false)
    assert.equal(await evaluate("document.querySelector('[data-audit-object-activity] select').options.length"),2)
    await key('Escape')
    await wait("!document.querySelector('[data-audit-object-activity]')")
    await screenshot('arctic-shared-audit-table')
    await leaveArctic()
    await evaluate("location.hash='#indikator-mutu/monitoring'")
    await wait("document.querySelector('.hlReportingMatrix')")
    assert.equal(await evaluate("Boolean(document.querySelector('.hlReportingPanel [data-continuum-summary]'))"),false)
    await evaluate("location.hash='#beranda'")
    await wait("document.querySelector('[data-actionable-dashboard]')")
  })
  await check('Profile version comparison and reconciliation preview use authorized source rows without writes',async()=>{
    await enterArctic()
    const original={...profiles[0]}
    profiles[0]={...original,version:2,unit_name:rooms[0].name,target_text:'≥ 80%'}
    const retired={...profiles[0],id:'20000000-0000-4000-8000-000000000099',version:1,status:'retired',is_active:false,target_text:'≥ 75%'}
    profiles.push(retired)
    try{
      await evaluate("location.hash='#indikator-mutu/profil-indikator'")
      await wait("document.querySelector('.continuumProfileTable')?.textContent.includes('≥ 80%')")
      await click('[data-profile-version-open]')
      await wait("document.querySelector('[data-profile-version-diff]')?.textContent.includes('≥ 75%') && document.querySelector('[data-profile-version-diff]')?.textContent.includes('≥ 80%')")
      await key('Escape')
      await wait("!document.querySelector('[data-profile-version-review]')")
      await evaluate("location.hash='#indikator-mutu/rekonsiliasi'")
      await wait("document.querySelector('[data-reconciliation-preview]')")
      await click('[data-reconciliation-preview] summary')
      await wait("document.querySelector('[data-reconciliation-run]:not(:disabled)')")
      const writes=requests.filter(r=>r.resource==='quality_reconciliation_apply_bulk').length
      await click('[data-reconciliation-run]')
      await wait("document.querySelector('[data-reconciliation-preview] [data-arctic-report-studio]')")
      assert.equal(requests.filter(r=>r.resource==='quality_reconciliation_apply_bulk').length,writes)
      await screenshot('arctic-reconciliation-preview')
    }finally{profiles.pop();profiles[0]=original}
    await leaveArctic()
    await evaluate("location.hash='#beranda'")
    await wait("document.querySelector('[data-actionable-dashboard]')")
  })
  await check('Arctic risk register keeps filters, matrix, and CSV parity', async () => {
    const table = '.rmTable tbody tr[data-risk-id]'
    const captureCsv = () => evaluate(`(async()=>{
      const create = URL.createObjectURL
      const click = HTMLAnchorElement.prototype.click
      let csv
      try {
        URL.createObjectURL = blob => { csv = blob.text(); return 'blob:synthetic-risk-export' }
        HTMLAnchorElement.prototype.click = function() {}
        Array.from(document.querySelectorAll('.rmBarActions button')).find(b=>b.textContent==='Ekspor CSV').click()
        return await csv
      } finally {
        URL.createObjectURL = create
        HTMLAnchorElement.prototype.click = click
      }
    })()`)
    await evaluate("location.hash='#manajemen-risiko/register'")
    await wait("document.querySelectorAll('.rmTable tbody tr[data-risk-id]').length===15")
    const legacyCsv = await captureCsv()
    assert.equal(legacyCsv.split('\r\n').length, 20)
    await enterArctic()
    await wait("document.querySelector('#risk-register-map:not([open])')")
    assert.equal(await evaluate("Boolean(document.querySelector('#risk-register-map .rmMatrix'))"),false)
    await wait("document.querySelectorAll('.rmTable tbody tr[data-risk-id]').length===19")
    assert.equal(await evaluate("document.querySelector('[aria-label=\"Baris per halaman register risiko\"]').value"),'25')
    assert.equal(await captureCsv(),legacyCsv)
    await wait("document.querySelector('[data-arctic-risk-preview]:not(:disabled)')")
    await click('[data-arctic-risk-preview]')
    await wait("document.querySelector('[data-continuum-inspector=quick]')")
    assert.ok(await evaluate("document.querySelector('[data-continuum-inspector]').textContent.includes('aureka_risk.risk_register')"))
    assert.ok(await evaluate("document.querySelector('[data-risk-status-history]').textContent.includes('bukan snapshot lengkap')"))
    await click('[data-inspector-switch]')
    await wait("document.querySelector('[data-continuum-inspector=split]') && document.querySelector('.continuumInspectorLayout[data-split]')")
    assert.equal(await evaluate("document.querySelectorAll('.rmTable tbody tr[data-risk-id]').length"),19)
    await screenshot('arctic-risk-split-inspector')
    await viewport(390,844)
    await wait("document.querySelector('[data-continuum-inspector=quick]') && !document.querySelector('.continuumInspectorLayout[data-split]')")
    await key('Escape')
    await wait("!document.querySelector('[data-continuum-inspector]')")
    await viewport(1366,768)
    await click('[data-arctic-risk-preview]')
    await wait("document.querySelector('[data-continuum-inspector=quick]')")
    await click('[data-inspector-switch]')
    await wait("document.querySelector('[data-continuum-inspector=split]')")
    await fill('.rmSearch input','NO-MATCH-INSPECTOR')
    await wait("!document.querySelector('[data-continuum-inspector]')")
    await fill('.rmSearch input','')
    await wait("document.querySelectorAll('.rmTable tbody tr[data-risk-id]').length===19")
    assert.equal(await captureCsv(),legacyCsv)
    await click('[data-arctic-risk-review]')
    await wait("document.querySelector('[data-risk-review-run]:not(:disabled)')")
    const priorWrites=requests.filter(request=>['POST','PATCH','DELETE'].includes(request.method)&&request.resource==='risk_register').length
    await click('[data-risk-review-run]')
    await wait("document.querySelector('[data-risk-review-result]')")
    assert.equal(await evaluate("document.querySelector('[data-review-metric=\"Total risiko\"]').textContent"),'19')
    assert.equal(await evaluate("Boolean(document.querySelector('[data-risk-review-export]'))"),true)
    await click('[data-arctic-report-studio] summary')
    await wait("document.querySelector('[data-report-html]:disabled')")
    await click('[data-report-present]')
    await wait("document.querySelector('[data-report-presentation]')")
    await click('[data-report-next]')
    await wait("document.querySelector('[data-report-presentation] [role=status]').textContent.startsWith('2 /')")
    await click('[data-report-prev]')
    await wait("document.querySelector('[data-report-presentation] [role=status]').textContent.startsWith('1 /')")
    await click('[data-report-present]')
    await wait("document.querySelector('[data-report-preview]')")
    await click('[data-report-review]')
    await wait("document.querySelector('[data-report-html]:not(:disabled)')")
    const reportHtml=await evaluate(`(async()=>{
      const create=URL.createObjectURL,click=HTMLAnchorElement.prototype.click
      let content
      try{
       URL.createObjectURL=blob=>{content=blob.text();return 'blob:synthetic-draft-report'}
       HTMLAnchorElement.prototype.click=function(){}
       document.querySelector('[data-report-html]').click()
       return await content
      }finally{URL.createObjectURL=create;HTMLAnchorElement.prototype.click=click}
    })()`)
    assert.ok(reportHtml.includes('DRAF, BELUM DISAHKAN'))
    assert.ok(reportHtml.includes('aureka_risk.risk_register'))
    assert.ok(!reportHtml.includes('Risiko sintetis 1'))
    await wait("document.querySelector('.arcticReportOperations').textContent.includes('Unduhan diminta')")
    await evaluate("document.querySelector('.arcticReportStudio fieldset input').click()")
    await wait("document.querySelector('[data-report-html]:disabled')")
    await screenshot('arctic-risk-review-skill')
    await key('Escape')
    await wait("!document.querySelector('.akModal')")
    assert.equal(requests.filter(request=>['POST','PATCH','DELETE'].includes(request.method)&&request.resource==='risk_register').length,priorWrites)
    await fill('select[aria-label="Baris per halaman register risiko"]','15','HTMLSelectElement')
    await wait("document.querySelectorAll('.rmTable tbody tr[data-risk-id]').length===15")
    await clickText('.rmTableFooter button','Berikutnya')
    await wait("document.querySelectorAll('.rmTable tbody tr[data-risk-id]').length===4")
    assert.equal(await captureCsv(),legacyCsv)
    await fill('select[aria-label="Baris per halaman register risiko"]','25','HTMLSelectElement')
    await wait("document.querySelectorAll('.rmTable tbody tr[data-risk-id]').length===19")
    await fill('select[aria-label="Baris per halaman register risiko"]','15','HTMLSelectElement')
    await wait("document.querySelectorAll('.rmTable tbody tr[data-risk-id]').length===15")
    await evaluate("document.querySelector('#risk-register-map summary').focus()")
    await key('Enter')
    await wait("document.querySelector('#risk-register-map[open] .rmMatrixCell')")
    await click('#risk-register-map .rmMatrixCell[title="P1, D1, skor 1"]')
    await wait("document.querySelector('.rmSelectionBar')?.textContent.includes('Filter matriks aktif')")
    assert.equal(await evaluate("document.querySelectorAll('.rmTable tbody tr[data-risk-id]').length"),15)
    await clickText('.rmSelectionBar button','Hapus filter matriks')
    await click('#risk-register-map summary')
    await wait("document.querySelector('#risk-register-map:not([open])')")
    const patchCount = () => requests.filter(request => request.resource === 'risk_register' && request.method === 'PATCH').length
    const beforeReview = patchCount()
    await click(".rmTable tbody tr:nth-child(1) input")
    await click(".rmTable tbody tr:nth-child(2) input")
    await fill('select[aria-label="Ubah status risiko terpilih"]','Controlled','HTMLSelectElement')
    await fill('.rmSearch input', 'UI-RISK-2')
    await wait("document.querySelectorAll('.rmTable tbody tr[data-risk-id]').length===1")
    await clickText('.rmBulkStatus button','Tinjau perubahan')
    await wait("document.querySelector('.akModal ul li')")
    assert.equal(await evaluate("document.querySelectorAll('.akModal ul li').length"),1)
    assert.ok(await evaluate("document.querySelector('.akModal').textContent.includes('1 pilihan di luar hasil filter')"))
    await key('Escape')
    await wait("!document.querySelector('.akModal')")
    assert.equal(patchCount(),beforeReview)

    await fill('.rmSearch input', '')
    await wait("document.querySelectorAll('.rmTable tbody tr[data-risk-id]').length===15")
    await clickText('.rmBulkStatus button','Tinjau perubahan')
    await wait("document.querySelectorAll('.akModal ul li').length===2")
    assert.equal(patchCount(),beforeReview)
    await screenshot('arctic-risk-bulk-review')
    await clickText('.akModal button','Konfirmasi perubahan')
    await wait("document.querySelector('.rmWorkspace [role=alert]')?.textContent.includes('1 dari 2 perubahan terkonfirmasi')")
    await wait("!document.querySelector('.akModal') && !document.querySelector('.rmBulkStatus')")
    assert.equal(patchCount(),beforeReview+1)
    await click('.rmWorkspace [role=alert] button[aria-label="Tutup pesan"]')
    await evaluate('window.scrollTo(0,0)')
    for (const [width,height,mode] of [[1366,768,'terang'],[390,844,'gelap']]) {
      await viewport(width,height)
      if (mode==='gelap') await click('.workspaceThemeButton')
      await wait(() => call(function (width, mode) { return innerWidth===width && document.documentElement.dataset.mode===mode }, width,mode), 'Viewport and mode')
      await evaluate('Promise.all(document.getAnimations().filter(a=>Number.isFinite(a.effect?.getTiming().iterations)).map(a=>a.finished.catch(()=>{}))).then(()=>undefined)')
      const geometry=await call(function (table) {
        const region=document.querySelector('.rmTableWrap').getBoundingClientRect()
        const firstCell=document.querySelector('[data-arctic-risk-table] td:nth-child(2)')
        const rgb=value=>(value.match(/[\d.]+/g)||[]).slice(0,3).map(Number)
        const luminance=values=>values.reduce((sum,value,index)=>{
          const c=value/255
          return sum+(c<=.04045?c/12.92:((c+.055)/1.055)**2.4)*[.2126,.7152,.0722][index]
        },0)
        const foreground=luminance(rgb(getComputedStyle(firstCell.querySelector('b')).color))
        const background=luminance(rgb(getComputedStyle(firstCell).backgroundColor))
        const rows=[...document.querySelectorAll(table)]
        return {left:region.left,right:region.right,viewport:innerWidth,rowDisplay:getComputedStyle(rows[0]).display,contrast:(Math.max(foreground,background)+.05)/(Math.min(foreground,background)+.05),visibleRows:rows.filter(row=>{
          const r=row.getBoundingClientRect(); return r.top>=0&&r.bottom<=innerHeight
        }).length}
      }, table)
      measurements.push({label:'Arctic risk register '+mode,...geometry})
      assert.ok(geometry.left>=-1 && geometry.right<=geometry.viewport+1,JSON.stringify(geometry))
      assert.equal(geometry.rowDisplay,'table-row')
      assert.ok(geometry.contrast>=4.5,JSON.stringify(geometry))
      assert.ok(geometry.visibleRows>0,JSON.stringify(geometry))
      await screenshot('arctic-risk-'+width+'-'+mode)
    }
    await viewport(1366)
    await click('.workspaceThemeButton')
    await wait("document.documentElement.dataset.mode==='terang'")
    await leaveArctic()
    await wait("document.querySelector('[data-arctic-shell=continuum]') && !document.querySelector('[data-arctic-preview=true]') && !document.querySelector('#risk-register-map')")
    await evaluate("location.hash='#beranda'")
    await wait("document.querySelector('[data-actionable-dashboard]')")
  })
  await check('Pola Perawatan preserves observed zero, missing coverage, and failed filters', async () => {
    await enterArctic()
    await click('[data-arctic-category=patient_registry]')
    await wait("document.querySelector('[data-arctic-destination=patient_patterns]')")
    await click('[data-arctic-destination=patient_patterns]')
    const navigation = '.workspacePillNavigation[aria-label="Navigasi Pola Perawatan"] button'
    await wait(() => call(function (selector) { return Boolean(document.querySelector(selector)) }, navigation), 'Patient pattern navigation')
    await clickText(navigation, 'Length of Stay')
    await wait("document.querySelector('.patientRecordAnalytics h2')?.textContent==='Lama Rawat (LOS)'")
    await wait("document.querySelector('.pmaKpis strong')?.textContent==='4'")
    assert.equal(await evaluate("document.querySelector('.pmaKpis article:nth-child(5) small').textContent"), '0%')
    await wait("document.querySelector('.patientRecordAnalytics').textContent.includes('1 catatan dengan tanggal keluar tanpa LOS')")
    const yearFilter = '.patientRecordAnalytics .prFilters label:nth-child(2) select'
    await fill(yearFilter, '2028', 'HTMLSelectElement')
    await wait("document.querySelector('.patientRecordAnalytics [role=alert]')")
    assert.equal(await evaluate("Boolean(document.querySelector('.pmaKpis strong'))"), false)
    await fill(yearFilter, '2027', 'HTMLSelectElement')
    await wait("document.querySelector('.pmaKpis strong')?.textContent==='0'")
    await wait("document.querySelector('.patientRecordAnalytics').textContent.includes('Belum dapat dihitung')")
    await clickText(navigation, 'Readmisi')
    await wait("document.querySelector('.pmaReadmit .prTable tbody tr')")
    failPatientReads = true
    try {
      await clickText('.pmaReadmit button', 'Muat ulang')
      await wait("document.querySelector('.pmaReadmit [role=alert]')")
      assert.equal(await evaluate("document.querySelector('.pmaReadmit .pmaKpis strong').textContent"), '-')
      assert.equal(await evaluate("Boolean(document.querySelector('.pmaReadmit .prTable tbody tr'))"), false)
    } finally {
      failPatientReads = false
    }
    await clickText('.pmaReadmit button', 'Muat ulang')
    await wait("document.querySelector('.pmaReadmit .prTable tbody tr')")
    await leaveArctic()
    await wait("document.querySelector('[data-arctic-shell=continuum]')&&!document.querySelector('[data-arctic-preview=true]')")
    await evaluate("location.hash='#beranda'")
    await wait("document.querySelector('[data-actionable-dashboard]')")
  })
  await check('Canonical category and module visibility matches expanded and top navigation for all eight roles', async () => {
    for (const role of ['ADMIN','PMKP','MANAGEMENT','KABID','DIREKTUR','DEWAN_PENGAWAS','PIC','VALIDATOR']) {
      await viewport(1440)
      await login(role)
      await wait("document.querySelector('[data-arctic-category]') && document.querySelector('.workspaceHeaderProfile')")
      await wait("document.querySelector('.moduleEnter') && location.hash==='#beranda'")
      if (['ADMIN','PMKP','PIC','DIREKTUR'].includes(role)) await wait("Array.from(document.querySelectorAll('.spatialChildren button[title]')).some(b=>b.title==='Sumber Daya Manusia')")
      const before=await evaluate(`Array.from(document.querySelectorAll('.spatialCategoryNode')).map(group=>({label:group.querySelector('[data-arctic-category]').getAttribute('aria-label'),items:Array.from(group.querySelectorAll('.spatialChildren button[title]')).map(item=>({label:item.title,disabled:item.disabled}))}))`)
      assert.ok(before.length>0,role+' has no expanded navigation')
      await enterArctic()
      await wait("document.querySelector('[data-arctic-shell=continuum]')")
      const labels=await evaluate("Array.from(document.querySelectorAll('[data-arctic-category]')).map(b=>b.getAttribute('aria-label'))")
      assert.deepEqual(labels,before.map(g=>g.label),role+' category ownership')
      assert.equal(await evaluate("Boolean(document.querySelector('[data-actionable-dashboard] .commandCentre,[data-actionable-dashboard] [data-dashboard-role-workspace]'))"),false,role+' duplicate dashboard')
      for(const group of before){
        const selector=await call(function (label) { const b=Array.from(document.querySelectorAll('[data-arctic-category]')).find(b=>b.getAttribute('aria-label')===label);return b?.dataset.arcticCategory }, group.label)
        await click('[data-arctic-category='+selector+']')
        await wait("document.querySelector('.arcticMegaMenu')")
        const items=await evaluate("Array.from(document.querySelectorAll('[data-arctic-destination]')).map(b=>({label:b.querySelector('strong').textContent,disabled:b.disabled}))")
        assert.deepEqual(items,group.items,role+' '+group.label)
        await key('Escape')
        await wait("!document.querySelector('.arcticMegaMenu')")
      }
      const fits=await evaluate("document.documentElement.scrollWidth<=innerWidth+1")
      assert.equal(fits,true,role+' desktop shell overflow')
      await screenshot('arctic-role-'+role.toLowerCase())
      await leaveArctic()
      await wait("document.querySelector('[data-arctic-shell=continuum]')&&!document.querySelector('[data-arctic-preview=true]')")
      await logoutWorkspace()
      await wait("document.querySelector('.aurekaPublic')")
    }
    await login('ADMIN')
    await wait("document.querySelector('[data-actionable-dashboard]')")
  })
  await goModule('quality', 'Mutu Klinis')
  await wait("document.querySelector('.aqRoomOverviewCard, .aqHideStatus')")
  if (await evaluate("Boolean(document.querySelector('.aqRoomOverviewCard'))")) {
    await clickText('.aqRoomOverviewCard', 'Informasi dan Pengaduan')
  }
  await wait("document.querySelectorAll('.aqHideStatus tbody tr').length===14")
  await check('logbook has a usable multi-row viewport', async () => {
    const height = await evaluate("document.querySelector('.aqHideStatus .aqWrap').getBoundingClientRect().height")
    assert.ok(height >= 260, 'Table collapsed to ' + height + 'px')
  })
  await screenshot('logbook-1366')
  await check('data remains visible on the reference-sized 1308×666 screen', async () => {
    await viewport(1308, 666)
    const visibleRows = await evaluate(`(()=>{const t=document.querySelector('.aqHideStatus table'),r=t.querySelector('tbody tr');return Math.floor((innerHeight-t.getBoundingClientRect().top-t.querySelector('thead').getBoundingClientRect().height)/r.getBoundingClientRect().height)})()`)
    assert.ok(visibleRows >= 3, 'Too much stacked chrome above the register')
    await screenshot('logbook-1308-666')
    await viewport(1366)
  })
  await check('table precedes the unit metrics in reading order', async () => {
    assert.ok(await evaluate(`Boolean(document.querySelector('.aqHideStatus').compareDocumentPosition(document.querySelector('.aqRegisterSummary')) & Node.DOCUMENT_POSITION_FOLLOWING)`))
  })
  await check('workspace search and period filters affect rendered rows', async () => {
    await click('.arcticQuickTrigger')
    await clickText('.commandScope button','Data halaman')
    await wait("document.querySelector('#workspaceGlobalSearchInput')")
    await fill('#workspaceGlobalSearchInput', 'Catatan Uji 01')
    await wait("document.querySelectorAll('.aqHideStatus tbody tr').length===1")
    await fill('#workspaceGlobalSearchInput', '')
    await clickText('.commandApplyFilter','Terapkan filter')
    await wait("!document.querySelector('.akModalRoot')")
    await fill('select[aria-label="Bulan pengamatan"]', '9', 'HTMLSelectElement')
    await wait("document.querySelector('.aqHideStatus .aqEmpty')?.textContent.includes('Belum ada catatan')")
    await fill('select[aria-label="Bulan pengamatan"]', '0', 'HTMLSelectElement')
    await wait("document.querySelectorAll('.aqHideStatus tbody tr').length===14")
  })
  await check('palette exposes record results and supports keyboard navigation', async () => {
    await click('.arcticQuickTrigger')
    await clickText('.commandScope button','Data halaman')
    await fill('#workspaceGlobalSearchInput', 'Catatan Uji 02')
    await wait("document.querySelector('#workspace-search-results [role=\"option\"]')")
    await evaluate("document.querySelector('#workspaceGlobalSearchInput').focus()")
    await key('ArrowDown')
    assert.equal(await evaluate("document.activeElement.getAttribute('role')"), 'option')
    await key('Escape')
    await wait("!document.querySelector('.akModalRoot')")
    await click('.arcticQuickTrigger')
    await fill('#workspaceGlobalSearchInput','')
    await clickText('.commandApplyFilter','Terapkan filter')
    await wait("!document.querySelector('.akModalRoot')")
    await wait("document.querySelectorAll('.aqHideStatus tbody tr').length===14")
  })
  await check('logbook modal protects edits and traps keyboard focus', async () => {
    await click('.aqHideStatus tbody tr')
    await wait("document.querySelector('.aqPortal [role=\"dialog\"]')")
    await fill('.aqPortal input[aria-label="Nama Pasien"]', 'Catatan Uji Diubah')
    await screenshot('logbook-editor-1366')
    await key('Escape')
    await wait("document.querySelector('[aria-labelledby=\"aqCloseConfirmTitle\"]')")
    await clickText('[aria-labelledby="aqCloseConfirmTitle"] button', 'Lanjut mengisi')
    await wait("!document.querySelector('[aria-labelledby=\"aqCloseConfirmTitle\"]')")
    assert.equal(await evaluate("document.querySelector('.aqPortal input[aria-label=\"Nama Pasien\"]').value"), 'Catatan Uji Diubah')
    await evaluate("Array.from(document.querySelectorAll('.aqPortal [role=\"dialog\"] button')).at(-1).focus()")
    await key('Tab')
    assert.ok(await evaluate("document.querySelector('.aqPortal [role=\"dialog\"]').contains(document.activeElement)"))
  })
  await check('failed save keeps the draft; success waits for the server response', async () => {
    failQualitySave = true
    await clickText('.aqPortal .aqFoot button', 'Simpan Laporan')
    await wait("document.querySelector('.aqPortal .workspaceFeedback')?.textContent.includes('Belum tersimpan')")
    assert.equal(await evaluate("document.querySelector('.aqPortal input[aria-label=\"Nama Pasien\"]').value"), 'Catatan Uji Diubah')
    failQualitySave = false
    await clickText('.aqPortal .aqFoot button', 'Simpan Laporan')
    await wait("!document.querySelector('.aqPortal')")
    assert.ok(await evaluate("document.querySelector('.aqHideStatus tbody').textContent.includes('Catatan Uji Diubah')"))
    assert.ok(requests.some(request => request.resource === 'save_quality_logbook'))
  })
  await check('unavailable logbook source has a functioning retry', async () => {
    failQualityReads = true
    await click('.aqTableFooter button')
    await wait("document.querySelector('.aq > .aurekaAsyncState.error')")
    failQualityReads = false
    await click('.aq > .aurekaAsyncState.error button')
    await wait("!document.querySelector('.aq > .aurekaAsyncState.error') && document.querySelectorAll('.aqHideStatus tbody tr').length===14")
  })
  await check('keyboard archive action does not also open the patient editor', async () => {
    await evaluate("document.querySelector('.aqHideStatus tbody button').focus()")
    await key('Enter')
    await wait("document.querySelector('[aria-labelledby=\"aqDeleteConfirmTitle\"]')")
    assert.equal(await evaluate("Boolean(document.querySelector('.aqPortal'))"), false)
    await clickText('[aria-labelledby="aqDeleteConfirmTitle"] button', 'Batal')
    await wait("!document.querySelector('[aria-labelledby=\"aqDeleteConfirmTitle\"]')")
  })
  await check('workbook dialog keeps its guarded import and dismiss flow', async () => {
    await click('.aqImportButton')
    await wait("document.querySelector('[role=\"dialog\"]')")
    assert.ok(await evaluate("Boolean(document.querySelector('[role=\"dialog\"] input[type=\"file\"]'))"))
    await key('Escape')
    await wait("!document.querySelector('[role=\"dialog\"]')")
  })
  await check('quality views and Clinical Pathway return navigation remain wired', async () => {
    await clickText('.qualityWorkspaceTabs button', 'Hasil Capaian')
    await wait("document.querySelector('.qraRoot') || document.querySelector('.qra')")
    await clickText('.qualityWorkspaceTabs button', 'Form Logbook')
    await wait("document.querySelector('.aqHideStatus')")
    await goSection('audit-pathway', 'Audit Clinical Pathway')
    await wait("document.querySelector('.cpRoot')")
    await wait("document.querySelectorAll('.cpTile').length===6")
    await click('.cpTile')
    await clickText('.cpActions button', 'Audit pasien baru')
    await wait("document.querySelector('.cpAuditTable')")
    await layout('Clinical Pathway editor')
    await screenshot('pathway-editor-1366')
    await click('.cpChoiceToggle input')
    await click('.cpCell .cpMark')
    await wait("document.querySelector('.cpCell .cpMark.done')")
    await click('.cpCell .cpCellEdit')
    await wait("document.querySelector('.cpCellDetail')")
    await layout('Clinical Pathway item detail')
    await clickText('.cpCellDetail button', 'Tutup rincian')
    await evaluate("document.querySelector('.cpAuditWrap').scrollIntoView({block:'center'})")
    await screenshot('pathway-checklist-1366')
    await wait("Array.from(document.querySelectorAll('.cpRoot button')).some(e=>e.textContent.includes('Audit Indikator Mutu'))")
    await clickText('.cpRoot button', 'Audit Indikator Mutu')
    await wait("document.querySelector('.aqHideStatus')")
  })
  await goModule('safety', 'Keselamatan Pasien')
  await wait("document.querySelector('.psSectionHead')")
  await check('in-module safety navigation synchronizes the shell and URL', async () => {
    await clickText('.psBtn', 'Lihat Semua')
    await wait("location.hash==='#keselamatan-pasien/incidents' && document.querySelector('.workspacePageHead h1').textContent==='Laporan IKP'")
    assert.equal(await evaluate("document.querySelector('.workspaceSummary').open"), false)
    await clickText('.psBtn', 'Laporan Baru')
    await wait("document.querySelector('.psModalSheet')")
    await screenshot('incident-editor-1366')
    await key('Escape')
    await wait("!document.querySelector('.psModalSheet')")
    await goSection('survey', 'Survei Budaya')
    await wait("location.hash==='#keselamatan-pasien/survey'")
    await evaluate('history.back()')
    await wait("location.hash==='#keselamatan-pasien/incidents' && document.querySelector('.workspaceContextSelect select').value==='incidents'")
  })
  await goModule('risk', 'Manajemen Risiko')
  await wait("document.querySelector('.rmSectionHead')")
  await check('risk register navigation, selection, pagination, and editor remain usable', async () => {
    await clickText('.rmButton', 'Lihat register')
    await wait("location.hash==='#manajemen-risiko/register'")
    await fill('select[aria-label="Ruangan atau kelompok sumber"]', 'all', 'HTMLSelectElement')
    await wait("document.querySelectorAll('.rmTable tbody tr').length===15")
    await click('input[aria-label="Pilih semua pada halaman"]')
    await wait("document.querySelector('.rmSelectionBar')?.textContent.includes('15 risiko dipilih')")
    await clickText('.rmTableFooter button', 'Berikutnya')
    await wait("document.querySelector('.rmTableFooter').textContent.includes('Halaman 2')")
    await clickText('.rmButton', 'Tambah risiko')
    await wait("document.querySelector('.rmModalSheet')")
    await screenshot('risk-editor-1366')
    await key('Escape')
    assert.ok(await evaluate("Boolean(document.querySelector('.rmModalSheet'))"), 'Risk editor intentionally requires its explicit close action')
    await clickText('.rmModalSheet button', 'Batal')
    await wait("!document.querySelector('.rmModalSheet')")
  })
  await goModule('staff', 'Tenaga Klinis')
  await goSection('oppe', 'OPPE / FPPE')
  await wait("document.querySelector('.oppeTabs')")
  await wait("!document.querySelector('.oppeFilterMeta')?.textContent.includes('Memuat')")
  await check('OPPE filter metadata stays inside its available column', async () => {
    const fits = await evaluate("(()=>{const e=document.querySelector('.oppeFilterMeta');return e.scrollWidth<=e.clientWidth+1})()")
    assert.ok(fits, 'OPPE filter summary overflows its grid column')
    await layout('OPPE')
  })
  await check('clinical OPPE interpretation notes remain visible', async () => {
    assert.ok(await evaluate("document.querySelector('.oppeHeaderNotes.workspaceClinicalDisclaimer').getBoundingClientRect().height>0"))
    const visible = await evaluate("Array.from(document.querySelectorAll('.oppeHeaderNotes.workspaceClinicalDisclaimer > span')).filter(e=>e.getBoundingClientRect().height>0).map(e=>e.textContent)")
    assert.ok(visible.includes('Skor bukan keputusan otomatis kewenangan klinis'))
    assert.ok(visible.includes('Indikator otomatis: wajib memiliki aturan atribusi aktif'))
  })
  await screenshot('oppe-1366')
  await clickText('.oppeTabs button', 'FPPE terfokus')
  await wait("document.querySelector('.fppeWorkspace')")
  await check('FPPE is still mounted through the authorized OPPE workspace', () => layout('FPPE'))
  await check('FPPE receives the canonical roster through its existing frame bridge', async () => {
    await wait(() => call(function (id) { const picker=document.querySelector('.fppeFramePanel iframe')?.contentDocument?.getElementById('staffPicker');return Boolean(picker && Array.from(picker.options).some(option=>option.value===id)) }, staff[0].id), 'FPPE roster option')
    const identity = await call(function (id) { const f=document.querySelector('.fppeFramePanel iframe'),d=f.contentDocument,p=d.getElementById('staffPicker');p.value=id;p.dispatchEvent(new f.contentWindow.Event('change',{bubbles:true}));return {name:d.getElementById('staffName').value,code:d.getElementById('staffId').value,unit:d.getElementById('unit').value} }, staff[0].id)
    assert.equal(identity.name, staff[0].display_name)
    assert.equal(identity.code, staff[0].employee_code)
    assert.equal(identity.unit, rooms[0].name)
  })
  await check('FPPE submit retains its required-field validation', async () => {
    const before = requests.filter(request => request.resource === 'oppe_fppe_evaluations' && request.method === 'POST').length
    await evaluate("document.querySelector('.fppeFramePanel iframe').contentDocument.getElementById('submitFppeBtn').click()")
    await wait("document.querySelector('.fppeFramePanel iframe').contentDocument.getElementById('integrationStatus').textContent.includes('Belum dapat diajukan')")
    assert.equal(requests.filter(request => request.resource === 'oppe_fppe_evaluations' && request.method === 'POST').length, before)
  })
  await check('FPPE keeps edits on a rejected save and waits for the server before success', async () => {
    failFppeWrites = true
    await evaluate("document.querySelector('.fppeFramePanel iframe').contentDocument.getElementById('saveFppeBtn').click()")
    await wait("document.querySelector('.fppeError') && !document.querySelector('.fppeBusyOverlay')")
    assert.equal(await evaluate("document.querySelector('.fppeFramePanel iframe').contentDocument.getElementById('staffName').value"), staff[0].display_name)
    failFppeWrites = false
    let started = false
    let release
    fppeWriteGate = { started: () => { started = true }, wait: new Promise(resolve => { release = resolve }) }
    await evaluate("document.querySelector('.fppeFramePanel iframe').contentDocument.getElementById('saveFppeBtn').click()")
    await wait(() => started, 'FPPE write reached the isolated server gate')
    assert.ok(await evaluate("Boolean(document.querySelector('.fppeBusyOverlay'))"))
    assert.equal(await evaluate("Boolean(document.querySelector('.fppeSuccess'))"), false)
    release()
    await wait("document.querySelector('.fppeSuccess')?.textContent.includes('tersimpan') && !document.querySelector('.fppeBusyOverlay')")
    assert.equal(fppeRecords[0].staff_id, staff[0].id)
    assert.equal(fppeRecords[0].status, 'draft')
  })
  await check('FPPE archive disclosure retains its real search and exports', async () => {
    await click('.fppeHistorySummary > summary')
    await wait("document.querySelector('.fppeHistoryItem')")
    await fill('.fppeLocalSearch', 'tidak-ada-tenaga-ini')
    await wait("!document.querySelector('.fppeHistoryItem')")
    await fill('.fppeLocalSearch', staff[0].display_name)
    await wait("document.querySelector('.fppeHistoryItem')")
    assert.equal(await evaluate("document.querySelectorAll('.fppeHistoryExportActions button').length"), 2)
    await fill('.fppeLocalSearch', '')
    if (await evaluate("document.querySelector('.fppeHistorySummary').open")) await click('.fppeHistorySummary > summary')
  })
  await screenshot('fppe-1366')
  await goModule('settings', 'Administrasi')
  await clickText('.settingsDestination', 'Pengaturan Umum')
  await wait("document.querySelector('#settings-active-panel')")
  await check('settings tabs support keyboard selection and linked panels', async () => {
    await evaluate("document.querySelector('#settings-tab-profile').focus()")
    await key('End')
    await wait("document.querySelector('#settings-tab-security[aria-selected=\"true\"]')")
    assert.equal(await evaluate("document.querySelector('#settings-active-panel').getAttribute('aria-labelledby')"), 'settings-tab-security')
    assert.equal(await evaluate("document.querySelectorAll('.pwForm input[type=\"password\"]').length"), 3)
    await screenshot('settings-1366')
  })
  await check('command palette filters and executes authorized destinations', async () => {
    await click('.commandPaletteTrigger')
    await wait("document.querySelector('#aureka-command-dialog')")
    await fill('.commandPaletteSearch input', 'Risk Register')
    await wait("Array.from(document.querySelectorAll('.commandPaletteOption strong')).some(e=>e.textContent==='Risk Register')")
    await evaluate("document.querySelector('.commandPaletteSearch input').focus()")
    const index = await evaluate("Array.from(document.querySelectorAll('.commandPaletteOption')).findIndex(e=>e.querySelector('strong')?.textContent==='Risk Register')")
    for (let step = 0; step < index; step++) await key('ArrowDown')
    assert.equal(await evaluate("document.querySelector('.commandPaletteOption[aria-selected=\"true\"] strong')?.textContent"), 'Risk Register')
    await key('Enter')
    await wait("!document.querySelector('#aureka-command-dialog') && location.hash==='#manajemen-risiko/register'")
  })
  await check('popover dismisses with Escape', async () => {
    await click('[data-workspace-popover-trigger="notifications"]')
    await wait("document.querySelector('.workspaceNotificationPanel')")
    await key('Escape')
    await wait("!document.querySelector('.workspaceNotificationPanel')")
  })
  await check('collapsed rail retains direct context navigation', async () => {
    await click('.workspaceSidebarMenuButton')
    await wait("document.querySelector('.sidebarIsCollapsed')")
    await goSection('fmea', 'FMEA')
    await wait("location.hash==='#manajemen-risiko/fmea'")
    await click('.workspaceSidebarMenuButton')
  })
  for (const width of testWidths) {
    await viewport(width, width <= 720 ? 844 : 900)
    await check(`responsive module layout at ${width}px`, async () => {
      for (const [id, label] of [
        ['home', 'Ringkasan'], ['quality', 'Mutu Klinis'], ['safety', 'Keselamatan Pasien'],
        ['risk', 'Manajemen Risiko'], ['staff', 'Tenaga Klinis'],
        ['analytics', 'Analitik & Laporan'], ['settings', 'Administrasi'],
      ]) {
        await goModule(id, label)
        if (id === 'home') {
          await wait("document.querySelector('.ovCell')")
          const matrixFits = await evaluate("(()=>{const e=document.querySelector('.ovMatrix'),p=e.closest('.ovPanel'),r=e.getBoundingClientRect(),b=p.getBoundingClientRect();return r.left>=b.left&&r.right<=b.right})()")
          assert.ok(matrixFits, 'Overview risk matrix is clipped by its card')
          await evaluate("Promise.all(Array.from(document.querySelectorAll('.ovKpi,.ovPanel')).flatMap(e=>e.getAnimations()).filter(a=>Number.isFinite(a.effect.getTiming().iterations)).map(a=>a.finished.catch(()=>{})))")
          await screenshot(`overview-${width}`)
        }
        const sections = await evaluate("Array.from(document.querySelector('.workspaceContextSelect select')?.options||[]).map(e=>({id:e.value,label:e.textContent}))")
        for (const section of sections) {
          await goSection(section.id, section.label)
          await wait("!document.querySelector('.moduleEnter .aurekaAsyncState.loading')")
          await evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))")
          await layout(label + ' / ' + section.label)
          if (id === 'quality') {
            await clickText('.qualityWorkspaceTabs button', 'Hasil Capaian')
            await wait("document.querySelector('.qra')")
            await layout(label + ' / ' + section.label + ' / Hasil Capaian')
            await clickText('.qualityWorkspaceTabs button', 'Form Logbook')
            await wait("!document.querySelector('.moduleEnter .aurekaAsyncState.loading')")
            if (section.id === 'audit-pathway') {
              await wait("document.querySelectorAll('.cpTile').length===6")
              await click('.cpTile')
              await clickText('.cpActions button', 'Audit pasien baru')
              await wait("document.querySelector('.cpAuditTable')")
              await layout('Clinical Pathway editor')
              const dayWidth = await evaluate("document.querySelector('.cpAuditTable th.cpDayCol').getBoundingClientRect().width")
              assert.ok(dayWidth >= 80, 'Clinical Pathway days are squeezed below a usable control width')
              await screenshot(`pathway-editor-${width}`)
              const controlsFit = await evaluate("Array.from(document.querySelectorAll('.cpCellControls')).every(e=>e.scrollWidth<=e.clientWidth+1)")
              assert.ok(controlsFit, 'Clinical Pathway status and detail controls overlap')
              const schedule = await evaluate("(()=>{const r=document.querySelector('.cpCell.required'),c=document.querySelector('.cpCell.conditional'),b=document.querySelector('.cpChoiceToggle input').getBoundingClientRect();return{required:r&&getComputedStyle(r).backgroundColor,conditional:c&&getComputedStyle(c).backgroundColor,checkbox:b.width}})()")
              assert.equal(schedule.required, 'rgba(145, 203, 81, 0.25)', 'Required CP days lost their original clinical color')
              if (schedule.conditional) assert.equal(schedule.conditional, 'rgba(255, 225, 53, 0.28)', 'Conditional CP days lost their original clinical color')
              assert.ok(schedule.checkbox >= 14 && schedule.checkbox <= 20, 'A generic field rule oversized the CP checkbox')
              const scoresFit = await evaluate("Array.from(document.querySelectorAll('.cpScoreGrid .cpScore')).every(e=>e.scrollWidth<=e.clientWidth+1&&e.querySelector('small').getBoundingClientRect().height>0)")
              assert.ok(scoresFit, 'Clinical Pathway results must fit and retain their clinical denominator/target context')
              await evaluate("document.querySelector('.cpAuditWrap').scrollIntoView({block:'center'})")
              await screenshot(`pathway-checklist-${width}`)
            }
          }
          if (id === 'analytics' && section.id === 'metadata') {
            for (const [value, label] of [['profiles', 'Kamus indikator'], ['review', 'Review “Lainnya”'], ['programs', 'Program kerja']]) {
              await goView('.metadataTabs', value, label)
              await layout('Metadata / ' + label)
              await screenshot(`metadata-${value}-${width}`)
            }
          }
        }
        if (id === 'settings') {
          await clickText('.settingsDestination', 'Pengaturan Umum')
          await wait("document.querySelector('#settings-active-panel')")
          await goView('.settingsTabs', 'security', 'Keamanan & Password')
          await layout('Pengaturan / Keamanan')
        }
      }
    })
    await goModule('staff', 'Tenaga Klinis')
    await goSection('oppe', 'OPPE / FPPE')
    await wait("document.querySelector('.oppeTabs')")
    await check(`all OPPE destinations and counts remain available at ${width}px`, async () => {
      const destinations = await evaluate("Array.from(document.querySelector('.oppeTabs select').options).map(e=>({value:e.value,label:e.textContent}))")
      assert.deepEqual(destinations.map(item => item.value), ['assessment', 'fppe', 'rules', 'history'])
      assert.ok(destinations.find(item => item.value === 'rules').label.includes('(0)'))
      assert.ok(destinations.find(item => item.value === 'history').label.includes('(0)'))
      for (const [value, label] of [['rules', 'Pemetaan indikator'], ['history', 'Riwayat penilaian'], ['assessment', 'Form & output OPPE']]) {
        await goView('.oppeTabs', value, label)
        await layout('OPPE / ' + label)
      }
      const filtersFit = await evaluate("(()=>{const e=document.querySelector('.oppeFilters');return e.scrollWidth<=e.clientWidth+1})()")
      assert.ok(filtersFit, 'OPPE scope filters overflow their available grid')
      await wait("!document.querySelector('.oppeFilterMeta').textContent.includes('Memuat')")
      if (width <= 1100) {
        assert.equal(await evaluate("getComputedStyle(document.querySelector('.oppeWorkGrid')).gridTemplateColumns.split(' ').length"), 1, 'OPPE squeezed its form into desktop columns')
        assert.equal(await evaluate("getComputedStyle(document.querySelector('.oppeAside')).gridTemplateColumns.split(' ').length"), 1, 'OPPE score cards must remain readable on narrow screens')
      }
      assert.ok(await evaluate("Array.from(document.querySelectorAll('.oppeScorePanel')).every(e=>e.scrollWidth<=e.clientWidth+1)"), 'An OPPE score card clips its text')
      await screenshot(`oppe-${width}`)
    })
    await goView('.oppeTabs', 'fppe', 'FPPE terfokus')
    await wait("document.querySelector('.fppeWorkspace')")
    await wait("document.querySelector('.fppeFramePanel iframe')?.contentDocument?.getElementById('staffPicker')")
    await wait("document.querySelector('.fppeFramePanel iframe').contentDocument.querySelectorAll('#staffPicker option').length>1")
    await check(`FPPE layout remains usable at ${width}px`, async () => {
      await layout('FPPE')
      const frame = await evaluate("(()=>{const f=document.querySelector('.fppeFramePanel iframe');return{viewport:f.contentWindow.innerWidth,document:f.contentDocument.documentElement.scrollWidth}})()")
      assert.ok(frame.document <= frame.viewport + 1, 'FPPE form itself overflows: ' + JSON.stringify(frame))
    })
    await screenshot(`fppe-${width}`)
    await goModule('quality', 'Mutu Klinis')
    await wait(() => call(function (count) { return document.querySelectorAll('.aqHideStatus tbody tr').length===count }, qualityRecords.length), 'Logbook row count')
    await screenshot(`logbook-${width}`)
    await check(`table columns remain reachable at ${width}px`, async () => {
      const selector = '.aqHideStatus .workspaceTableViewport'
      const overflowing=await call(function (selector) { const e=document.querySelector(selector);return e.scrollWidth>e.clientWidth+1 }, selector)
      if (overflowing) {
        await click('.aqHideStatus .workspaceTableHint button:last-child')
        await wait(() => call(function (selector) { return document.querySelector(selector)?.scrollLeft>0 }, selector), 'Table scroll')
        await call(function (selector) { document.querySelector(selector).scrollLeft=0 }, selector)
      } else {
        assert.ok(await call(function (selector) { const e=document.querySelector(selector);return e.querySelector('tbody tr td:last-child').getBoundingClientRect().right<=e.getBoundingClientRect().right+1 }, selector), 'The final column must be visible when no scroll controls are needed')
      }
    })
    if (width <= 720) {
      await check(`logbook editor fits the phone at ${width}px`, async () => {
        await click('.aqHideStatus tbody tr')
        await wait("document.querySelector('.aqPortal [role=\"dialog\"]')")
        await screenshot(`logbook-editor-${width}`)
        const fits = await evaluate(`(()=>{const d=document.querySelector('.aqEditorDialog').getBoundingClientRect(),f=document.querySelector('.aqPortal .aqFoot').getBoundingClientRect();return d.left>=0&&d.right<=innerWidth+1&&d.top>=0&&f.bottom<=innerHeight+1})()`)
        assert.ok(fits, 'Dialog or save actions are outside the phone viewport')
        await key('Escape')
        await wait("!document.querySelector('.aqPortal')")
      })
      await check(`phone drawer focus and Escape at ${width}px`, async () => {
        await click('.workspaceSidebarMenuButton')
        await wait("document.querySelector('.sidebar.mobileOpen')")
        await wait("(()=>{const r=document.querySelector('.sidebar').getBoundingClientRect();return r.left>=-.5&&r.right<=innerWidth})()")
        assert.ok(await evaluate("document.querySelector('.sidebar').contains(document.activeElement)"))
        await screenshot(`drawer-${width}`)
        await key('Escape')
        await wait("!document.querySelector('.sidebar.mobileOpen')")
        assert.ok(await evaluate("document.activeElement===document.querySelector('.workspaceSidebarMenuButton')"))
      })
      await goSection('audit-clinical-death', 'Audit Klinis dan Kematian')
      await wait("document.querySelector('.acd')")
      await layout('Clinical death mobile')
    }
  }
  await check('patient form values are not persisted in browser storage', async () => {
    assert.equal(await evaluate("Object.values(localStorage).some(value=>value.includes('Catatan Uji')||value.includes('Kronologis Ringkas'))"), false)
  })
  for (const role of ['PIC', 'VALIDATOR']) {
    await viewport(1366)
    await login(role)
    await check(`${role} menu visibility and guarded logbook controls`, async () => {
      assert.equal(await evaluate("Boolean(document.querySelector('.sidebarDomainItem[title=\"Rekomendasi dan Rencana Tindak Lanjut\"]'))"), false)
      await goModule('quality', 'Mutu Klinis')
      await wait("document.querySelector('.aqHideStatus')")
      if (role === 'VALIDATOR') {
        assert.equal(await evaluate("Boolean(document.querySelector('.aqAddButton') || document.querySelector('.aqImportButton'))"), false)
      } else {
        assert.equal(await evaluate("document.querySelector('select[aria-label=\"Unit\"]').disabled"), true)
      }
    })
    await check(`${role} logout remains functional`, async () => {
      await logoutWorkspace()
      await wait("document.querySelector('.aurekaPublic')")
    })
  }
  }
  await stopInterception()
  assert.deepEqual(exceptions, [], 'Browser runtime or interception exceptions')
  const report = { mode: 'isolated Supabase fixtures; no backend acceptance', checks, measurements, themeMatrix, themePerformance, requestCount: requests.length, runtimeExceptions: exceptions }
  writeFileSync(`${artifacts}/report.json`, JSON.stringify(report, null, 2))
  console.log(`Passed ${checks.length} browser checks; ${requests.length} mocked requests; no runtime exceptions.`)
  console.log('Artifacts: ' + artifacts)
} catch (error) {
  await screenshot('failure').catch(() => {})
  writeFileSync(`${artifacts}/failure.json`, JSON.stringify({ error: error.message, checks, exceptions, measurements: measurements.slice(-8) }, null, 2))
  throw error
} finally {
  try {
    await stopInterception()
  } finally {
    socket.close()
  }
}
