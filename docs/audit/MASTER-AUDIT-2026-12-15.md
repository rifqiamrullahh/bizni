# Bizni — Dokumen Audit Induk

- Tanggal audit: 15 Desember 2026
- Repository: `rifqiamrullahh/bizni`
- Baseline audit: `main` pada commit `13a45cb99786953ef5b61c7ec6c741a42293b436`
- Remediasi utama: PR #3 dan PR #5 sudah merged ke `main` (terbaru `27e6e2c10da56b55c9b3693af68749f91e92d395`)
- PR utama: [#3](https://github.com/rifqiamrullahh/bizni/pull/3) (merged)
- Jenis pemeriksaan: static code review terhadap file aplikasi, migrasi SQL, RLS, dan sebagian pengujian.
- Status: temuan audit; **belum merupakan daftar bug yang sudah diperbaiki**.

> Batasan: audit ini tidak menjalankan aplikasi secara lokal, tidak menjalankan seluruh test suite, dan tidak menguji database produksi. Istilah “belum ditemukan” berarti belum ditemukan pada jalur dan file yang diperiksa, bukan bukti mutlak bahwa tidak ada implementasi lain.

## 1. Ringkasan eksekutif

Fondasi multi-tenant, autentikasi, permission, checkout, sinkronisasi offline, dan billing sudah tersedia. Namun, Bizni belum siap disebut SaaS kasir yang siap operasional penuh.

Fokus sebelum peluncuran:
1. Tutup celah keamanan/isolasi cabang dan validasi transaksi.
2. Pastikan seluruh alur yang mengubah uang dan stok berjalan atomik.
3. Selesaikan modul operasional yang masih berupa skema atau placeholder.
4. Lengkapi kontrol operasional SaaS dan pengujian regresi.

## 2. Status remediasi per 15 Desember 2026

Remediasi utama sudah digabung ke `main` melalui [PR #3](https://github.com/rifqiamrullahh/bizni/pull/3). GitHub Actions run [49574232743](https://github.com/rifqiamrullahh/bizni/actions/runs/49574232743) lulus untuk lint, typecheck, 139 unit test, migrasi + database integration test, generated DB types, dan build. CI pass tidak menggantikan E2E browser yang disebutkan pada beberapa temuan.

| Temuan | Status |
|---|---|
| A-01 Bypass batas diskon offline | CI pass; SQL regression passed |
| A-02 RLS lintas cabang | CI pass; stock branch-isolation regression passed; perluas matriks tabel/role |
| A-03 Idempotency lintas cabang dan hasil duplicate | Implemented; cross-branch/concurrent duplicate E2E pending |
| A-04 Cache offline lintas cabang | CI pass; browser multi-tab cache E2E pending |
| A-05 Produk + stok awal atomik | CI pass; rollback regression passed |
| A-06 Validasi pajak SQL | CI pass; tax rejection regression passed |
| A-07 Workflow stock opname/transfer | Merged melalui [PR #5](https://github.com/rifqiamrullahh/bizni/pull/5); CI pass |
| A-08 Workflow penerimaan/pembayaran/retur pembelian | Open |
| A-09 Integritas item retur pembelian | CI pass; wrong-purchase-item regression passed |
| A-10 UI laporan dan pelanggan | Open |
| A-11 Akurasi dashboard terhadap retur | Open |
| A-12 UI dan administrasi loyalty | Open |
| A-13 Konsol Super Admin | Open |
| A-14 Rate limiter lintas instance | CI pass; shared counter regression passed |
| A-15 Batas multipart upload sebelum parsing | Implemented; oversized multipart runtime test pending |
| A-16 ACL helper otorisasi | CI pass; function ACL regression passed |
| A-17 Pembatasan update notifikasi | CI pass; column privilege regression passed |
| A-18 Batas byte body JSON | Implemented; multibyte/stream boundary test pending |
| A-19 Claim outbox lintas tab | CI pass; real multi-tab browser E2E pending |
| A-20 Respons idempotency memakai data tersimpan | Implemented; concurrent duplicate regression pending |

PR #3 sudah merged. Stock opname memakai snapshot awal, menyimpan hasil hitung melalui RPC, lalu mengunci saldo terkini dan merebase selisih sebelum membuat ledger movement. Transfer stok mengurangi saldo saat pengiriman, mendukung penerimaan parsial kumulatif yang aman di-retry, dan hanya mengubah status menjadi received setelah seluruh jumlah diterima. Kedua workflow sudah merged melalui PR #5; CI run [49581644637](https://github.com/rifqiamrullahh/bizni/actions/runs/49581644637) lulus untuk lint, typecheck, 139 unit test, migrasi + database integration test, generated DB types, dan build.

Temuan Open lain tetap memerlukan implementasi lanjutan; status tiap temuan tidak otomatis berubah hanya karena hardening utama sudah masuk ke `main`.

## 3. Daftar temuan dan prioritas

Prioritas:
- **P0 — blocker peluncuran:** risiko akses data lintas cabang/tenant, manipulasi transaksi, atau integritas keuangan/stok yang nyata.
- **P1 — wajib sebelum operasional luas:** alur bisnis penting belum lengkap atau dapat menghasilkan data tidak konsisten.
- **P2 — hardening:** ketahanan, skalabilitas, dan penyempurnaan kontrol.

### P0 — keamanan dan integritas transaksi

#### A-01. Batas diskon kasir dapat dilewati dengan source offline
- Lokasi: `src/features/sales/checkout.server.ts`, `supabase/migrations/20261128000011_business_functions.sql`.
- Temuan: pemeriksaan batas diskon kasir hanya dilakukan ketika transaksi bukan offline, sedangkan `source` berasal dari request klien. RPC `commit_sale` tidak mengulang validasi batas diskon tersebut.
- Risiko: request online dapat mengaku sebagai offline dan melewati batas diskon; transaksi tidak otomatis ditandai untuk review.
- Perbaikan: jangan jadikan source dari klien sebagai dasar pengecualian. Tegakkan batas diskon di server/RPC untuk semua transaksi atau buat aturan offline eksplisit dengan penanda review.
- Kriteria selesai: tes membuktikan cashier tanpa permission diskon tidak dapat melewati batas dengan mengganti source; transaksi offline yang sah mengikuti kebijakan yang terdokumentasi.

#### A-02. RLS beberapa tabel tidak membatasi akses berdasarkan cabang
- Lokasi: `supabase/migrations/20261128000009_rls.sql`.
- Temuan: kebijakan select untuk stock balances, receivable payments, purchases dan turunannya, cash sessions/movements, serta receivable reminders tidak konsisten memeriksa akses cabang.
- Risiko: anggota tenant dengan akses cabang terbatas dapat membaca data cabang lain, bergantung pada permission dan kebijakan tabel.
- Perbaikan: terapkan pemeriksaan `app.can_access_branch`/pola otorisasi cabang pada seluruh tabel branch-scoped; audit kebijakan parent-child agar konsisten.
- Kriteria selesai: tes RLS memakai dua cabang dan user yang hanya diberi akses ke salah satunya; user tidak dapat membaca atau memodifikasi data cabang lain melalui tabel maupun view.

#### A-03. Preflight idempotency berpotensi mengungkap transaksi cabang lain
- Lokasi: `src/features/sales/checkout.server.ts`.
- Temuan: pencarian duplikat menggunakan tenant dan client transaction ID tanpa memfilter/memastikan branch transaksi tersimpan sesuai cabang yang diminta.
- Risiko: user dengan akses ke cabang B yang mengetahui ID transaksi cabang A dapat menerima detail transaksi A pada jalur preflight.
- Perbaikan: cocokkan branch ID dan verifikasi akses cabang terhadap transaksi yang ditemukan sebelum mengembalikan data.
- Kriteria selesai: tes lintas cabang menghasilkan respons aman tanpa membocorkan detail; respons duplikat mengembalikan nilai transaksi tersimpan, bukan hasil hitung ulang dari request baru.

#### A-04. Cache katalog offline mencampur harga antar cabang
- Lokasi: `src/features/sync/db.ts`, `src/features/sync/catalog-sync.ts`, `src/features/sync/outbox.ts`, `src/features/sync/checkout-client.ts`.
- Temuan: primary key katalog lokal menggunakan variant ID, sedangkan harga dapat berbeda per cabang; operasi simpan/hapus cache bersifat tenant-wide.
- Risiko: sinkronisasi atau pergantian cabang dapat membuat POS offline memakai harga cabang lain.
- Perbaikan: scope key dan seluruh operasi katalog dengan tenant ID + branch ID.
- Kriteria selesai: dua cabang dengan harga berbeda tetap memiliki cache terisolasi, termasuk multi-tab, pergantian cabang, dan sinkronisasi ulang.

### P1 — alur bisnis, konsistensi, dan fitur wajib

#### A-05. Pembuatan produk dan stok awal tidak atomik
- Lokasi: `src/features/products/product-service.server.ts`.
- Temuan: produk disimpan sebelum permission inventory diperiksa dan stok awal dibuat.
- Risiko: produk dapat tersimpan meskipun permintaan stok awal gagal/ditolak; UI menerima error sementara data parsial sudah tercipta.
- Perbaikan: periksa semua permission sebelum mutasi; idealnya simpan produk, varian, dan stok awal dalam satu transaksi database/RPC.
- Kriteria selesai: kegagalan pada salah satu tahap tidak meninggalkan produk/varian/stok parsial.

#### A-06. SQL belum menghitung ulang pajak transaksi
- Lokasi: `supabase/migrations/20261128000011_business_functions.sql`.
- Temuan: validasi SQL memeriksa relasi subtotal, taxable amount, tax, shipping, dan grand total, tetapi belum menghitung ulang tax amount dari tax rate dan mode inclusive/exclusive.
- Risiko: defense-in-depth lemah jika jalur pemanggil server berubah atau ada kesalahan perhitungan.
- Perbaikan: hitung ulang nilai pajak di SQL dari input yang dipercaya/setting tersimpan dan bandingkan dengan nilai request.
- Kriteria selesai: tes pajak inclusive/exclusive, pembulatan, diskon, dan nilai batas membuktikan SQL menolak total pajak yang tidak konsisten.

#### A-07. Stock opname dan transfer stok belum memiliki alur penyelesaian
- Lokasi: `supabase/migrations/20261128000005_inventory.sql`, `supabase/migrations/20261128000011_business_functions.sql`.
- Temuan: tabel opname dan transfer tersedia; fungsi penyelesaian/konfirmasi yang menulis ledger stok belum ditemukan dalam fungsi yang diperiksa.
- Risiko: dokumen dapat ada tanpa alur final yang aman untuk mengubah stok.
- Perbaikan: implementasikan RPC atomik untuk submit/approve opname, pengiriman transfer, penerimaan transfer, pembatalan yang sah, dan ledger pergerakan stok.
- Kriteria selesai: status transition tervalidasi, stok asal/tujuan benar, tidak ada double-apply, dan setiap aksi tercatat pada stock movements.

#### A-08. Siklus pembelian belum lengkap
- Lokasi: `supabase/migrations/20261128000007_purchasing_loyalty_ar.sql`, `supabase/migrations/20261128000009_rls.sql`, `supabase/migrations/20261128000011_business_functions.sql`.
- Temuan: tabel purchase, purchase items, payments, returns tersedia; RPC penerimaan, pembayaran, dan retur tidak ditemukan pada fungsi yang diperiksa.
- Risiko: pembelian tidak dapat dianggap sebagai workflow lengkap yang menjaga stok, utang, dan ledger.
- Perbaikan: implementasikan penerimaan parsial/penuh, pembayaran, retur, status dokumen, dan mutasi stok/utang dalam transaksi atomik.
- Kriteria selesai: tes alur draft → received parsial/penuh → payment parsial/penuh → return, termasuk rollback dan idempotensi.

#### A-09. Relasi item retur pembelian tidak memastikan item berasal dari pembelian yang sama
- Lokasi: `supabase/migrations/20261128000007_purchasing_loyalty_ar.sql`.
- Temuan: foreign key purchase item hanya mengikat tenant, belum membuktikan item tersebut bagian dari purchase yang dirujuk oleh purchase return.
- Risiko: referensi silang antar dokumen pembelian dalam tenant yang sama.
- Perbaikan: gunakan composite foreign key/constraint atau validasi trigger/RPC yang memastikan purchase item milik purchase yang sama dan variant cocok.
- Kriteria selesai: database menolak purchase return yang berisi item dari purchase lain.

#### A-10. Halaman laporan dan pelanggan masih placeholder
- Lokasi: `src/app/(dashboard)/laporan/page.tsx`, `src/app/(dashboard)/pelanggan/page.tsx`.
- Temuan: halaman laporan dan pelanggan menampilkan status sedang disiapkan; dashboard summary bukan pengganti laporan operasional lengkap.
- Risiko: pemilik usaha tidak memiliki alur lengkap untuk analisis usaha dan pengelolaan pelanggan.
- Perbaikan: implementasikan daftar/detail/pencarian pelanggan serta laporan penjualan, produk, laba, pembayaran, retur, stok, dan ekspor dengan filter cabang/periode/izin.
- Kriteria selesai: halaman tidak lagi placeholder; query laporan mengikuti RLS, filter dan angka diuji terhadap data fixture.

#### A-11. Perhitungan dashboard tidak mengurangi retur secara konsisten
- Lokasi: `supabase/migrations/20261128000012_views_reports_storage.sql`.
- Temuan: revenue dan tren harian memakai grand total tanpa pengurangan retur; top products memakai line total tanpa mengurangi kuantitas/nilai retur; gross profit mengurangi refund amount langsung.
- Risiko: omzet, produk terlaris, dan laba dapat tidak akurat setelah retur.
- Perbaikan: tetapkan kebijakan akuntansi retur (tanggal pengakuan, refund, restock, HPP) lalu konsistenkan semua agregasi.
- Kriteria selesai: skenario retur parsial/penuh dengan restock dan tanpa restock menghasilkan omzet, unit terjual, refund, stok, dan laba sesuai kebijakan.

#### A-12. Loyalty belum memiliki pengelolaan operasional lengkap
- Lokasi: `supabase/migrations/20261128000007_purchasing_loyalty_ar.sql` dan area UI.
- Temuan: tabel loyalty rules/transactions/redemptions ada; antarmuka dan alur administrasi poin lengkap belum ditemukan.
- Risiko: aturan, saldo, koreksi, dan penukaran poin sulit dikelola serta diaudit.
- Perbaikan: bangun pengaturan aturan, ledger poin immutable, riwayat, redemption, reversal, dan kontrol permission.
- Kriteria selesai: saldo berasal dari ledger, tidak dapat diubah langsung oleh klien, redemption atomik dan idempotent.

#### A-13. Konsol Super Admin belum ditemukan
- Lokasi: area aplikasi dan migrasi tenancy/billing.
- Temuan: database memiliki konsep `is_super_admin`, tetapi halaman konsol platform untuk mengelola tenant/paket/status tidak ditemukan pada daftar halaman yang diperiksa.
- Risiko: operasi SaaS harus dilakukan manual melalui database atau tooling terpisah.
- Perbaikan: buat konsol terproteksi untuk tenant, status, plan, subscription, pembayaran, audit log, dan dukungan. Pastikan jalur admin tidak bergantung pada flag dari klien.
- Kriteria selesai: akses hanya super admin yang tervalidasi server-side; seluruh tindakan sensitif memiliki audit trail.

### P2 — hardening dan kesiapan skala

#### A-14. Rate limiter menggunakan penyimpanan in-memory per instance
- Lokasi: `src/lib/rate-limit.ts`.
- Temuan: counter hanya berlaku pada instance proses dan hilang saat restart.
- Risiko: batas efektif tidak konsisten pada deployment multi-instance/serverless.
- Perbaikan: gunakan shared store/rate-limit platform yang sesuai.
- Kriteria selesai: limit konsisten lintas instance dan ada test untuk fail-open/fail-closed sesuai endpoint.

#### A-15. Batas ukuran upload diperiksa setelah multipart diparse
- Lokasi: `src/app/api/products/import/route.ts`.
- Temuan: `request.formData()` dipanggil sebelum pemeriksaan ukuran file 5 MB.
- Risiko: body besar sudah dikonsumsi sebelum ditolak.
- Perbaikan: batasi ukuran request pada proxy/platform dan lakukan pemeriksaan streaming/content-length yang aman sebelum parsing jika runtime mendukung.
- Kriteria selesai: request oversize ditolak tanpa memuat seluruh file ke memori.

#### A-16. Helper otorisasi menerima user ID arbitrer
- Lokasi: `supabase/migrations/20261128000003_authz.sql`.
- Temuan: helper seperti `app.user_has_permission(user_id,...)` dan `app.user_can_access_branch(user_id,...)` menerima user ID bebas; grant execute pada seluruh fungsi schema app terlalu luas.
- Risiko: authenticated user dapat menggunakan helper sebagai oracle untuk mengetahui permission/akses user lain.
- Perbaikan: revoke execute helper arbitrer dari authenticated; sediakan wrapper berbasis `auth.uid()` untuk kebutuhan RLS; grant per fungsi dengan prinsip least privilege.
- Kriteria selesai: user biasa tidak dapat menguji permission/akses akun lain, sementara policy dan RPC sah tetap berjalan.

#### A-17. Notifikasi dapat diubah melebihi status dibaca
- Lokasi: `supabase/migrations/20261128000009_rls.sql`.
- Temuan: policy update mengizinkan perubahan row notifikasi bagi tenant member yang cocok, bukan hanya kolom read state.
- Risiko: pengguna dapat mengubah isi notifikasi atau mengubah cakupan penerima jika kolom lain dapat ditulis.
- Perbaikan: batasi update ke kolom read state melalui privilege kolom/RPC dan validasi user target.
- Kriteria selesai: pengguna hanya dapat menandai notifikasi miliknya dibaca/tidak dibaca dan tidak dapat mengubah isi/penerima.

#### A-18. Validasi batas body JSON tidak sepenuhnya berbasis byte
- Lokasi: `src/lib/utils/http.ts`.
- Temuan: pembatasan ukuran setelah membaca body memakai panjang string, bukan byte; content-length yang hilang/tidak valid juga berisiko membuat body dibaca penuh sebelum ditolak.
- Risiko: konsumsi memori berlebihan pada endpoint yang menerima JSON.
- Perbaikan: gunakan pembacaan streaming dengan batas byte yang tegas dan tolak content-length tidak valid sesuai kebijakan.
- Kriteria selesai: test multibyte, tanpa content-length, dan body oversize ditolak pada batas byte yang ditentukan.

#### A-19. Sinkronisasi offline memiliki risiko race pada fallback lock
- Lokasi: `src/features/sync/outbox.ts`, `src/features/sync/db.ts`.
- Temuan: fallback ketika Web Locks tidak tersedia tidak memberi jaminan lock lintas tab; device ID juga dibuat dengan pola yang perlu diuji terhadap race.
- Risiko: dua tab dapat memproses outbox bersamaan atau membuat identitas perangkat ganda.
- Perbaikan: gunakan mekanisme lock lintas tab yang teruji/transactional claim di IndexedDB; buat device ID secara atomik.
- Kriteria selesai: tes multi-tab dan browser tanpa Web Locks tidak mengirim transaksi yang sama dua kali atau menghilangkan antrean.

#### A-20. Alur duplikat checkout dapat mengembalikan ringkasan yang tidak persisten
- Lokasi: `src/features/sales/checkout.server.ts`, RPC `commit_sale`.
- Temuan: pada jalur race/duplicate, respons dapat dibangun dari kalkulasi request terkini alih-alih membaca nilai sale yang sudah tersimpan.
- Risiko: klien menerima total/hasil yang berbeda dari transaksi persisten.
- Perbaikan: setiap jalur duplicate mengembalikan representasi sale tersimpan.
- Kriteria selesai: retry dengan payload berbeda untuk client transaction ID yang sama tidak mengubah/mengaburkan hasil transaksi pertama.

## 4. Temuan yang sudah diperiksa dan tidak boleh dianggap bug aktif

- Proteksi eskalasi `is_super_admin` pada profile sudah memiliki trigger `app.protect_profile_columns()` dan `app.is_trusted_writer()` pada migrasi tenancy. Temuan lama tentang self-promotion melalui update profile **ditarik**.
- Billing manual: wrapper verifikasi pembayaran dibatasi untuk service role; tabel pembayaran tidak memberi client hak update/delete. Pemeriksaan yang dilakukan belum mencakup seluruh proses operasional, tetapi tidak ada temuan eksploitasi langsung dari bagian yang ditinjau.
- `dashboard_summary()` menggunakan SECURITY INVOKER dan view stock overview memakai `security_invoker = true`; hal tersebut baik, tetapi tidak meniadakan kebutuhan memperbaiki policy RLS tabel sumber.

## 5. Urutan pengerjaan yang disarankan

### Tahap 1 — tutup P0
1. A-01 batas diskon dan source offline.
2. A-02 RLS cabang seluruh tabel.
3. A-03 idempotency lintas cabang dan nilai duplicate.
4. A-04 isolasi cache katalog per cabang.
5. Tambahkan regression test untuk semua temuan di atas sebelum merge.

### Tahap 2 — integritas stok dan transaksi
1. A-05 produk + stok awal atomik.
2. A-07 stock opname dan transfer.
3. A-08 pembelian, penerimaan, pembayaran, retur.
4. A-09 relasi item retur pembelian.
5. Lengkapi alur retur penjualan dan audit ledger stok/uang.

### Tahap 3 — laporan dan fitur operasional
1. A-11 kebijakan retur dan perhitungan dashboard.
2. A-10 pelanggan dan laporan.
3. A-12 loyalty.
4. Selesaikan alur kas (buka/tutup sesi, cash movement, rekonsiliasi) jika belum lengkap pada UI/API.

### Tahap 4 — kesiapan SaaS
1. A-13 konsol Super Admin.
2. A-14 shared rate limiter.
3. A-15 dan A-18 batas request/upload.
4. A-16 least privilege helper database.
5. A-17 pembatasan update notifikasi.
6. A-19 sinkronisasi multi-tab dan A-20 respons duplicate.

## 6. Standar selesai sebelum dinyatakan siap rilis

- Semua P0 ditutup dan memiliki regression test.
- Semua workflow yang memengaruhi saldo kas, piutang, utang, stok, poin, dan pembayaran memakai transaksi database atomik.
- Setiap operasi yang bisa di-retry memiliki idempotency key dan hasil duplicate yang identik dengan data tersimpan.
- RLS diuji dengan minimal dua tenant, dua cabang, owner, manager, dan cashier yang akses cabangnya dibatasi.
- Tidak ada halaman placeholder pada fitur yang termasuk scope rilis.
- CI lulus: lint, typecheck, unit test, database test, build, dan E2E kritis.
- Uji manual: offline/online, koneksi putus setelah commit, multi-tab, pergantian cabang, dan pemulihan sinkronisasi.
- Dokumentasi backup/restore, monitoring error, audit log, dan prosedur penanganan pembayaran tersedia.

## 7. Catatan pengerjaan

Dokumen ini adalah baseline audit untuk memandu perbaikan. Setiap temuan harus diperbarui dengan:
- status: Open / In progress / Fixed / Verified;
- commit/PR yang memperbaiki;
- hasil test dan bukti verifikasi;
- catatan jika keputusan desain mengubah rekomendasi.

Jangan tandai temuan Fixed hanya karena kode telah diubah. Gunakan Verified setelah regression test dan pemeriksaan terkait lulus.
