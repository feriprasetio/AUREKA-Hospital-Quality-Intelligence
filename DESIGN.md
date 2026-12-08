# DESIGN.md · Arah tampilan AUREKA

Pegangan gaya untuk semua agen AI (ChatGPT/Codex, Claude, Copilot) dan pengembang. Dibaca bersama `AGENTS.md`. Perubahan arah di file ini butuh persetujuan Feri.

Dial: ENERGY 1 / RHYTHM 1 / MOTION 2

## Identitas

- **Produk:** aplikasi kerja internal RSUD Sultan Syarif Mohamad Alkadrie untuk mutu, keselamatan pasien, dan manajemen risiko.
- **Pengguna:** staf unit, PIC mutu, Komite PMKP, dan manajemen. Banyak yang bukan orang IT dan sering memakai HP.
- **Sifat:** tenang, jelas, dan bisa dipercaya. Data didahulukan, hiasan belakangan. Isian harus cepat ("sat-set").

## Tema: Alkadrie, Minimalis, Modern

- Default Alkadrie: hijau institusi dengan aksen kuning logo, Minimalis: putih solid dan monokrom, Modern: navy dengan biru kontemporer. Masing-masing mendukung Terang, Gelap dan Sistem.
- Keluarga tema dan preferensi mode independen: `localStorage['aureka-theme']` dan `localStorage['aureka-mode-preference']`; `data-mode` adalah mode efektif kompatibilitas. Migrasi tema lama mempertahankan mode visual lama.
- Token kanonik di `app/design-tokens.css`, bridge alias di `app/aureka-canvas-preferences.css`. Header Modern navy; Alkadrie dan Minimalis mengikuti permukaan. Status klinis dan risk matrix dipertahankan.
- Structured Shell, Cardless Content: header solid, rail terpisah, kanvas tenang, panel/KPI transparan, kontrol bersarang lembut. Palet keluarga asli tetap tersedia; NARA dikecualikan dari perubahan ini. Form, dialog dan tabel tetap memiliki batas. Plus Jakarta Sans dan angka tabular pada KPI/tabel.

- Corak Insang hanya di belakang profil pengguna pada header; motif vektor tipis dengan warna tema, tanpa mengubah geometri, fokus, atau teks. Sembunyikan bila profil tidak tampil dan dalam forced colors. Tidak ada motif pada KPI atau kanvas.

## Aturan pakai

- **Ukuran huruf:** minimal 11px untuk teks apa pun. Isi tabel dan formulir 13 sampai 15px. Input di HP 16px supaya iOS tidak zoom.
- **Kontras:** teks normal minimal 4,5:1 dan teks besar 3:1, di ketiga tema.
- **Label:** huruf biasa (sentence case), tanpa huruf kapital berjarak lebar. Singkatan resmi (PMKP, FMEA, OPPE, ICU) tetap kapital.
- **Permukaan:** halaman workspace memakai **Structured Shell, Cardless Content**: header dan sidebar mempunyai permukaan berbeda dengan batas tipis, judul, KPI dan panel data langsung di atas kanvas, kontrol bersarang memakai bidang lembut. Jangan mengubah permukaan NARA. **Jangan** meratakan permukaan form, input, menu popup, konfirmasi, atau dialog keselamatan pasien. Konten informasi tetap transparan; preferensi lama dipertahankan untuk kompatibilitas. Blur tidak dipakai untuk panel isi.
- **Bayangan:** tanpa bayangan dekoratif pada panel/KPI; popup, dropdown dan toast tetap memakai elevasi overlay.
- **Radius:** 10 sampai 12px untuk kontrol form dan tombol; 16 sampai 20px untuk popup. Konten cardless tidak perlu radius; tidak semua kontrol dibuat pil.
- **Panah (→ ↗):** hanya kalau menunjukkan arah yang nyata (Berikutnya, Lanjut, alur A → B). Tidak dipakai sebagai hiasan tombol.
- **Emoji:** tidak dipakai di UI. Pakai ikon yang relevan atau tidak sama sekali.
- **Em dash (—):** tidak dipakai di teks UI. Sel kosong diisi `-`.
- **Target sentuh di HP/tablet:** minimal 48 × 48px pada viewport ≤768px dan 44 × 44px pada tablet yang lebih lebar, dengan jarak antar tombol. Dock smartphone harus menghormati safe-area, keyboard virtual, gesture OS, dan `prefers-reduced-motion`; sidebar tablet tetap terlihat.
- **Animasi:** halus (0,15 sampai 0,3 detik) untuk masuk halaman, hover, dan popup. Tidak ada animasi hiasan yang berulang terus. Semua berhenti saat `prefers-reduced-motion`.
- **Formulir:** di popup. Enter pindah kolom, Ctrl+S simpan, ada "Simpan & isi berikutnya" untuk input berulang.
- **Keadaan kosong / memuat / gagal:** selalu ada. Keadaan kosong menyebut penyebab dan satu langkah lanjut.
- **Navigasi:** satu sumber modul dan otorisasi: **desktop dan tablet >768px** sidebar kategori permanen dan selalu terlihat, **viewport ≤768px** Material 3 dock bawah dan bottom sheet untuk seluruh modul yang diizinkan. Perangkat sentuh berlayar lebar tidak otomatis berubah ke mode smartphone. Submenu kontekstual tetap tersedia di area kerja. Jangan gandakan sumber rute atau akses.

## Yang tidak boleh

- Angka, testimoni, atau klaim yang tidak berasal dari data nyata.
- Kembali ke tema Solid / "Solid Default" atau menghidupkan lagi komponen lama yang sudah dihapus.
- Menambah CSS override acak setelah desain Canvas v2. `app/aureka-canvas-preferences.css` adalah **satu-satunya kebijakan terminal** permukaan dan header workspace; perbaikan komponen spesifik dilakukan di file komponen, bukan ditambal dengan stylesheet baru. Jangan memakai reset generik yang menghilangkan batas form, dialog atau tabel yang diperlukan.
