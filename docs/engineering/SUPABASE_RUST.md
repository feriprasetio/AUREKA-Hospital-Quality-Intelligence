# Rust untuk komputasi Supabase AUREKA

Inventaris saat perubahan dibuat mencakup 9 Edge Functions dan 318 migrasi SQL. Supabase Edge menjalankan handler Deno. Rust dapat dikompilasi menjadi WASM untuk kernel komputasi di dalam handler tersebut. Role, grant, RLS, indeks, transaksi, trigger, Auth, dan Storage tetap menggunakan kontrak Supabase/PostgreSQL.

| Area | Cakupan |
| --- | --- |
| `aureka-inm-calculate` | Rust menjumlahkan observasi kontinu berurutan. Pembentukan observasi, keputusan capaian, otorisasi pemanggil dan atestasi publikasi tetap di jalur kanonis. |
| `aureka-spm-source` | Rust menjumlahkan enam ukuran Visite untuk setiap bulan dan mempertahankan pemisahan status siap dan tervalidasi. Jalur sumber jatuh pasien, validasi cakupan, dan hidrasi rekonsiliasi tetap di jalur kanonis. |
| Username auth, reset dan provisioning akun | Handler mengorkestrasi Supabase Auth. Ukur latensi API sebelum mempertimbangkan pemindahan komputasi. |
| Analisis SPO, NARA, ingest dokumen, parser sekretariat | Ukur waktu parser, model, penyimpanan dan jaringan secara terpisah. Pindahkan fungsi komputasi murni bila hasil, batas sumber daya dan waktu ujung ke ujung dapat diverifikasi. |

## Build dan verifikasi

Bangun artefak dengan Rust 1.100.1 dan target `wasm32-unknown-unknown` menggunakan `node scripts/build-supabase-quality-wasm.mjs`. Opsi `--check` memastikan keluaran cocok dengan artefak yang tersimpan. Edge memuat byte WASM dari modul lokal, tanpa unduhan binary saat permintaan berjalan.

Kedua handler menggunakan JavaScript secara bawaan. Tetapkan `AUREKA_EDGE_QUALITY_WASM=1` hanya pada lingkungan uji saat mengukur beban yang representatif. Uji kemampuan runtime staging, hasil dengan data sintetis, latensi dingin dan hangat, serta memori. Hapus flag untuk kembali ke JavaScript. Hasil INM, atestasi, dan bentuk respons SPM sama di kedua jalur.

Pada Deno 2.9.6 lokal, median penjumlahan 31.044 angka adalah 0,007 ms dengan JS dan 0,023 ms dengan WASM. Rollup SPM 11 profil sekitar 0,0022 ms dengan JS dan 0,0025 ms dengan WASM dari buffer yang sudah dikemas. Angka mengukur kernel hangat, bukan permintaan Supabase ujung ke ujung. Prioritaskan pengurangan round-trip untuk kegagalan baca dashboard melalui PR #780.
