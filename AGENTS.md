# Aturan untuk agen AI (ChatGPT/Codex, Claude, Copilot, dll.)

Baca ini sebelum mengubah repo AUREKA.

## Stack (versi dipatok)
- Next.js 16.5.0, React 19.3.1, TypeScript 7.0.2, Supabase JS 2.120.0.
- UI: React + Pure Custom CSS. DILARANG menambah Tailwind CSS atau UI kit eksternal. Jangan mengubah versi/dependensi tanpa persetujuan eksplisit.

## Token guardrails
- Gunakan `rg --files` dengan cakupan direktori dan glob yang relevan sebelum membuka file; baca hanya file dan rentang baris yang dibutuhkan. Jika memakai API GitHub, gunakan daftar path/tree sebagai ekuivalen.
- JANGAN PERNAH membaca atau memasukkan isi `package-lock.json`, `.next/`, `node_modules/`, `target/`, atau file data besar di `public/` dan `tests/fixtures/` ke konteks agen. Kecualikan semua path tersebut dari pencarian konten dan dump rekursif.
- Gunakan `package.json` untuk versi dan skrip. Tool build/test seperti npm boleh menggunakan lockfile, dependensi dan artefak secara normal; larangan berlaku untuk pembacaan/analisis oleh agen, bukan eksekusi tool yang diperlukan.

## Arsitektur performa
- Pertahankan UI di React + Pure CSS. Komputasi berat (validasi logbook, agregasi 189 indikator, real-cost) dipusatkan di Web Worker dan mesin Rust WASM sebagai target arsitektur. Jangan menggandakan logika berat di komponen React.
- Pertahankan worker Realcost yang dibangun lewat `scripts/build-realcost-worker.mjs`. Target modul Rust WASM: `crates/aureka-engine`. Jika modul belum ada, perlakukan sebagai target implementasi, bukan komponen yang sudah tersedia.
- Sediakan fallback JS deterministik dengan kontrak input/output dan hasil setara jika `wasm-pack`/`cargo` tidak tersedia di CI. Jangan mewajibkan toolchain Rust untuk build JS yang valid. Jika toolchain tersedia tetapi build WASM gagal, laporkan kegagalan; jangan menyamarkannya sebagai toolchain tidak tersedia.
- Pertahankan rumus indikator, pembulatan, status data, otorisasi server/RLS, dan makna hasil klinis. Worker/WASM tidak menggantikan pemeriksaan kewenangan server. Uji kesetaraan hasil sebelum mengaktifkan jalur baru.

## Verification gate
Setiap perubahan wajib lulus seluruh perintah berikut pada commit yang akan di-merge:

```sh
npm run typecheck
npm run test:unit
npm run test:data
npm run build
```

`npm run build` mencakup `scripts/verify-import-contrast-export.mjs`. Jangan melewati, menonaktifkan, atau melemahkan gate untuk meloloskan perubahan. Jika pemeriksaan belum dapat dijalankan atau gagal, nyatakan secara eksplisit dan jangan klaim lulus.

## Output style
- Jawab ringkas dalam poin teknis: perubahan, file terdampak, hasil verifikasi, blocker bila ada.
- Jangan mengulang isi file yang tidak berubah atau menampilkan log/diff besar; kutip bagian relevan saja.

## Tampilan (UI) — JANGAN diubah tanpa persetujuan Feri
- Tema baku: **Alkadrie**; Minimalis dan Modern tersedia. Keluarga tema disimpan di `localStorage['aureka-theme']`, mode independen Terang/Gelap/Sistem di `localStorage['aureka-mode-preference']`; keduanya diterapkan sebelum first paint. `data-skin="arktik"` dan `data-mode` tetap sebagai alias kompatibilitas.
- Jangan menghidupkan kembali stylesheet Solid Default atau material Arktik lama. Ketiga tema Pure CSS memakai satu kontrak token; jangan menimpa pilihan pengguna.
- Font: Plus Jakarta Sans (`next/font`, variabel `--font-aureka`).
- Urutan stylesheet didefinisikan oleh `app/aureka-global.css` (diimpor dari `app/layout.tsx`), bukan daftar import individual di layout. **Kebijakan permukaan tunggal** untuk semua workspace adalah `app/aureka-canvas-preferences.css` di posisi terakhir setelah seluruh legacy navigation. Ini adalah pemilik desain Canvas v2, bukan tempat menumpuk patch. Perbaiki aturan komponen di file asal bila memungkinkan; perubahan sistem permukaan bersama hanya boleh melalui kebijakan ini, dengan tes regresi, mode terang/gelap dan verifikasi visual. Jangan menambah stylesheet override lain.
- Arah gaya rinci ada di `DESIGN.md` (ukuran huruf, kontras, blur, bayangan, label, target sentuh). Baca sebelum mengubah tampilan.
- Prinsip: **Structured Shell, Cardless Content**: header dan sidebar solid terpisah, kanvas tenang, KPI/panel data transparan, kontrol bersarang lembut; NARA tidak termasuk perubahan konten. Form/dialog/konfirmasi dan input tetap memiliki permukaan serta batas yang jelas. Semua preferensi peramban diatur melalui Pengaturan > Preferensi Tampilan (`lib/ui/appearance-preferences.ts`), tanpa toggle Nyaman/Ringkas di header. Navigasi memakai satu registry tujuan dengan penyajian berbeda: sidebar permanen desktop dan tablet >768px (tidak tersembunyi di drawer), Material 3 dock bawah dan bottom sheet untuk viewport hingga 768px. Jangan menduplikasi hak akses atau rute. Animasi menghormati `prefers-reduced-motion`.

## Alur kerja
- Kerjakan di branch lalu buka Pull Request; **jangan push langsung ke `main`**.
- Pastikan seluruh Verification Gate dan CI yang relevan hijau sebelum merge.
- Perubahan skema/RLS Supabase ditulis sebagai file di `supabase/migrations/` untuk dijalankan Feri; sebutkan urutan menjalankannya.
- Jangan menaruh API key di kode klien.

## Standar engineering tambahan (Arctic Continuum)
Baca `docs/engineering/SKILL_GUIDED_ENGINEERING.md` dan `docs/engineering/skill-sources.json` untuk panduan eksternal yang dipatok pada commit. Gunakan prinsipnya, bukan installer atau hook otomatis. Standar AUREKA, kontrak klinis, perlindungan data dan spesifikasi Arctic Continuum yang disetujui tetap lebih tinggi. Uji perilaku pada interface publik, pertahankan rute/izin/rumus/ekspor, dan pisahkan kelulusan CI dari penerimaan produksi. Jangan menyimpan temuan keamanan rinci atau data klinis di repo publik.

## Agency Agents
Gunakan panduan peran, koordinasi, prioritas dan bukti pada `docs/engineering/AGENCY_AGENTS_DELIVERY.md`. Sumber dipatok pada manifest; tidak ada instalasi runtime. Jangan menyebut review independen atau agen paralel bila tidak benar-benar dijalankan.
