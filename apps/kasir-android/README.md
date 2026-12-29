# Bizni Kasir WiFi · Android 1.0.0

Aplikasi kasir mandiri untuk Android 8+. Semua transaksi disimpan lokal. Setelah pemilik memasangkan kedua HP, layanan Wi-Fi berjalan otomatis. Izin INTERNET Android diperlukan untuk koneksi TCP ke alamat privat. Tidak ada akun cloud, server internet atau komputer pusat.

## Backup harian dan pemulihan

1. Masuk sebagai pemilik di setiap HP. Toko → Backup harian. Pilih jam setelah toko tutup, tentukan kata sandi, lalu pilih subfolder lokal seperti Dokumen/Bizni. Android meminta izin folder. File pertama langsung dibuat dan dibaca ulang. Pilih folder yang mengizinkan baca, tulis dan ganti nama.
2. Android menjadwalkan pemeriksaan berkala sekitar 30 menit sekali, tanpa jaringan. Waktu aktual bergantung pada baterai dan penjadwalan Android. Jika terlewat, aplikasi mengejar jadwal terakhir. Cek waktu sukses atau kegagalan di Toko. File lama tidak dihapus. Salin secara rutin ke media terpisah. Abaikan file .part dari penulisan terputus.
3. Simpan kata sandi di tempat aman terpisah. Pengaturan jadwal memakai Android Keystore. Uji pemulihan file menggunakan database sementara. Backup mencakup data operasional, keranjang, antrean dan riwayat sinkronisasi. Akun, PIN dan kunci pasangan tetap lokal. File lama tanpa riwayat tetap bisa dipulihkan.
4. Setelah aplikasi berhenti mendadak, buka kembali tanpa menghapus data. Cek nota dan stok sebelum mengulang pembayaran. Gunakan Periksa database. Jika data hilang, pulihkan file .bzk terakhir yang lolos uji pada profil kosong di HP terpisah. Jangan menimpa data aktif. Buat ulang akun dan pasangan, lalu aktifkan kembali jadwal. Transaksi setelah backup terakhir tidak ada dalam file tersebut.

## Pindah dari aplikasi uji

Paket baru id.bizni.kasir.offline dapat dipasang bersama versi uji id.bizni.kasir yang memakai tanda tangan berbeda. Hentikan transaksi sebentar. Simpan backup .bzk lama di luar folder aplikasi, buat profil pemilik di Bizni Kasir WiFi lalu pulihkan di toko kosong. Bandingkan stok, cabang, penjualan dan piutang sebelum mulai menjual di aplikasi baru. Buat ulang pengguna lokal dan pilih printer. Jangan jalankan dua kasir utama untuk toko yang sama. Simpan salinan lama sampai data terverifikasi.

## Riwayat di HP utama

Pemilik membuka Toko → Riwayat sinkronisasi atau mengetuk indikator di kasir lalu Riwayat. Pilih nama HP. Perbarui untuk memuat laporan terbaru. Riwayat dimulai setelah pembaruan dan tersimpan lokal di HP utama, termasuk backup 0.7.0 tetapi tidak dikirim saat sinkronisasi Wi-Fi. Terputus dicatat 90 detik setelah kabar terakhir, bukan waktu pasti Wi-Fi terputus. Jika aplikasi tidak berjalan selama interval tersebut, waktu putus merupakan perkiraan dari jeda laporan.

Rincian antrean memerlukan versi 0.6.4 di kedua HP. Laporan mencantumkan nomor nota, waktu transaksi pada HP kasir, operator, barang, jumlah, metode dan total. Nota baru saat tidak ada koneksi belum dapat diketahui HP utama. Setelah dikonfirmasi, nota keluar dari antrean dan tersedia di Laporan.

## Peringatan HP utama

Izinkan notifikasi Bizni di HP utama. Layanan memeriksa status sekitar setiap 10 detik. Setelah 90 detik tanpa kabar atau saat antrean mencapai 5 menit, muncul peringatan per HP. Atur batas antrean lewat Toko → Sinkronisasi Wi-Fi → Batas antrean (2, 5, 10, 15 menit). Peringatan hilang setelah kabar baru atau antrean selesai. Bila terputus, HP utama hanya tahu jumlah transaksi dari laporan terakhir. Versi 0.6.3 mengirim umur nota tertua, versi sebelumnya memakai awal antrean terpantau sebagai perkiraan. Perbarui seluruh HP.

## Status sinkronisasi di Kasir

Ketuk indikator di atas keranjang untuk melihat HP, waktu sinkronisasi dan antrean. Pemilik mengatur nama tiap HP di Toko → Sinkronisasi Wi-Fi → Nama HP. Lima karakter identitas pasangan membedakan HP tambahan. Perbarui semua perangkat agar nama dan antrean dilaporkan.

Status terhubung berarti layanan menerima kabar dalam 90 detik terakhir. Saat keranjang tidak kosong hanya status yang dipertukarkan. Waktu sinkronisasi berubah setelah data tersimpan atau kedua HP memastikan data sudah sama. Antrean pada HP tambahan berasal dari database lokal. HP utama menampilkan laporan terakhir dan tidak dapat mengetahui transaksi baru selama HP lain offline.

## Otomatis sejak 0.6.0

Perbarui kedua HP. Pemilik harus memasangkan setiap HP tambahan satu kali, termasuk pasangan manual 0.5.0. Menu Toko → Sinkronisasi Wi-Fi menampilkan status dan tombol untuk melupakan semua pasangan. Hapus pasangan pada kedua sisi bila perangkat dijual. Data yang pernah disalin tetap ada di perangkat tersebut.

Layanan aktif di latar belakang dengan notifikasi Android. Sambungkan ke Wi-Fi biasa yang mengizinkan komunikasi antarklien. Saat terputus, penjualan tetap tersimpan. Aplikasi mencoba kembali sekitar 5 detik sekali, memeriksa perubahan saat tidak ada antrean sekitar 30 detik sekali. Kosongkan keranjang di kedua HP. Sejak 0.6.1, layanan tetap berjalan setelah layar aplikasi ditutup dan dimulai otomatis setelah pembaruan APK atau setelah HP dinyalakan ulang dan dibuka kuncinya. Pasangan lama dipertahankan. Jika memilih Paksa berhenti, buka kembali aplikasi. Periksa izin mulai otomatis serta pembatasan baterai di pengaturan perangkat apabila layanan tidak berjalan. Jika IP berubah, penemuan otomatis memerlukan broadcast UDP di router. Izinkan TCP dan UDP lokal port 42716 serta TCP 42715 untuk pemasangan. Tidak ada akun internet yang diperlukan.

## Wi-Fi lokal

1. Gunakan satu HP utama dan satu atau lebih HP tambahan. Selesaikan keranjang dan sambungkan ke Wi-Fi yang sama dengan komunikasi antarklien diizinkan.
2. Pemilik HP utama memilih Toko → Sinkronisasi Wi-Fi → Pasangkan HP tambahan. IP dan kode berlaku untuk satu sambungan selama maksimal 90 detik. Kode memberikan akses ke seluruh data operasional termasuk laporan dan pelanggan. Hanya gunakan bersama pemilik tepercaya.
3. Pada instalasi baru di HP tambahan, buat profil pemilik lokal tanpa mengisi data. Buka menu yang sama lalu masukkan IP dan kode. Toko yang sudah berisi transaksi mandiri tidak dapat digabung otomatis.
4. HP tambahan menerima data dan cabang aktif dari HP utama. Akun, PIN, serta setelan printer tetap lokal. Kasir dapat menjual tanpa jaringan, termasuk piutang bagi pelanggan yang sudah terdaftar. Kelola barang, pelanggan, koreksi, pembatalan, cicilan, stok dan cabang di HP utama.
5. Biarkan layanan berjalan pada tiap HP. Nota HP tambahan dikirim terlebih dahulu, lalu data utama dikembalikan. Nota yang dikirim ulang memakai token yang sama. Bila koneksi terputus, ulangi dengan kode baru. Stok dapat menjadi minus saat beberapa HP menjual barang yang sama. Sinkronkan semua HP sebelum opname, retur dan tutup buku. HP tambahan mengambil perubahan secara berkala. Batas paket data terenkripsi sekitar 16 MB.
6. Backup HP tambahan mempertahankan peran dan antrean. Gunakan backup HP utama untuk memindahkan HP utama. Jangan menjalankan dua salinan utama dari backup yang sama.

## Pembaruan rilis

Sejak 0.5.0 hanya pasang APK rilis bertanda tangan tetap di atas aplikasi yang ada. Jangan hapus data atau mencopot aplikasi jika Android menolak paket. Buat backup sebelum memperbarui. CI hanya menghasilkan APK unsigned setelah pengujian. Naikkan versionCode untuk setiap rilis dan pertahankan ID aplikasi serta sertifikat. Jalankan java -cp apksig.jar SignRelease.java PRIVATE_DIR unsigned.apk release.apk dengan JDK 21 pada perangkat rilis privat. Simpan kasir.p12 dan local-pass secara aman di luar Git. SignRelease memeriksa sidik jari sertifikat dan tanda tangan v2/v3.

## Penggunaan dasar

1. Isi nama toko, pengguna pemilik, dan PIN enam angka. Simpan PIN secara aman. Tidak ada layanan pemulihan online.
2. Buka Barang → Tambah barang. Gunakan SKU atau barcode unik, harga dalam rupiah dan stok dalam unit bulat. Ketuk barang di daftar Barang untuk mengubah harga, menambah penerimaan, mencatat koreksi, atau melihat riwayat.
3. Pilih Kasir, cari barang atau gunakan scanner yang berfungsi sebagai keyboard dan mengirim Enter. Ketuk angka jumlah untuk mengubah kuantitas. Keranjang disimpan lokal. Stok minus dapat diaktifkan dari Toko.
4. Pilih Bayar atau tekan F8. Uang tunai dapat diikuti Enter. Diskon nominal dan pajak persen bulat bersifat opsional. Transfer dan QRIS adalah pencatatan manual. Pastikan uang telah diterima sebelum konfirmasi.
5. Tekan Cetak / PDF pada nota untuk menggunakan layanan cetak Android atau Simpan sebagai PDF. Berbagi melalui aplikasi lain dapat mengirim isi nota keluar perangkat. Periksa ketersediaan printer sendiri.
6. Laporan mengikuti tanggal perangkat. Catat pengeluaran atau buka nota untuk mencetak ulang atau membatalkan seluruh transaksi. Pembatalan mengembalikan stok dan mengeluarkan nota dari laporan hari penjualan. Pengembalian dana dilakukan secara manual.
7. Toko → Buat backup. Simpan berkas .bzk dan kata sandinya secara terpisah. Gunakan penyimpanan lokal atau USB agar tetap offline. Backup hanya untuk Bizni Kasir Android. Untuk memulihkan, buat profil baru, pilih Pulihkan backup sebelum menambah barang. Pengguna dan PIN perangkat tujuan dipertahankan. Ukuran backup dibatasi sekitar 16 MB.

## Batas operasional

Satu usaha dengan beberapa cabang lokal per instalasi. Backup mencakup data operasional, tanpa akun karyawan atau PIN. Buat kembali akun setelah pemulihan. Tidak menyinkronkan data ke Desktop atau Bizni LAN. Pembelian dicatat per SKU dengan harga modal terakhir. Sinkronisasi manual tersedia di menu Toko. Data aplikasi ada di perangkat. Buat backup dan verifikasi sebelum menghapus aplikasi atau mengganti HP. APK uji CI tidak boleh dipasang sebagai rilis. Jangan memakai paket uji sebagai satu-satunya salinan data toko.

## Pengujian

Dengan SDK Android 35 dan Build Tools 35.0.0, jalankan bash apps/kasir-android/build.sh. Jalankan test.sh hanya pada runner Linux sementara dengan akselerasi KVM. Pengujian menggunakan profil emulator terpisah dan menghapus database uji untuk latihan pemulihan. APK instrumentasi tidak termasuk dalam paket pengguna.

## Operasional 0.3.0

- Toko → Karyawan untuk membuat dan menonaktifkan akun. Kasir menjual, mengelola pelanggan dan menerima cicilan. Gudang mengelola stok dan supplier. Manajer dan Admin juga membuka laporan dan membatalkan nota. Hanya pemilik mengelola akun dan file data. Keranjang di perangkat dipakai bersama.
- Toko → Pembelian supplier → Tambah Supplier. Masukkan SKU terdaftar, unit, harga satuan dan nomor faktur. Gunakan nomor faktur yang sama untuk beberapa SKU. Retur mengurangi stok. Pembayaran supplier dan pengembalian dana dilakukan terpisah.
- Pilih pelanggan di pembayaran atau buat pelanggan baru. Piutang mencatat seluruh nilai sebagai tagihan. Terima cicilan tunai dari Toko → Pelanggan & piutang. Nota dengan cicilan tidak bisa dibatalkan. Omzet termasuk penjualan kredit, bukan saldo kas.
- Pindai kamera memakai ZXing Core 3.5.3 (Apache License 2.0, https://github.com/zxing/zxing). Arahkan kamera belakang ke barcode mendatar. Untuk printer Bluetooth Classic ESC/POS, pasangkan dahulu di Android lalu buka Toko → Printer Bluetooth. Uji cetak sebelum mengaktifkan cetak otomatis. Gunakan PDF untuk perangkat lain.
- Toko → Impor / ekspor Excel. Gunakan file .xlsx hasil ekspor sebagai contoh, lembar pertama, tanpa rumus, SKU berupa teks. Hanya SKU baru. Untuk XLS biner lama simpan ulang sebagai .xlsx. Ekspor SID berbentuk OOXML dapat dibaca langsung.
- Untuk pindah dari 0.2.0, simpan backup .bzk di luar direktori aplikasi dan uji pemulihan di HP lain sebelum mencopot versi lama. Versi baru membaca backup lama, versi lama tidak membaca backup baru.

## Perubahan 0.4.0

- Sebelum mencopot aplikasi lama, simpan backup .bzk di luar folder aplikasi dan uji pemulihan di perangkat terpisah. Buat akun pemilik di instalasi kosong lalu pulihkan data. Buat ulang akun karyawan, pilih printer dan periksa jumlah stok serta saldo.
- Toko → Cabang & gudang. Pemilik membuat cabang, manajer dapat berpindah setelah keranjang kosong. Tiap cabang memiliki stok dan laporan sendiri. Katalog, harga, harga modal terakhir, pengguna, pelanggan dan piutang dipakai bersama. Transfer langsung memindahkan stok pada HP yang sama. Cabang aktif berlaku bagi semua pengguna HP.
- Toko → Stok opname. Masukkan SKU dan jumlah fisik akhir per barang. Ketuk baris untuk menghapusnya. Sebelum menekan Terapkan, pastikan tidak ada pergerakan stok selama menghitung. Daftar sementara tidak disimpan jika keluar.
- Pembelian tempo dicatat per SKU. Buka supplier untuk membayar bertahap. Retur tidak boleh melebihi utang tersisa. Dana di luar aplikasi diselesaikan manual.
- Laporan → nota → Retur per barang. Pembagian diskon dan pajak proporsional dengan nilai barang. Stok kembali ke cabang penjualan. Piutang dikurangi lebih dulu. Sisa pengembalian dibayarkan manual. Omzet bersih mengurangi retur pada tanggal pengembalian.
- Label barcode Code 128 melalui layanan cetak Android atau PDF A4, 5 × 12 per lembar. Uji hasil pada kertas biasa sebelum mencetak banyak.
- Impor menerima sheet pertama Excel OOXML, 26 kolom pertama. Pilih kolom SKU, nama, harga, modal dan stok. Untuk SID periksa pilihan TOKO atau GUDANG. SKU wajib unik. Simpan barcode sebagai teks.

## Shift kasir dan pembayaran 0.8.0

Perbarui semua HP mulai dari HP utama. Buat backup setiap HP dahulu. Buka shift dari Kasir dan isi modal awal, termasuk jika nol. Satu shift aktif per HP. Tutup sebelum berganti kasir atau cabang. Manajer dapat menutup shift kasir lain. Masukkan uang fisik untuk melihat selisih terhadap kas seharusnya. Riwayat menampilkan 30 shift terakhir di cabang aktif. Shift dan keranjang tertahan masuk backup lokal masing-masing HP. Wi-Fi membawa nota beserta diskon dan bagian transfer, tanpa menggabungkan laci kas.

Kas seharusnya menghitung modal awal, penjualan tunai bersih setelah kembalian, bagian tunai pembayaran kombinasi, serta penerimaan cicilan. Dikurangi pengeluaran, dana retur yang dibayar tunai dan pembatalan bagian tunai selama shift di HP tersebut. Catat pengeluaran, retur tunai dan pembatalan pada HP yang mengeluarkan uang. Pembelian stok dan pembayaran supplier dianggap terpisah dari laci kasir.

Tahan transaksi menyimpan barang, jumlah dan diskon per unit tanpa memesan stok. Lanjutkan melalui Tertahan dengan keranjang kosong. Harga mengikuti katalog terbaru. Diskon rupiah per unit harus di bawah harga jual. Diskon nota diterapkan setelah diskon barang, sebelum pajak. Untuk Tunai + Transfer masukkan uang tunai yang diterima dan nominal transfer yang sudah dikonfirmasi secara manual. Kelebihan dibayar kembali tunai.

## Stok, faktur dan harga 0.9.0

Cadangkan dahulu, selesaikan sinkronisasi, lalu perbarui HP utama dan semua HP kasir. Batas stok dan harga khusus diatur pada Barang. Pantau stok menampilkan barang minus, habis atau mencapai batas, serta nilai stok positif di cabang aktif. Opname membandingkan stok ketika baris ditambahkan dengan stok saat penyimpanan. Hitung ulang dan tambahkan kembali baris yang berubah.

Toko → Pembelian supplier → pilih supplier → Faktur pembelian baru. Tambah satu baris per SKU, maksimal 500 SKU. SKU sama memperbarui baris. Periksa jumlah dan harga per unit. Sejak 1.0.0, baris yang ditambahkan tersimpan sebagai draf. Nomor faktur jika diisi harus unik per cabang dan supplier. Penyimpanan sekaligus memperbarui stok dan harga modal terakhir pada katalog bersama. Pembayaran tempo per faktur dialokasikan menurut urutan baris. Retur tempo dibatasi sisa utang per baris.

Manajer atau pemilik mengaktifkan member melalui Toko → Pelanggan & piutang. Pilih pelanggan saat membayar. Berlaku harga terendah per SKU di antara eceran, grosir jika mencapai kuantitas minimal, dan harga member aktif. Diskon per unit tambahan berlaku setelah harga khusus. Nota menyimpan harga akhir dan total potongan per unit.

Laporan → Laba rugi menyajikan hasil usaha per cabang dan periode tanggal lokal inklusif. Penjualan setelah diskon termasuk piutang dikurangi retur dan pajak bersih, lalu HPP historis setelah retur serta pengeluaran tercatat. Pembelian stok, cicilan dan pelunasan utang tidak dihitung ulang. Nota batal dikeluarkan dari tanggal penjualan. Laba disembunyikan bila ada modal nol. Periksa antrean HP sebelum menggunakan rekap.

## Tampilan 0.10.0

Pemilik masuk ke Beranda cabang aktif. Grafik tujuh hari memakai omzet setelah retur termasuk pajak. Jumlah nota dan unit terjual mengabaikan pembatalan, unit ditampilkan sebelum retur. Laba usaha memakai perhitungan yang sama dengan Laporan. Ketuk Perbarui beranda atau buka kembali Beranda untuk memuat data baru.

Navigasi bawah mengikuti hak akses. Pada lebar minimal 700 dp, Beranda dan Kasir memakai dua panel dengan gulir terpisah. Di HP ketik nama atau barcode untuk memfilter katalog. Kosongkan pencarian untuk melihat keranjang kembali. Bayar tetap tersedia di bawah. Uang pas, Rp50.000 dan Rp100.000 mengisi nominal tanpa langsung menyimpan. F8 dan Enter tetap didukung.

## Lisensi Android 0.11.0

Satu lisensi permanen untuk satu kode perangkat Android, termasuk tiap HP kasir tambahan. Sebelum memperbarui dari versi lama, selesaikan sinkronisasi dan simpan backup setiap HP. Saat pertama kali memakai 0.11.0, salin kode perangkat dan sampaikan ke penjual. Tempel seluruh kode balasan lalu pilih Aktifkan lisensi. Tidak ada pemeriksaan waktu atau panggilan server. Setelah aktivasi, login lama dan data SQLite tetap digunakan. Pemilik bisa membuat backup sebelum aktivasi dengan nama pengguna dan PIN. Sinkronisasi otomatis menunggu aktivasi.

Toko → Lisensi Bizni menampilkan status, nomor dan salinan kode aktivasi. Simpan kode secara pribadi. Pembaruan dengan identitas aplikasi dan penanda tangan yang sama mempertahankan aktivasi selama data dan kode perangkat tetap sama. Jika data aplikasi dihapus, masukkan kembali kode bila identitas perangkat masih sama dan pulihkan backup toko. Lisensi tidak ikut disalin dalam backup. Perubahan HP, profil Android atau reset pabrik dapat memerlukan penerbitan ulang. Tidak tersedia pencabutan jarak jauh. Penjual perlu mencatat nomor lisensi, perangkat serta bukti penjualan sendiri.

APK distribusi hanya memuat kunci publik penerbit. Simpan alat HTML penerbit terenkripsi dan sandinya secara terpisah di luar repositori. Pengujian emulator memakai pasangan kunci sementara, memeriksa contoh tanda tangan penerbit asli, serta memeriksa bahwa kunci pengujian tidak masuk APK distribusi.

## Kandidat distribusi 1.0.0

Perbarui di atas 0.11.0 setelah backup dan sinkronisasi setiap HP. Format backup baru mencakup draf pembelian. Gunakan 1.0.0 atau lebih baru untuk memulihkannya. Draf lokal per supplier dan cabang tersimpan setelah baris ditambahkan. Isian baris yang belum ditambahkan belum disimpan. Simpan faktur untuk memutakhirkan stok dan menghapus draf dalam satu transaksi.

Pemilik dapat mengubah PIN sendiri, mereset PIN karyawan dan mengubah peran di perangkat masing-masing. Nota dari riwayat diberi label salinan. Pemulihan memeriksa kecocokan nilai total dengan rincian nota.

Untuk menjalankan build pengujian, siapkan checkout revisi 542b9498c8e4d460bb318011ee0d2a3ae9d3397c di .qa-before di root repositori. Workflow CI menyiapkannya otomatis. Pengujian upgrade memakai sumber 0.11.0 dan kunci sementara yang sama untuk dua build. Pengujian produksi terpisah memeriksa penolakan lisensi uji menggunakan kode APK distribusi dengan tanda tangan emulator. Uji toko fisik perlu mencakup printer, pemindai, izin folder cadangan, Wi-Fi dua HP, dan restart di perangkat sasaran.
