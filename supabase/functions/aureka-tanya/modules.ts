export type NaraModuleSlug =
  | "mutu_indikator"
  | "ikp_keselamatan"
  | "icd10_coding"
  | "clinical_pathway"
  | "riset_statistik"
  | "eksekutif_pdsa";

export interface NaraModuleSpec {
  slug: NaraModuleSlug;
  label: string;
  shortTag: string;
  description: string;
  preferredTier: "fast" | "reasoning";
  maxOutputTokens: number;
  compactSystemPrompt: string;
  starterPrompts: string[];
}

export const NARA_MODULES: NaraModuleSpec[] = [
  {
    slug: "mutu_indikator",
    label: "Audit Mutu & Logbook",
    shortTag: "Mutu",
    description: "Analisis capaian 189 indikator, validasi catatan, dan deviasi target unit.",
    preferredTier: "fast",
    maxOutputTokens: 850,
    compactSystemPrompt: "Peran: Auditor Mutu RSUD S.S.M. Alkadrie. Jawab ringkas berbasis angka, soroti indikator di bawah target, sertakan tabel markdown jika ada perbandingan unit.",
    starterPrompts: [
      "Indikator mana yang tingkat validasinya masih di bawah 60%?",
      "Audit anomali dari berkas logbook yang saya unggah.",
    ],
  },
  {
    slug: "ikp_keselamatan",
    label: "Keselamatan Pasien & IKP",
    shortTag: "IKP",
    description: "Investigasi insiden, grading matriks risiko, dan evaluasi tindak lanjut RTL.",
    preferredTier: "reasoning",
    maxOutputTokens: 1100,
    compactSystemPrompt: "Peran: Komite Keselamatan Pasien RS. Klasifikasikan KPC/KNC/KTC/KTD/Sentinel, tentukan pita risiko (Biru/Hijau/Kuning/Merah), dan susun langkah RCA singkat.",
    starterPrompts: [
      "Evaluasi 8 laporan insiden aktif dan prioritas pencegahannya.",
      "Buat matriks grading risiko dari laporan insiden terlampir.",
    ],
  },
  {
    slug: "icd10_coding",
    label: "Validasi ICD-10 & Koding",
    shortTag: "ICD-10",
    description: "Verifikasi kesesuaian diagnosis klinis, kode ICD-10, dan potensi dispute klaim.",
    preferredTier: "fast",
    maxOutputTokens: 900,
    compactSystemPrompt: "Peran: Verifikator Koding Klinis ICD-10 & INA-CBGs. Validasi kode diagnosis utama/sekunder, tandai kode tidak spesifik (.9) atau potensi pending klaim dalam tabel.",
    starterPrompts: [
      "Periksa akurasi kode ICD-10 pada daftar resume medis terlampir.",
      "Identifikasi diagnosis yang berisiko pending klaim INA-CBGs.",
    ],
  },
  {
    slug: "clinical_pathway",
    label: "Clinical Pathway & Kematian",
    shortTag: "CP & Audit",
    description: "Evaluasi kepatuhan alur klinis, LOS, dan telaah audit kematian klinis.",
    preferredTier: "reasoning",
    maxOutputTokens: 1000,
    compactSystemPrompt: "Peran: Komite Medik & Audit Klinis. Evaluasi varians terapi, lama rawat (LOS), serta faktor yang dapat dicegah secara objektif.",
    starterPrompts: [
      "Analisis variasi LOS dan kepatuhan Clinical Pathway periode ini.",
      "Susun instrumen telaah audit klinis dari data episode terlampir.",
    ],
  },
  {
    slug: "riset_statistik",
    label: "Riset & Biostatistik",
    shortTag: "Statistik",
    description: "Uji korelasi, perbandingan proporsi, distribusi data, dan interpretasi p-value.",
    preferredTier: "reasoning",
    maxOutputTokens: 1200,
    compactSystemPrompt: "Peran: Biostatistikawan Klinis. Pilih uji statistik tepat (Chi-Square/Fisher/t-test/Mann-Whitney), tampilkan rumus/asumsi singkat dan interpretasi klinis.",
    starterPrompts: [
      "Uji hubungan antara kepatuhan SOP dan angka insiden pada berkas ini.",
      "Ringkas statistik deskriptif (mean, median, IQR) per variabel.",
    ],
  },
  {
    slug: "eksekutif_pdsa",
    label: "Ringkasan Eksekutif & PDSA",
    shortTag: "Eksekutif",
    description: "Sintesis rapat direksi dan matriks rencana perbaikan mutu (Plan-Do-Study-Act).",
    preferredTier: "reasoning",
    maxOutputTokens: 1100,
    compactSystemPrompt: "Peran: Konsultan Strategis Mutu RS. Sajikan 3 temuan kunci direksi dan tabel siklus PDSA (Target, Intervensi, PIC, Indikator Keberhasilan).",
    starterPrompts: [
      "Susun ringkasan eksekutif 1 halaman untuk rapat komite mutu.",
      "Buatkan matriks PDSA untuk indikator dengan capaian terendah.",
    ],
  },
];

export function orderNaraProviders(configured: string[], preferred: string, tier?: NaraModuleSpec["preferredTier"]): string[] {
  const tierProviders = tier === "reasoning" ? ["groq", "nvidia", "deepseek"] : ["gemini", "llm7"];
  const autoOrder = tier
    ? [...configured.filter(id => tierProviders.includes(id)), ...configured.filter(id => !tierProviders.includes(id))]
    : configured;
  return autoOrder.includes(preferred) ? [preferred, ...autoOrder.filter(id => id !== preferred)] : autoOrder;
}
