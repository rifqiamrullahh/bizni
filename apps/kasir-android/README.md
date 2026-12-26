# Bizni Kasir WiFi · Android 0.5.0

Aplikasi kasir mandiri untuk Android 8+. Semua transaksi disimpan lokal. Koneksi Wi-Fi hanya dipakai saat pemilik membuka sinkronisasi. Izin INTERNET Android diperlukan untuk koneksi TCP ke alamat privat. Tidak ada akun cloud, server internet atau komputer pusat.

## Pindah dari aplikasi uji

Paket baru id.bizni.kasir.offline dapat dipasang bersama versi uji id.bizni.kasir yang memakai tanda tangan berbeda. Hentikan transaksi sebentar. Simpan backup .bzk lama di luar folder aplikasi, buat profil pemilik di Bizni Kasir WiFi lalu pulihkan di toko kosong. Bandingkan stok, cabang, penjualan dan piutang sebelum mulai menjual di aplikasi baru. Buat ulang pengguna lokal dan pilih printer. Jangan jalankan dua kasir utama untuk toko yang sama. Simpan salinan lama sampai data terverifikasi.

## Wi-Fi lokal

1. Gunakan satu HP utama dan satu atau lebih HP tambahan. Selesaikan keranjang dan sambungkan ke Wi-Fi yang sama dengan komunikasi antarklien diizinkan.
2. Pemilik HP utama memilih Toko → Sinkronisasi Wi-Fi → Terima dari HP tambahan. IP dan kode berlaku untuk satu sambungan selama maksimal 90 detik. Kode memberikan akses ke seluruh data operasional termasuk laporan dan pelanggan. Hanya gunakan bersama pemilik tepercaya.
3. Pada instalasi baru di HP tambahan, buat profil pemilik lokal tanpa mengisi data. Buka menu yang sama lalu masukkan IP dan kode. Toko yang sudah berisi transaksi mandiri tidak dapat digabung otomatis.
4. HP tambahan menerima data dan cabang aktif dari HP utama. Akun, PIN, serta setelan printer tetap lokal. Kasir dapat menjual tanpa jaringan, termasuk piutang bagi pelanggan yang sudah terdaftar. Kelola barang, pelanggan, koreksi, pembatalan, cicilan, stok dan cabang di HP utama.
5. Ulangi sinkronisasi satu HP per sesi. Nota HP tambahan dikirim terlebih dahulu, lalu data utama dikembalikan. Nota yang dikirim ulang memakai token yang sama. Bila koneksi terputus, ulangi dengan kode baru. Stok dapat menjadi minus saat beberapa HP menjual barang yang sama. Sinkronkan semua HP sebelum opname, retur dan tutup buku. Ulangi pada HP pertama untuk mengambil transaksi dari HP berikutnya. Batas paket data terenkripsi sekitar 16 MB.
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
