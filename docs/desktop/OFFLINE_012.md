# Bizni Desktop 0.1.2 untuk Windows x64

## Sebelum memperbarui

Buat backup dari aplikasi lama, simpan di luar folder instalasi dan tutup aplikasi. Instal ke komputer yang sama dengan akun Windows yang sama. Versi ini menerapkan migrasi SQLite 22. Simpan backup lama terpisah karena aplikasi lama akan menolak backup dengan skema lebih baru.

## Fitur dan cara uji

- **Profil** di dashboard mengubah nama, telepon, kata sandi, dan PIN dengan verifikasi kata sandi saat ini. Simpan file pemulihan pemilik secara terpisah.
- **Cabang** menerima nomor pilihan, tanda tambah untuk membuat cabang atau huruf E untuk mengedit identitas cabang aktif.
- Di **Produk**, buat kategori, merek, dan satuan. Tentukan apakah satuan menerima pecahan saat membuatnya. Data yang masih dipakai produk tidak bisa dihapus.
- Isi barcode utama dan kode tambahan di formulir varian. Tombol **Buat EAN-13** memakai prefix internal toko. Gunakan **Label** untuk memilih varian, ukuran dan jumlah salinan. Harga label menggunakan harga jual dasar. Cetak satu salinan pada skala 100% dan uji keterbacaan sebelum mencetak banyak.
- Fokuskan pencarian kasir dengan F2. Pindai kode dengan pemindai yang mengirim Enter, atau pilih **Kamera**. Kecocokan persis dan tunggal menambah satu unit. Periksa keranjang sebelum membayar.
- Diskon barang dan transaksi menerima rupiah tanpa pemisah atau persentase seperti 7,5%. Batas diskon kasir berlaku pada gabungan diskon. Hak sales.discount mengizinkan diskon di atas batas. Ongkir ditambahkan sesudah pajak. Keranjang tertunda menyimpan diskon dan ongkir, harga dan stok diperiksa ulang saat dibuka.
- Retur mengalokasikan diskon dan pajak secara proporsional. Ongkir tidak ikut dikembalikan. Pembatalan transaksi dengan cicilan tercatat ditolak. Pengembalian dana eksternal dilakukan manual.
- Pengaturan usaha mencakup teks atas dan bawah nota, prefix dan format barcode serta opsi stok negatif. Opsi stok negatif mati secara bawaan. Dashboard menampilkan tujuh hari WIB. Estimasi laba mengikuti perhitungan SaaS, mengurangi nominal retur dan tidak mencakup biaya operasional.
- Buat backup berkala ke media lain. Uji pemulihan pada profil kosong sebelum memakai data toko yang asli.

## Batas pengujian

Lihat scripts/windows-offline.mjs untuk cakupan pengujian aplikasi terinstal. Tes memakai profil sementara, memblokir jaringan aplikasi, mengganti dialog pemilihan berkas, dan menjalankan perintah melalui penghubung Electron. Pemeriksaan perangkat fisik dan proses kasir manual tetap diperlukan. Satu basis data lokal tidak menyinkronkan komputer berbeda. Pembayaran QRIS dan transfer dicatat manual. Verifikasi bank, tagihan SaaS, email dan layanan cloud memerlukan koneksi.
