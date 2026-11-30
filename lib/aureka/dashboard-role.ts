// S114–S117: presentation priorities only. Never grant access from role labels.
export type DashboardDestination = Readonly<{module:string;section:string;label:string;description:string}>
type Profile = Readonly<{label:string;description:string;destinations:readonly DashboardDestination[]}>
const destination=(module:string,section:string,label:string,description:string):DashboardDestination=>({module,section,label,description})
const quality=destination('quality','quality-overview','Ikhtisar mutu','Capaian dan pemantauan indikator')
const reporting=destination('quality','quality-reporting','Monitoring pelaporan','Kelengkapan pelaporan per unit')
const safety=destination('safety','overview','Keselamatan pasien','Pemantauan agregat dan tindak lanjut')
const risk=destination('risk','overview','Manajemen risiko','Profil dan pengendalian risiko')
const rtl=destination('analytics','recommendations','Rencana tindak lanjut','Tenggat dan status perbaikan')
const personal:Profile={label:'Workspace unit',description:'Pekerjaan dan pemantauan pada cakupan akun.',destinations:[quality,destination('quality','audit-indicators','Form logbook','Input dan review catatan indikator'),safety,risk]}
const profiles:Readonly<Record<string,Profile>>={
 PIC:personal,
 VALIDATOR:{label:'Workspace validator',description:'Telaah catatan dan capaian pada cakupan yang diizinkan.',destinations:[quality,reporting,destination('quality','audit-indicators','Form logbook','Catatan yang tersedia untuk telaah'),safety]},
 PMKP:{label:'Workspace Komite PMKP',description:'Validasi, keselamatan pasien dan pengendalian mutu.',destinations:[reporting,destination('quality','quality-reconciliation','Rekonsiliasi indikator','Tinjau antrean sumber dan respons'),safety,risk,rtl]},
 DIREKTUR:{label:'Workspace Direktur',description:'Ringkasan strategis dan prioritas tindak lanjut.',destinations:[quality,safety,risk,rtl]},
 ADMIN:{label:'Workspace Administrator',description:'Konfigurasi, kewenangan dan jejak aktivitas sistem.',destinations:[destination('settings','users','Pengguna dan role','Kelola akun sesuai hak akses'),destination('settings','units','Unit kerja','Konfigurasi cakupan unit'),destination('settings','permissions','Hak akses','Tinjau konfigurasi kewenangan'),destination('settings','audit','Audit log','Jejak aktivitas sistem')]},
 DEWAN_PENGAWAS:{label:'Workspace Dewan Pengawas',description:'Ringkasan sesuai akses pengawasan.',destinations:[quality,risk,rtl]},
 MANAGEMENT:{label:'Workspace Manajemen',description:'Pemantauan kinerja dan tindak lanjut.',destinations:[quality,reporting,safety,risk,rtl]},
 KABID:{label:'Workspace Kepala Bidang',description:'Pemantauan unit dan tindak lanjut.',destinations:[quality,reporting,safety,risk,rtl]},
}
export function resolveDashboardRole(role:string|null|undefined,canOpen:(destination:DashboardDestination)=>boolean){
 const profile=role&&Object.hasOwn(profiles,role)?profiles[role]:null
 if(!profile)return null
 return {...profile,destinations:profile.destinations.filter(canOpen)}
}
