# Bizni Kasir 0.4.0 · Android mandiri

Pasang Bizni-Kasir-0.4.0.apk pada Android 8 atau lebih baru. Aplikasi memakai ID id.bizni.kasir, terpisah dari Bizni LAN dan tidak meminta izin internet. Tidak memerlukan komputer, kode aktivasi, Wi-Fi, atau akun online.

1. Isi nama toko, pengguna pemilik, dan PIN enam angka. Simpan PIN secara aman. Tidak ada layanan pemulihan online.
2. Buka Barang → Tambah barang. Gunakan SKU atau barcode unik, harga dalam rupiah dan stok dalam unit bulat. Ketuk barang di daftar Barang untuk mengubah harga, menambah penerimaan, mencatat koreksi, atau melihat riwayat.
3. Pilih Kasir, cari barang atau gunakan scanner yang berfungsi sebagai keyboard dan mengirim Enter. Ketuk angka jumlah untuk mengubah kuantitas. Keranjang disimpan lokal. Stok minus dapat diaktifkan dari Toko.
4. Pilih Bayar atau tekan F8. Uang tunai dapat diikuti Enter. Diskon nominal dan pajak persen bulat bersifat opsional. Transfer dan QRIS adalah pencatatan manual. Pastikan uang telah diterima sebelum konfirmasi.
5. Tekan Cetak / PDF pada nota untuk menggunakan layanan cetak Android atau Simpan sebagai PDF. Berbagi melalui aplikasi lain dapat mengirim isi nota keluar perangkat. Periksa ketersediaan printer sendiri.
6. Laporan mengikuti tanggal perangkat. Catat pengeluaran atau buka nota untuk mencetak ulang atau membatalkan seluruh transaksi. Pembatalan mengembalikan stok dan mengeluarkan nota dari laporan hari penjualan. Pengembalian dana dilakukan secara manual.
7. Toko → Buat backup. Simpan berkas .bzk dan kata sandinya secara terpisah. Gunakan penyimpanan lokal atau USB agar tetap offline. Backup hanya untuk Bizni Kasir Android. Untuk memulihkan, buat profil baru, pilih Pulihkan backup sebelum menambah barang. Pengguna dan PIN perangkat tujuan dipertahankan. Ukuran backup dibatasi sekitar 16 MB.

## Batas paket uji

Satu usaha dengan beberapa cabang lokal per instalasi. Backup mencakup data operasional, tanpa akun karyawan atau PIN. Buat kembali akun setelah pemulihan. Tidak menyinkronkan data ke Desktop atau Bizni LAN. Pembelian dicatat per SKU dengan harga modal terakhir. Tidak ada sinkronisasi antarperangkat. Data aplikasi ada di perangkat. Buat backup dan verifikasi sebelum menghapus aplikasi atau mengganti HP. CI menggunakan kunci uji yang berbeda setiap build sehingga pembaruan mungkin membutuhkan pemasangan ulang. Jangan memakai paket uji sebagai satu-satunya salinan data toko.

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
