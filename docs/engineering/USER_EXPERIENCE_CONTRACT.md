# AUREKA — standar antarmuka operasional

- Utamakan data dan tindakan; judul satu kali, keterangan maksimal satu kalimat.
- Gunakan bahasa Indonesia operasional. Simpan kunci database, kode sistem dan status internal; terjemahkan hanya label tampilannya.
- Gunakan WorkspaceModuleHeader, WorkspaceTabs, WorkspaceTableViewport dan AsyncStatePanel sebelum membuat komponen baru.
- Gunakan workspaceUserHelp untuk rincian sumber/metodologi. Peringatan data sementara, risiko, akses, kegagalan, dan konfirmasi tindakan penting tetap terlihat.
- Filter memiliki label di atas isian, dapat membungkus, dan tidak boleh mendorong halaman keluar viewport. Tabel lebar bergulir dalam wadahnya; tabel yang dapat diedit tidak diubah menjadi kartu.
- Pertahankan tema, preferensi tampilan, fokus keyboard dan izin akses. Jangan menggunakan display:none untuk menyembunyikan pesan penting atau tindakan.
- Uji setiap modul pada lebar 360, 768, 1280 dan 1920 piksel, mode terang/gelap, serta ukuran teks besar; pastikan tidak ada overflow dokumen, benturan kontrol atau teks terpotong. Periksa juga keadaan kosong, gagal, memuat, modal, formulir, tabel dan hasil impor.
- Jalankan npm test dan npm run build sebelum menyatakan perubahan siap produksi. Pengujian kontrak sumber tidak menggantikan pemeriksaan visual browser.
- Kepemilikan CSS: token di design-tokens.css; navigasi di stylesheet navigasi; aturan keterbacaan dan toolbar lintas modul di aureka-user-experience.css; kontrak kontras akhir di aureka-contrast-guardrails.css. Jangan menambah patch global tanpa alasan. Migrasikan aturan lama secara bertahap dengan pengujian visual.
