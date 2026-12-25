# Bizni Desktop dan Bizni LAN 0.1.9

1. Buat backup manual ke media terpisah sebelum memperbarui pusat. Selesaikan transaksi tertunda dan cek pesanan lama di riwayat. Versi 0.1.8 belum menandai keranjang yang sudah dibayar. Jangan menagih ulang keranjang lama tanpa verifikasi.
2. Pasang 0.1.9 di pusat dan pendamping. Migrasi SQLite 23 mempertahankan isi keranjang lama. Database yang sudah ditingkatkan tidak boleh dibuka dengan versi lama. Gunakan backup sebelum pembaruan bila harus kembali.
3. Ikuti [panduan koneksi](OFFLINE_018.md). Pada komputer kedua atau Android tekan **Cek status pesanan terakhir**. Fitur ini menyimpan ID terakhir di perangkat, tanpa menyimpan file koneksi. Setelah pusat dimulai ulang, impor file koneksi baru untuk cabang yang sama. Bila status tidak ditemukan, periksa cabang dan hubungi kasir sebelum membuat pesanan baru.
4. Di pusat pilih **Kasir → Ambil tersimpan**, cocokkan nama serta isi, tekan F8, isi jumlah bayar dan Enter. Keranjang otomatis keluar dari daftar setelah transaksi tersimpan, termasuk transaksi piutang. Jika penyimpanan gagal, keranjang tetap tersedia. Mengosongkan keranjang aktif tidak menghapus salinan tersimpan. Perubahan lokal setelah mengambil keranjang hanya masuk ke transaksi akhir.
5. Status dapat berupa Menunggu kasir, Lunas, Transaksi tersimpan (cek piutang), Keranjang dihapus atau Transaksi dibatalkan. Status bukan rincian retur. Perlindungan pengiriman ulang berlaku untuk ID pesanan yang sama di database dan cabang yang sama sejak 0.1.9. Membuat ulang keranjang menghasilkan ID baru.

APK pendamping menggunakan kunci uji sementara. Penggantian APK mungkin mengharuskan penghapusan versi uji sebelumnya. Catat pesanan yang belum terkirim sebelum menghapusnya. Aplikasi pusat wajib aktif dan tersambung ke jaringan lokal.
