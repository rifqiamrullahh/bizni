# Bizni Kasir 0.2.0 · Android mandiri

Pasang Bizni-Kasir-0.2.0.apk pada Android 8 atau lebih baru. Aplikasi memakai ID id.bizni.kasir, terpisah dari Bizni LAN dan tidak meminta izin internet. Tidak memerlukan komputer, kode aktivasi, Wi-Fi, atau akun online.

1. Isi nama toko, pengguna pemilik, dan PIN enam angka. Simpan PIN secara aman. Tidak ada layanan pemulihan online.
2. Buka Barang → Tambah barang. Gunakan SKU atau barcode unik, harga dalam rupiah dan stok dalam unit bulat. Ketuk barang di daftar Barang untuk mengubah harga, menambah penerimaan, mencatat koreksi, atau melihat riwayat.
3. Pilih Kasir, cari barang atau gunakan scanner yang berfungsi sebagai keyboard dan mengirim Enter. Ketuk angka jumlah untuk mengubah kuantitas. Keranjang disimpan lokal. Stok minus dapat diaktifkan dari Toko.
4. Pilih Bayar atau tekan F8. Uang tunai dapat diikuti Enter. Diskon nominal dan pajak persen bulat bersifat opsional. Transfer dan QRIS adalah pencatatan manual. Pastikan uang telah diterima sebelum konfirmasi.
5. Tekan Cetak / PDF pada nota untuk menggunakan layanan cetak Android atau Simpan sebagai PDF. Berbagi melalui aplikasi lain dapat mengirim isi nota keluar perangkat. Periksa ketersediaan printer sendiri.
6. Laporan mengikuti tanggal perangkat. Catat pengeluaran atau buka nota untuk mencetak ulang atau membatalkan seluruh transaksi. Pembatalan mengembalikan stok dan mengeluarkan nota dari laporan hari penjualan. Pengembalian dana dilakukan secara manual.
7. Toko → Buat backup. Simpan berkas .bzk dan kata sandinya secara terpisah. Gunakan penyimpanan lokal atau USB agar tetap offline. Backup hanya untuk Bizni Kasir Android. Untuk memulihkan, buat profil baru, pilih Pulihkan backup sebelum menambah barang. Pengguna dan PIN perangkat tujuan dipertahankan. Ukuran backup dibatasi sekitar 16 MB.

## Batas paket uji

Satu pemilik, satu toko per instalasi. Tidak menyinkronkan data ke Desktop atau Bizni LAN. Tidak mencakup kasir multiakun, piutang, pembelian supplier lengkap, scanner kamera, atau driver Bluetooth langsung. Data aplikasi ada di perangkat. Buat backup dan verifikasi sebelum menghapus aplikasi atau mengganti HP. CI menggunakan kunci uji yang berbeda setiap build sehingga pembaruan mungkin membutuhkan pemasangan ulang. Jangan memakai paket uji sebagai satu-satunya salinan data toko.

## Pengujian

Dengan SDK Android 35 dan Build Tools 35.0.0, jalankan bash apps/kasir-android/build.sh. Jalankan test.sh hanya pada runner Linux sementara dengan akselerasi KVM. Pengujian menggunakan profil emulator terpisah dan menghapus database uji untuk latihan pemulihan. APK instrumentasi tidak termasuk dalam paket pengguna.
