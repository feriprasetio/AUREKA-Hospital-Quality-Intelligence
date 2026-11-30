# Peta penelusuran 145 layar Arctic Continuum v2.0

Baseline ae8c13875f6384e8e34020e266d5b8a15bb91e3f. ID layar, arketipe, dan entry point mengikuti Bab 11. Kolom sumber menunjuk kode terkait. Entry point spesifikasi dapat berupa konteks atau alias referensi. Status pilot menandai irisan migrasi yang teramati. Seluruh baris masih memerlukan penerimaan fungsi, akses, dan kondisi target. Pemetaan irisan S098–S143 diperbarui berdasarkan file sumber pada baseline 0e619d75ff6d43aba4ab4ec2d83bfa4bb1f1cbd9 dan perubahan S110 pada PR ini; status pilot tidak membuktikan runtime produksi.

| Layar | Arketipe | Entry point spesifikasi | Sumber terkait | Status baseline |
| --- | --- | --- | --- | --- |
| S001 · Portal transparansi AUREKA | PUBLIC PORTAL | PublicLandingPage | [PublicLandingPage](../../components/PublicLandingPage.tsx) | Pilot portal ringkas; PR #714; penerimaan terbuka |
| S002 · Indikator Nasional Mutu | DATA GRID | Publik / INM | [PublicLandingPage](../../components/PublicLandingPage.tsx) | Pilot katalog tabel, pencarian dan detail; PR #714; penerimaan terbuka |
| S003 · Kepatuhan Kebersihan Tangan | ANALYTICS | Publik / INM 01 | [PublicLandingPage](../../components/PublicLandingPage.tsx) | Terpetakan di kode |
| S004 · Penggunaan APD | ANALYTICS | Publik / INM 02 | [PublicLandingPage](../../components/PublicLandingPage.tsx) | Terpetakan di kode |
| S005 · Identifikasi Pasien | ANALYTICS | Publik / INM 03 | [PublicLandingPage](../../components/PublicLandingPage.tsx) | Terpetakan di kode |
| S006 · Waktu Tanggap Seksio Caesarea Emergensi | ANALYTICS | Publik / INM 04 | [PublicLandingPage](../../components/PublicLandingPage.tsx) | Terpetakan di kode |
| S007 · Waktu Tunggu Rawat Jalan | ANALYTICS | Publik / INM 05 | [PublicLandingPage](../../components/PublicLandingPage.tsx) | Terpetakan di kode |
| S008 · Penundaan Operasi Elektif | ANALYTICS | Publik / INM 06 | [PublicLandingPage](../../components/PublicLandingPage.tsx) | Terpetakan di kode |
| S009 · Waktu Visite Dokter | ANALYTICS | Publik / INM 07 | [PublicLandingPage](../../components/PublicLandingPage.tsx) | Terpetakan di kode |
| S010 · Pelaporan Hasil Kritis Laboratorium | ANALYTICS | Publik / INM 08 | [PublicLandingPage](../../components/PublicLandingPage.tsx) | Terpetakan di kode |
| S011 · Penggunaan Formularium Nasional | ANALYTICS | Publik / INM 09 | [PublicLandingPage](../../components/PublicLandingPage.tsx) | Terpetakan di kode |
| S012 · Clinical Pathway | ANALYTICS | Publik / INM 10 | [PublicLandingPage](../../components/PublicLandingPage.tsx) | Terpetakan di kode |
| S013 · Pencegahan Risiko Pasien Jatuh | ANALYTICS | Publik / INM 11 | [PublicLandingPage](../../components/PublicLandingPage.tsx) | Terpetakan di kode |
| S014 · Waktu Tanggap Komplain | ANALYTICS | Publik / INM 12 | [PublicLandingPage](../../components/PublicLandingPage.tsx) | Terpetakan di kode |
| S015 · Kepuasan Pasien | ANALYTICS | Publik / INM 13 | [PublicLandingPage](../../components/PublicLandingPage.tsx) | Terpetakan di kode |
| S016 · Keselamatan pasien — publik | ANALYTICS | Publik / keselamatan | [PublicLandingPage](../../components/PublicLandingPage.tsx) | Terpetakan di kode |
| S017 · Manajemen risiko — publik | ANALYTICS | Publik / risiko | [PublicLandingPage](../../components/PublicLandingPage.tsx) | Terpetakan di kode |
| S018 · Verifikasi sertifikat | FORM | Publik / verifikasi sertifikat | [PublicLandingPage](../../components/PublicLandingPage.tsx) | Pilot sebagian |
| S019 · Masuk AUREKA | FORM | Publik / login | [HomeClient](../../components/HomeClient.tsx) | Terpetakan di kode |
| S020 · Dashboard personal | EXECUTIVE | #beranda | [HomeLandingWorkspace](../../components/HomeLandingWorkspace.tsx) | Pilot deck dashboard; PR #711/#713; penerimaan terbuka |
| S021 · App Launcher | OVERLAY | Global / launcher | [ArcticCategoryNavigation](../../components/navigation/ArcticCategoryNavigation.tsx) | Usulan dengan dasar existing |
| S022 · Command Center | OVERLAY | Global / Ctrl+K | [ArcticQuickNavigation](../../components/navigation/ArcticQuickNavigation.tsx) | Pilot sebagian |
| S023 · Notifikasi & kotak masuk | ACTION INBOX | Global / notifikasi | [HomeClient](../../components/HomeClient.tsx) | Terpetakan di kode |
| S024 · NARA AI | INTELLIGENCE | #nara-ai | [NaraAIWorkspace](../../components/NaraAIWorkspace.tsx) | Terpetakan di kode |
| S025 · Category menu — Dashboard | MEGA MENU | Global / Category Bar / Dashboard | [ArcticCategoryNavigation](../../components/navigation/ArcticCategoryNavigation.tsx) | Pilot sebagian |
| S026 · Category menu — Register Pasien | MEGA MENU | Global / Category Bar / Register Pasien | [ArcticCategoryNavigation](../../components/navigation/ArcticCategoryNavigation.tsx) | Pilot sebagian |
| S027 · Category menu — Peningkatan Kinerja Klinis | MEGA MENU | Global / Category Bar / Peningkatan Kinerja Klinis | [ArcticCategoryNavigation](../../components/navigation/ArcticCategoryNavigation.tsx) | Pilot sebagian |
| S028 · Category menu — Peningkatan Mutu dan Keselamatan Pasien | MEGA MENU | Global / Category Bar / Peningkatan Mutu dan Keselamatan Pasien | [ArcticCategoryNavigation](../../components/navigation/ArcticCategoryNavigation.tsx) | Pilot sebagian |
| S029 · Category menu — Manajemen Rumah Sakit | MEGA MENU | Global / Category Bar / Manajemen Rumah Sakit | [ArcticCategoryNavigation](../../components/navigation/ArcticCategoryNavigation.tsx) | Pilot sebagian |
| S030 · Category menu — Pendidikan dan Pelatihan | MEGA MENU | Global / Category Bar / Pendidikan dan Pelatihan | [ArcticCategoryNavigation](../../components/navigation/ArcticCategoryNavigation.tsx) | Pilot sebagian |
| S031 · Category menu — Direktur dan Dewan Pengawas | MEGA MENU | Global / Category Bar / Direktur dan Dewan Pengawas | [ArcticCategoryNavigation](../../components/navigation/ArcticCategoryNavigation.tsx) | Pilot sebagian |
| S032 · Category menu — Pengaturan | MEGA MENU | Global / Category Bar / Pengaturan | [ArcticCategoryNavigation](../../components/navigation/ArcticCategoryNavigation.tsx) | Pilot sebagian |
| S033 · Direktori pasien | DATA GRID | #pasien/direktori-pasien | [PatientIndexTab](../../components/patient-registry/PatientIndexTab.tsx) | Pilot sebagian |
| S034 · Pola perawatan — ICD-10 | ANALYTICS | #pasien/pola-perawatan/icd | [PatientRegistryWorkspace](../../components/PatientRegistryWorkspace.tsx) | Terpetakan di kode |
| S035 · Pola perawatan — LOS | ANALYTICS | #pasien/pola-perawatan/los | [PatientRegistryWorkspace](../../components/PatientRegistryWorkspace.tsx) | Terpetakan di kode |
| S036 · Pola perawatan — Readmisi | ANALYTICS | #pasien/pola-perawatan/readmisi | [PatientRegistryWorkspace](../../components/PatientRegistryWorkspace.tsx) | Terpetakan di kode |
| S037 · Audit Realcost | AUDIT & EVALUATION | #peningkatan-kinerja-klinis/realcost | [RealcostAuditWorkspace](../../components/RealcostAuditWorkspace.tsx) | Pilot register detail episode dan retry; PR #715; penerimaan terbuka |
| S038 · Audit Clinical Pathway | AUDIT & EVALUATION | #peningkatan-kinerja-klinis/clinical-pathway | [ClinicalPathwayWorkspace](../../components/ClinicalPathwayWorkspace.tsx) | Pilot register kandidat dan audit; PR #715; penerimaan terbuka |
| S039 · Manual Clinical Pathway | DOCUMENT | #peningkatan-kinerja-klinis/clinical-pathway/manual | [ClinicalPathwayWorkspace](../../components/ClinicalPathwayWorkspace.tsx) | Terpetakan di kode |
| S040 · Capaian Clinical Pathway | ANALYTICS | #peningkatan-kinerja-klinis/clinical-pathway/hasil-capaian | [ClinicalPathwayWorkspace](../../components/ClinicalPathwayWorkspace.tsx) | Terpetakan di kode |
| S041 · Audit klinis | AUDIT & EVALUATION | #peningkatan-kinerja-klinis/audit-klinis | [ClinicalDeathAuditWorkspace](../../components/ClinicalDeathAuditWorkspace.tsx) | Pilot register kandidat dengan ringkasan on demand; PR #715; penerimaan terbuka |
| S042 · Audit kematian | AUDIT & EVALUATION | #peningkatan-kinerja-klinis/audit-kematian | [ClinicalDeathAuditWorkspace](../../components/ClinicalDeathAuditWorkspace.tsx) | Pilot register kandidat dengan ringkasan on demand; PR #715; penerimaan terbuka |
| S043 · Hasil audit klinis & kematian | ANALYTICS | #peningkatan-kinerja-klinis/audit-klinis-dan-kematian/hasil-capaian | [ClinicalDeathAuditWorkspace](../../components/ClinicalDeathAuditWorkspace.tsx) | Terpetakan di kode |
| S044 · Sekretariat — register UMANG | EVENT | #sekretariat/register | [SecretariatWorkspace](../../components/governance/SecretariatWorkspace.tsx) | Pilot sebagian |
| S045 · Undangan PIC | ACTION INBOX | #sekretariat/undangan | [SecretariatInvitationWorkspace](../../components/governance/SecretariatInvitationWorkspace.tsx) | Terpetakan di kode |
| S046 · Indikator mutu — overview | ANALYTICS | #indikator-mutu | [QualityIndicatorWorkspace](../../components/QualityIndicatorWorkspace.tsx) | Terpetakan di kode |
| S047 · Form logbook indikator | DATA GRID | #indikator-mutu/form-logbook | [QualityIndicatorWorkspace](../../components/QualityIndicatorWorkspace.tsx) | Terpetakan di kode |
| S048 · Profil indikator | DATA GRID | #indikator-mutu/profil-indikator | [QualitySettings](../../components/QualitySettings.tsx) | Pilot grid profil dan review versi teramati di kode; penerimaan terbuka |
| S049 · Hasil capaian — per unit | DATA GRID | #indikator-mutu/hasil-capaian/unit | [QualityResultsWorkspace](../../components/QualityResultsWorkspace.tsx) | Pilot sebagian |
| S050 · Hasil capaian — kategori indikator | DATA GRID | #indikator-mutu/hasil-capaian/kategori-indikator | [QualityResultsWorkspace](../../components/QualityResultsWorkspace.tsx) | Pilot sebagian |
| S051 · Monitoring pelaporan | DATA GRID | #indikator-mutu/monitoring | [QualityReportingMonitor](../../components/QualityReportingMonitor.tsx) | Pilot monitoring dengan read grid teramati di kode; penerimaan terbuka |
| S052 · Kinerja PIC | DATA GRID | #indikator-mutu/monitoring/kinerja-pic | [PicPerformanceWorkspace](../../components/PicPerformanceWorkspace.tsx) | Pilot kinerja PIC dengan read grid teramati di kode; penerimaan terbuka |
| S053 · Rekonsiliasi indikator | RECONCILIATION | #indikator-mutu/rekonsiliasi | [QualityReconciliationWorkspace](../../components/QualityReconciliationWorkspace.tsx) | Pilot dua antrean tabel; PR #716; penerimaan terbuka |
| S054 · Keselamatan pasien — overview | ANALYTICS | #keselamatan-pasien | [PatientSafetyWorkspace](../../components/PatientSafetyWorkspace.tsx) | Terpetakan di kode |
| S055 · Register insiden | DATA GRID | #keselamatan-pasien/incidents | [PatientSafetyWorkspace](../../components/PatientSafetyWorkspace.tsx), [ContinuumReadGrid](../../components/workspace/ContinuumReadGrid.tsx) | Pilot filter enum/angka/tanggal pada delapan tampilan register, saved view presentasi lokal; bukan filter universal server |
| S056 · Form pelaporan insiden | FORM | Register / tambah insiden | [PatientSafetyWorkspace](../../components/PatientSafetyWorkspace.tsx) | Terpetakan di kode |
| S057 · Impor Excel register insiden | RECONCILIATION | Register / impor Excel | [IncidentExcelImport](../../components/patient-safety/IncidentExcelImport.tsx) | Terpetakan di kode |
| S058 · Investigasi / RCA | WORKFLOW | #keselamatan-pasien/investigation | [PatientSafetyWorkspace](../../components/PatientSafetyWorkspace.tsx) | Terpetakan di kode |
| S059 · FMEA reaktif | DATA GRID | #keselamatan-pasien/fmea-reactive | [ReactiveFmeaWorkspace](../../components/ReactiveFmeaWorkspace.tsx) | Terpetakan di kode |
| S060 · Survei budaya keselamatan | FORM | #keselamatan-pasien/survey | [PatientSafetyWorkspace](../../components/PatientSafetyWorkspace.tsx) | Terpetakan di kode |
| S061 · Respons survei | DATA GRID | #keselamatan-pasien/responses | [PatientSafetyWorkspace](../../components/PatientSafetyWorkspace.tsx) | Terpetakan di kode |
| S062 · Manajemen risiko — overview | ANALYTICS | #manajemen-risiko | [RiskManagementWorkspace](../../components/RiskManagementWorkspace.tsx) | Terpetakan di kode |
| S063 · Risk register | DATA GRID | #manajemen-risiko/register | [RiskManagementWorkspace](../../components/RiskManagementWorkspace.tsx) | Terpetakan di kode |
| S064 · Mitigasi risiko / RTP | DATA GRID | #manajemen-risiko/mitigation | [RiskManagementWorkspace](../../components/RiskManagementWorkspace.tsx) | Terpetakan di kode |
| S065 · Koneksi risiko | OBJECT EXPLORER | #manajemen-risiko/connections | [RiskManagementWorkspace](../../components/RiskManagementWorkspace.tsx) | Terpetakan di kode |
| S066 · FMEA proaktif | DATA GRID | #manajemen-risiko/fmea | [RiskManagementWorkspace](../../components/RiskManagementWorkspace.tsx) | Terpetakan di kode |
| S067 · FMEA — overview | ANALYTICS | #manajemen-risiko/fmea-overview | [RiskManagementWorkspace](../../components/RiskManagementWorkspace.tsx) | Terpetakan di kode |
| S068 · Profil risiko | MATRIX | #manajemen-risiko/profile | [RiskManagementWorkspace](../../components/RiskManagementWorkspace.tsx) | Terpetakan di kode |
| S069 · Evaluasi efektivitas kontrol | DATA GRID | #manajemen-risiko/evaluation | [RiskManagementWorkspace](../../components/RiskManagementWorkspace.tsx) | Terpetakan di kode |
| S070 · Program kerja & area prioritas | DATA GRID | #sekretariat/program-kerja | [AnnualProgramWorkspace](../../components/governance/AnnualProgramWorkspace.tsx) | Terpetakan di kode |
| S071 · Area prioritas | DATA GRID | #sekretariat/program-kerja/area-prioritas | [AnnualProgramWorkspace](../../components/governance/AnnualProgramWorkspace.tsx) | Terpetakan di kode |
| S072 · Usulan indikator | FORM | #sekretariat/program-kerja/usulan-indikator | [IndicatorProposalWorkspace](../../components/IndicatorProposalWorkspace.tsx) | Terpetakan di kode |
| S073 · Timeline program | WORKFLOW | #sekretariat/program-kerja/timeline | [AnnualProgramWorkspace](../../components/governance/AnnualProgramWorkspace.tsx) | Terpetakan di kode |
| S074 · Standar Pelayanan Minimal (SPM) | DATA GRID | #indikator-mutu/spm | [SpmWorkspace](../../components/SpmWorkspace.tsx) | Pilot data-first teramati pada kode; penerimaan terbuka |
| S075 · Standar Prosedur Operasional (SPO) | DATA GRID | #indikator-mutu/spo | [StandardsProcedureWorkspace](../../components/StandardsProcedureWorkspace.tsx) | Pilot data-first teramati pada kode; penerimaan terbuka |
| S076 · Direktori tenaga kerja | DATA GRID | #sumber-daya-manusia/directory | [StaffDirectoryWorkspace](../../components/StaffDirectoryWorkspace.tsx) | Pilot sebagian |
| S077 · Tim dan penugasan | DATA GRID | #sumber-daya-manusia/team | [StaffTeamWorkspace](../../components/StaffTeamWorkspace.tsx) | Pilot roster data-first teramati di kode; penerimaan terbuka |
| S078 · OPPE | AUDIT & EVALUATION | #sumber-daya-manusia/oppe-fppe | [OppeAuditWorkspace](../../components/OppeAuditWorkspace.tsx) | Pilot register riwayat; penerimaan terbuka |
| S079 · FPPE | AUDIT & EVALUATION | #sumber-daya-manusia/fppe | [OppeAuditWorkspace](../../components/OppeAuditWorkspace.tsx) | Pilot register riwayat; penerimaan terbuka |
| S080 · In House Training | EVENT | #sumber-daya-manusia/training | [InHouseTrainingWorkspace](../../components/InHouseTrainingWorkspace.tsx) | Pilot sebagian |
| S081 · Peserta dan presensi IHT | DATA GRID | IHT / peserta & presensi | [InHouseTrainingWorkspace](../../components/InHouseTrainingWorkspace.tsx) | Pilot register presensi dan filter sertifikat; penerimaan terbuka |
| S082 · Orientasi mahasiswa | EVENT | #sumber-daya-manusia/student-orientation | [StudentOrientationWorkspace](../../components/StudentOrientationWorkspace.tsx) | Pilot sebagian |
| S083 · Certificate Engine | DOCUMENT | IHT / Orientasi / sertifikat | [InHouseTrainingWorkspace](../../components/InHouseTrainingWorkspace.tsx), [StudentOrientationWorkspace](../../components/StudentOrientationWorkspace.tsx) | Terpetakan di kode |
| S084 · Rekomendasi & rencana tindak lanjut | DATA GRID | #program/recommendations | [GovernanceProgramWorkspace](../../components/governance/GovernanceProgramWorkspace.tsx) | Terpetakan di kode |
| S085 · Executive briefing | EXECUTIVE | Dashboard / executive briefing (usulan) | [ValidatedIndicatorBriefing](../../components/quality/ValidatedIndicatorBriefing.tsx) | Pilot sebagian |
| S086 · Preferensi akun | CONFIGURATION | #pengaturan/profile | [GeneralSettings](../../components/GeneralSettings.tsx) | Terpetakan di kode |
| S087 · Keamanan akun | CONFIGURATION | #pengaturan/security | [GeneralSettings](../../components/GeneralSettings.tsx) | Terpetakan di kode |
| S088 · Pengguna dan role | DATA GRID | #pengaturan/users | [GeneralSettings](../../components/GeneralSettings.tsx) | Pilot register administrasi; gate akses dan penerimaan terbuka |
| S089 · Unit kerja | DATA GRID | #pengaturan/units | [GeneralSettings](../../components/GeneralSettings.tsx) | Pilot register administrasi; gate akses dan penerimaan terbuka |
| S090 · Tampilan & aksesibilitas | CONFIGURATION | #pengaturan/appearance | [GeneralSettings](../../components/GeneralSettings.tsx) | Terpetakan di kode |
| S091 · Preferensi sistem | CONFIGURATION | #pengaturan/system | [GeneralSettings](../../components/GeneralSettings.tsx) | Pilot review konfigurasi/matriks, konfirmasi dan pemuatan sumber; penerimaan terbuka |
| S092 · Hak akses | DATA GRID | #pengaturan/permissions | [GeneralSettings](../../components/GeneralSettings.tsx) | Pilot review konfigurasi/matriks, konfirmasi dan pemuatan sumber; penerimaan terbuka |
| S093 · Data saya | FORM | #pengaturan/mydata | [GeneralSettings](../../components/GeneralSettings.tsx) | Terpetakan di kode |
| S094 · Audit log | DATA GRID | #pengaturan/audit-log | [AuditLogWorkspace](../../components/governance/AuditLogWorkspace.tsx) | Pilot data-first teramati pada kode; penerimaan terbuka |
| S095 · Legal & publikasi | CONFIGURATION | #pengaturan/legal | [LegalAssetsWorkspace](../../components/governance/LegalAssetsWorkspace.tsx), [PublicPublicationDesk](../../components/governance/PublicPublicationDesk.tsx) | Terpetakan di kode |
| S096 · Quick actions | OVERLAY | Usulan AUREKA Next / quick | [ArcticQuickNavigation](../../components/navigation/ArcticQuickNavigation.tsx) | Usulan dengan dasar existing |
| S097 · Profil pengguna & peran | OVERLAY | Usulan AUREKA Next / profile | [HomeClient](../../components/HomeClient.tsx) | Usulan dengan dasar existing |
| S098 · Workspace tabs & session restore | OVERLAY | Usulan AUREKA Next / tabs | [ArcticCategoryNavigation](../../components/navigation/ArcticCategoryNavigation.tsx), [continuum-session](../../lib/aureka/continuum-session.ts) | Pilot sematan sesi; [batas](SESSION_FOCUS_S098_S102_S143.md) |
| S099 · Dynamic Inspector | INSPECTOR | Usulan AUREKA Next / inspector | [ContinuumInspector](../../components/workspace/ContinuumInspector.tsx), [StaffCrossModuleProfilePanel](../../components/StaffCrossModuleProfilePanel.tsx) | Pilot risiko/SDM; [batas](RISK_INSPECTOR_S099_S101_S103.md) |
| S100 · Context menu & toolbar | OVERLAY | Usulan AUREKA Next / context | [PatientSafetyWorkspace](../../components/PatientSafetyWorkspace.tsx) | Usulan dengan dasar existing |
| S101 · Split View | SPLIT VIEW | Usulan AUREKA Next / split | [ContinuumInspector](../../components/workspace/ContinuumInspector.tsx) | Pilot split register risiko; [batas](RISK_INSPECTOR_S099_S101_S103.md) |
| S102 · Focus Mode | FOCUS MODE | Usulan AUREKA Next / focus | [ArcticCategoryNavigation](../../components/navigation/ArcticCategoryNavigation.tsx) | Pilot focus mode; [batas](SESSION_FOCUS_S098_S102_S143.md) |
| S103 · Universal Preview | DOCUMENT | Usulan AUREKA Next / preview | [ContinuumInspector](../../components/workspace/ContinuumInspector.tsx) | Pilot quick look risiko; [batas](RISK_INSPECTOR_S099_S101_S103.md) |
| S104 · Background Jobs Center | DATA GRID | Dashboard / Pusat operasi impor | [OperationsCenter](../../components/workspace/OperationsCenter.tsx), [ImportSummaryJobs](../../components/workspace/ImportSummaryJobs.tsx) | Pilot pekerjaan persisten: worker cron untuk ekspor agregat impor mutu; antrean, pembatalan, permintaan idempoten, izin saat eksekusi/unduh. Impor masih browser-driven; belum seluruh domain |
| S105 · Skills Library | SKILLS | Usulan AUREKA Next / skills | [continuum-skill-library](../../lib/aureka/continuum-skill-library.ts), [ArcticCategoryNavigation](../../components/navigation/ArcticCategoryNavigation.tsx) | Pilot skill baca-saja; belum seluruh domain |
| S106 · Skill run — validasi & review | WORKFLOW | Usulan AUREKA Next / run | [RiskReviewSkill](../../components/workspace/RiskReviewSkill.tsx), [AggregateReportStudio](../../components/workspace/AggregateReportStudio.tsx) | Pilot preflight, review, ekspor draf; bukan mutasi |
| S107 · Document Studio & Report Composer | DOCUMENT | Usulan AUREKA Next / studio | [AggregateReportStudio](../../components/workspace/AggregateReportStudio.tsx) | Pilot laporan agregat; [batas](AGGREGATE_REPORT_STUDIO_S107.md) |
| S108 · Presentation Mode | EXECUTIVE | Usulan AUREKA Next / presentation | [AggregateReportStudio](../../components/workspace/AggregateReportStudio.tsx), [InfographicsDashboard](../../components/governance/InfographicsDashboard.tsx) | Pilot presentasi laporan; penerimaan visual terbuka |
| S109 · Activity Timeline | DATA GRID | Usulan AUREKA Next / activity | [risk-status-history](../../lib/aureka/risk-status-history.ts), [AuditLogWorkspace](../../components/governance/AuditLogWorkspace.tsx) | Pilot riwayat mitigasi dan aktivitas per objek Audit Log; metadata peristiwa, maksimum 500 hasil; bukan timeline universal |
| S110 · Undo / redo & global clipboard | OVERLAY | Usulan AUREKA Next / undo | [ArcticCategoryNavigation](../../components/navigation/ArcticCategoryNavigation.tsx), [continuum-session](../../lib/aureka/continuum-session.ts) | Pilot undo/redo sematan dan salin tautan; CI/review diperlukan; bukan undo klinis |
| S111 · Empty state & validasi | STATES | Usulan AUREKA Next / states | [AsyncStatePanel](../../components/AsyncStatePanel.tsx) | Usulan dengan dasar existing |
| S112 · Responsive desktop, tablet & mobile | RESPONSIVE | Usulan AUREKA Next / responsive | [AdaptiveWorkspaceShell](../../components/workspace/AdaptiveWorkspaceShell.tsx), [ArcticCategoryNavigation](../../components/navigation/ArcticCategoryNavigation.tsx) | Usulan dengan dasar existing |
| S113 · Motion storyboard | MOTION | Usulan AUREKA Next / motion | [AdaptiveWorkspaceShell](../../components/workspace/AdaptiveWorkspaceShell.tsx), [ArcticCategoryNavigation](../../components/navigation/ArcticCategoryNavigation.tsx) | Usulan dengan dasar existing |
| S114 · Workspace Kepala Ruangan | EXECUTIVE | Usulan / Workspace Kepala Ruangan | [HomeLandingWorkspace](../../components/HomeLandingWorkspace.tsx) | Pilot pintasan role melalui capability guard; gate penerimaan terbuka |
| S115 · Workspace Komite PMKP | EXECUTIVE | Usulan / Workspace Komite PMKP | [HomeLandingWorkspace](../../components/HomeLandingWorkspace.tsx) | Pilot pintasan role melalui capability guard; gate penerimaan terbuka |
| S116 · Workspace Direktur | EXECUTIVE | Usulan / Workspace Direktur | [HomeLandingWorkspace](../../components/HomeLandingWorkspace.tsx) | Pilot pintasan role melalui capability guard; gate penerimaan terbuka |
| S117 · Workspace Administrator | EXECUTIVE | Usulan / Workspace Administrator | [HomeLandingWorkspace](../../components/HomeLandingWorkspace.tsx) | Pilot pintasan role melalui capability guard; gate penerimaan terbuka |
| S118 · Workflow Studio | WORKFLOW | Usulan / Workflow Studio | [AggregateReportStudio](../../components/workspace/AggregateReportStudio.tsx), [GovernanceWorkflowStudio](../../components/governance/GovernanceWorkflowStudio.tsx) | Pilot template review baca-saja dan review PDCA/PDSA dengan aksi domain RTL berizin; studio workflow umum belum ada |
| S119 · Category-owned Skills — PMKP | SKILLS | Usulan / Category-owned Skills — PMKP | [continuum-skill-library](../../lib/aureka/continuum-skill-library.ts), [ArcticCategoryNavigation](../../components/navigation/ArcticCategoryNavigation.tsx) | Pilot katalog kategori; akses berdasarkan guard existing |
| S120 · Smart Data Grid — bulk review | DATA GRID | Usulan / Smart Data Grid — bulk review | [RiskManagementWorkspace](../../components/RiskManagementWorkspace.tsx) | Usulan dengan dasar existing |
| S121 · Time Machine — perbandingan versi | RECONCILIATION | Usulan / Time Machine — perbandingan versi | [ProfileVersionReview](../../components/quality/ProfileVersionReview.tsx), [SpoRevisionComparison](../../components/workspace/SpoRevisionComparison.tsx) | Pilot perbandingan versi profil, revisi SPO dengan nomor dokumen persis sama, dan metadata peristiwa audit (bukan versi record); [batas](PROFILE_RECONCILIATION_VIEW_HISTORY.md) |
| S122 · Arctic Polar Night | DATA GRID | Usulan / Arctic Polar Night | [AdaptiveWorkspaceShell](../../components/workspace/AdaptiveWorkspaceShell.tsx) | Usulan dengan dasar existing |
| S123 · OPPE — ekspor dokumen | DOCUMENT | Usulan / OPPE — ekspor dokumen | [OppeAuditWorkspace](../../components/OppeAuditWorkspace.tsx) | Usulan dengan dasar existing |
| S124 · Mobile — category navigation | RESPONSIVE | Usulan / Mobile — category navigation | [ArcticCategoryNavigation](../../components/navigation/ArcticCategoryNavigation.tsx) | Pilot sebagian |
| S125 · Motion — perpindahan kategori | MOTION | Usulan / Motion — perpindahan kategori | [ArcticCategoryNavigation](../../components/navigation/ArcticCategoryNavigation.tsx) | Usulan dengan dasar existing |
| S126 · Pemulihan akun | FORM | Public / recovery | [HomeClient](../../components/HomeClient.tsx) | Usulan dengan dasar existing |
| S127 · Konsol publikasi publik | DATA GRID | PublicPublicationDesk | [PublicPublicationDesk](../../components/governance/PublicPublicationDesk.tsx) | Pilot register publikasi dan pratinjau agregat; gate privasi terbuka |
| S128 · Direktori pasien — detail episode | INSPECTOR | Register Pasien / inspector | [PatientIndexTab](../../components/patient-registry/PatientIndexTab.tsx) | Usulan dengan dasar existing |
| S129 · Logbook — formulir input dan review | FORM | Indikator Mutu / input | [QualityIndicatorWorkspace](../../components/QualityIndicatorWorkspace.tsx) | Usulan dengan dasar existing |
| S130 · Clinical Pathway — checklist audit | FORM | Clinical Pathway / checklist | [ClinicalPathwayWorkspace](../../components/ClinicalPathwayWorkspace.tsx) | Usulan dengan dasar existing |
| S131 · OPPE — evaluasi terperinci | FORM | OPPE / detail | [OppeAuditWorkspace](../../components/OppeAuditWorkspace.tsx) | Usulan dengan dasar existing |
| S132 · OPPE — pratinjau ekspor | DOCUMENT | OPPE / export | [OppeAuditWorkspace](../../components/OppeAuditWorkspace.tsx) | Usulan dengan dasar existing |
| S133 · Impor — validasi konflik | RECONCILIATION | Reconciliation / preview | [QualityReconciliationWorkspace](../../components/QualityReconciliationWorkspace.tsx), [IncidentExcelImport](../../components/patient-safety/IncidentExcelImport.tsx) | Usulan dengan dasar existing |
| S134 · Impor — hasil dan pemulihan | RECONCILIATION | Operations / results | [QualityReconciliationWorkspace](../../components/QualityReconciliationWorkspace.tsx), [IncidentExcelImport](../../components/patient-safety/IncidentExcelImport.tsx) | Usulan dengan dasar existing |
| S135 · Indikator — data lineage | INSPECTOR | Quality / inspector | [QualityResultsWorkspace](../../components/QualityResultsWorkspace.tsx) | Pilot lineage profil aktif, rumus, snapshot dan provenance Excel; penerimaan lintas role terbuka |
| S136 · Akses ditolak / sesi berakhir | STATES | Global / authorization | [HomeClient](../../components/HomeClient.tsx) | Usulan dengan dasar existing |
| S137 · Loading, empty, error dan retry | STATES | Global / state | [AsyncStatePanel](../../components/AsyncStatePanel.tsx) | Usulan dengan dasar existing |
| S138 · Konflik perubahan simultan | RECONCILIATION | Global / version conflict | [ClinicalDeathAuditWorkspace](../../components/ClinicalDeathAuditWorkspace.tsx) | Usulan dengan dasar existing |
| S139 · Verifikasi sertifikat — tidak ditemukan | FORM | Public / verification | [PublicLandingPage](../../components/PublicLandingPage.tsx) | Pilot sebagian |
| S140 · Mobile — register dan detail | RESPONSIVE | Mobile / register | [PatientIndexTab](../../components/patient-registry/PatientIndexTab.tsx) | Usulan dengan dasar existing |
| S141 · Evidence review — berkas terkait | DOCUMENT | Evidence / preview | [SecretariatWorkspace](../../components/governance/SecretariatWorkspace.tsx) | Usulan dengan dasar existing |
| S142 · Perjalanan perbaikan mutu | WORKFLOW | Workflow / improvement | [GovernanceProgramWorkspace](../../components/governance/GovernanceProgramWorkspace.tsx) | Usulan dengan dasar existing |
| S143 · Session restore — perubahan scope | OVERLAY | Workspace / restore | [ArcticCategoryNavigation](../../components/navigation/ArcticCategoryNavigation.tsx), [continuum-session](../../lib/aureka/continuum-session.ts) | Pilot restore sematan; [batas](SESSION_FOCUS_S098_S102_S143.md) |
| S144 · Smart Data Grid — filter & saved views | OVERLAY | Grid / filters | [PatientSafetyWorkspace](../../components/PatientSafetyWorkspace.tsx) | Pilot sebagian |
| S145 · Bulk actions — review perubahan | DATA GRID | Grid / bulk | [RiskManagementWorkspace](../../components/RiskManagementWorkspace.tsx) | Pilot Register Risiko · [cakupan dan batas verifikasi](RISK_BULK_S145.md) |


### Increment 30 November 2026 — dashboard berbasis peran
S114–S117 memakai prioritas navigasi dari role aktual, tanpa role baru atau grant. PIC bukan otomatis Kepala Ruangan; tidak mengubah pemetaan jabatan. Filter capability menggunakan guard navigasi existing dan diperiksa lagi saat klik. Dashboard dan KPI di-remount saat konteks akun/unit/izin berubah. Semua baris tetap memerlukan bukti runtime dan penerimaan pengguna; bukan 100% coverage.


### Status inventaris setelah pembaruan visual
145 ID layar: 56 pilot, 63 terpetakan, 26 usulan, 0 lainnya. Kategori status adalah bukti pemetaan/implementasi parsial, bukan persentase penerimaan. Pengujian browser publik dan role ditambahkan pada PR ini; hasil menunggu CI.


### Increment OPPE/FPPE
Register riwayat data-first pada mode Arctic, kontrol ekspor existing dipertahankan, respons riwayat FPPE lama tidak digunakan saat perubahan unit. Tidak mengubah scoring, mekanisme penyimpanan/validasi, iframe FPPE, atau mesin PDF. S123/S132 masih memerlukan pembuktian otorisasi, provenance aset dan parity PDF. Belum merupakan penerimaan S078/S079 secara menyeluruh.


### Increment register administrasi
S088/S089: tabel native dengan viewport bersama, kontrol akun/unit dan RPC existing, status loading/error terpisah, pemuatan terbaru saja, remount saat akun/role berubah. Tidak ada perubahan role, policy, penghapusan histori atau izin. Uji self-escalation, mutation dan audit lengkap tetap gate terbuka.


### Increment S091/S092
Matriks membedakan izin eksplisit dari sel tidak diketahui/duplikat, filter pencarian/sensitif, shared viewport, konfirmasi perubahan per role dan reload sumber. Konfigurasi membedakan loading/error/empty dan menjaga draft lain ketika satu pengaturan tersimpan. RPC dan policy tidak diubah; negative permission dan concurrency multi-session masih memerlukan penerimaan runtime.


### Increment pendidikan
S081: shared viewport untuk register kegiatan/peserta, filter status peserta dan sertifikat, pencarian dalam snapshot kegiatan aktif. S082: shared viewport register orientasi, tahun terverifikasi, respons lama tidak menimpa tahun aktif, loading/error/no-match berbeda. Jalur presensi, reservasi, freeze snapshot dan mesin PDF existing dipertahankan; S083 tetap membutuhkan bukti PDF, QR dan otorisasi. Tidak ada penerbitan otomatis baru.
