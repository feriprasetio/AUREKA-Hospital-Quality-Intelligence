export type OperationalSignals={
 year:number;room_id:number|null;as_of:string;scope:'authorized_records_only'
 quality:{records:number;ready:number;submitted_audits:number;submitted_reviews:number}|null
 episode_integrity:{records:number;linked_patient:number;complete_dates:number;invalid_sequence:number;unique_candidate_records:number;duplicate_candidate_records:number;dpjp_unique:number|null;dpjp_ambiguous:number|null}|null
 safety:{records:number;review_over_48h:number}|null
 risk:{open_due:number;open_very_high:number;mitigation_due:number}|null
 program:{overdue:number;awaiting_evaluation:number}|null
}
const obj=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0
const counts=(v:unknown,keys:string[])=>obj(v)&&keys.every(k=>count(v[k]))
const nullable=(v:unknown)=>v===null||count(v)
export function parseOperationalSignals(v:unknown,year:number,roomId:number|null):OperationalSignals{
 const invalid=()=>new Error('Sinyal operasional tidak sesuai kontrak sumber atau cakupan.')
 if(!obj(v)||v.year!==year||v.room_id!==roomId||v.scope!=='authorized_records_only'||typeof v.as_of!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v.as_of))throw invalid()
 if(v.quality!==null&&!counts(v.quality,['records','ready','submitted_audits','submitted_reviews']))throw invalid()
 if(v.safety!==null&&!counts(v.safety,['records','review_over_48h']))throw invalid()
 if(v.risk!==null&&!counts(v.risk,['open_due','open_very_high','mitigation_due']))throw invalid()
 if(v.program!==null&&!counts(v.program,['overdue','awaiting_evaluation']))throw invalid()
 if(v.episode_integrity!==null&&(!obj(v.episode_integrity)||!counts(v.episode_integrity,['records','linked_patient','complete_dates','invalid_sequence','unique_candidate_records','duplicate_candidate_records'])||!nullable(v.episode_integrity.dpjp_unique)||!nullable(v.episode_integrity.dpjp_ambiguous)))throw invalid()
 const d=v as OperationalSignals
 if(d.quality&&d.quality.ready>d.quality.records||d.safety&&d.safety.review_over_48h>d.safety.records)throw invalid()
 if(d.episode_integrity){
  const e=d.episode_integrity
  if(e.linked_patient>e.records||e.complete_dates+e.invalid_sequence>e.records||e.unique_candidate_records+e.duplicate_candidate_records>Math.min(e.linked_patient,e.complete_dates)||(e.dpjp_unique===null)!==(e.dpjp_ambiguous===null)||(e.dpjp_unique??0)+(e.dpjp_ambiguous??0)>e.records)throw invalid()
 }
 return d
}
export type Signal={id:string;label:string;module:string;count:number|null;source:string}
export function operationalRows(d:OperationalSignals):Signal[]{
 return [
 {id:'ready',label:'Logbook menunggu validasi (status siap)',module:'quality',count:d.quality?.ready??null,source:'quality_records'},
 {id:'cp',label:'Clinical Pathway diajukan',module:'clinical',count:d.quality?.submitted_audits??null,source:'clinical_pathway_audits'},
 {id:'audit',label:'Telaah klinis diajukan',module:'clinical',count:d.quality?.submitted_reviews??null,source:'clinical_death_audits'},
 {id:'incident',label:'Insiden menunggu review >48 jam',module:'safety',count:d.safety?.review_over_48h??null,source:'incidents'},
 {id:'risk',label:'Risiko terbuka sangat tinggi',module:'risk',count:d.risk?.open_very_high??null,source:'risk_register'},
 {id:'risk_due',label:'Risiko terbuka lewat tenggat',module:'risk',count:d.risk?.open_due??null,source:'risk_register'},
 {id:'rtp',label:'Mitigasi aktif lewat tenggat',module:'risk',count:d.risk?.mitigation_due??null,source:'mitigation_plans'},
 {id:'rtl',label:'RTL belum ditutup lewat tenggat',module:'analytics',count:d.program?.overdue??null,source:'aureka_gov_program_list'},
 {id:'evaluate',label:'RTL selesai menunggu evaluasi',module:'analytics',count:d.program?.awaiting_evaluation??null,source:'aureka_gov_program_list'},
 ]
}
export function episodeRows(d:OperationalSignals):{label:string;count:number|null}[]{
 const e=d.episode_integrity
 return [
 {label:'Record episode tervalidasi',count:e?.records??null},
 {label:'Terhubung Patient ID',count:e?.linked_patient??null},
 {label:'Tanggal masuk dan keluar berurutan',count:e?.complete_dates??null},
 {label:'Tanggal keluar mendahului masuk',count:e?.invalid_sequence??null},
 {label:'Kandidat kunci episode tunggal',count:e?.unique_candidate_records??null},
 {label:'Record dalam kunci episode ganda',count:e?.duplicate_candidate_records??null},
 {label:'Atribusi DPJP tunggal tercatat',count:e?.dpjp_unique??null},
 {label:'Atribusi DPJP lebih dari satu',count:e?.dpjp_ambiguous??null},
 ]
}
export function signalBrief(d:OperationalSignals,mode:'operational'|'episode'){
 const rows=mode==='episode'?episodeRows(d):operationalRows(d)
 return 'Tinjau snapshot agregat internal dari aureka_operational_signals; tahun profil '+d.year+', tanggal pemeriksaan '+d.as_of+', '+(d.room_id===null?'cakupan record berizin':'unit ID '+d.room_id)+'. '+rows.map(r=>r.label+': '+(r.count===null?'tidak tersedia':String(r.count))).join('; ')+'. Jelaskan prioritas verifikasi, keterbatasan cakupan dan usulkan tindak lanjut. Tidak tersedia bukan nol. Jangan menjumlahkan kategori yang tumpang tindih, menilai individu, menetapkan sebab klinis, atau mengubah record. Kandidat episode bukan Episode ID terverifikasi.'
}
