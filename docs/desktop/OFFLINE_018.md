# Bizni Desktop 0.1.8 dan Bizni LAN Android

## Uji satu toko

1. Backup database 0.1.7 ke media terpisah. Pasang paket Windows, buka toko dan pilih cabang.
2. Hubungkan perangkat ke Wi-Fi privat yang sama. Pengelola membuka Pengaturan → Jaringan & lisensi, memilih IPv4 yang sesuai, menekan Mulai pusat LAN lalu Simpan file koneksi. Jika Windows menampilkan dialog firewall, izinkan hanya pada jaringan privat tepercaya. Jangan meneruskan port ke internet.
3. Salin file .json melalui media tepercaya. File memberi akses ke katalog dan pembuatan keranjang cabang tersebut. Jangan mengunggah atau membagikannya ke pihak lain. Bila file hilang, hentikan pusat, mulai lagi dan bagikan file baru.
4. Pada komputer kedua pilih Kirim pesanan lewat LAN di layar awal atau Hubungkan ke pusat lain di Jaringan & lisensi. Di Android 8 atau lebih baru, buka Bizni LAN dan pilih file. Cari barang, ketuk untuk menambah unit utuh, beri nama pesanan dan kirim. Keranjang belum dikirim hanya tersimpan di memori. Harga yang ditampilkan adalah harga dasar cabang.
5. Kasir pusat membuka Kasir → Ambil tersimpan dan memilih nama LAN. Periksa kuantitas, harga akhir, diskon, pajak dan stok sebelum F8, nominal, Enter. Kelola keranjang yang sudah dipakai melalui Hapus tersimpan. Daftar menampilkan 50 keranjang terbaru. Periksa pusat sebelum mengirim kembali bila koneksi putus.
6. Pusat harus tetap aktif. Tidak ada antrean saat putus jaringan, sinkronisasi dua arah database, atau pembayaran mandiri di perangkat pendamping. File berlaku hingga 12 jam dan akses dicabut ketika sesi berakhir, cabang berubah atau pusat dimatikan. Perangkat pendamping memuat ulang file setiap sesi. Pesanan dicatat oleh akun pusat. Gunakan hanya untuk petugas tepercaya.

## Jurnal

Keuangan → Laporan → Jurnal. Mutasi debit/kredit per cabang dan periode WIB juga masuk ekspor CSV. Penerimaan barang dihitung proporsional dari nilai baris pesanan sesuai jumlah diterima, termasuk potongan per baris. Pembayaran, retur, dan penerimaan mempunyai tanggal masing-masing. Belum ada saldo awal, pemisahan rekening, koreksi manual, penyesuaian stok, diskon global pembelian, biaya pesanan, pajak pembelian atau laporan pajak formal. Verifikasi saldo dan klasifikasi dengan catatan usaha.

## Lisensi permanen

Installer validasi GitHub tetap terbuka untuk pengujian. Penerbit menguasai kunci privat. Gunakan Node.js 24 dan folder privat kosong di luar repositori. Jalankan dari direktori proyek di Windows.

```powershell
node scripts/bizni-issuer.mjs init D:\KunciBizni
$env:BIZNI_ISSUER_PUBLIC = (Get-Content -Raw D:\KunciBizni\bizni-issuer.public.txt).Trim()
npm ci
npm run desktop:package:win
```

Gunakan init hanya sekali. Simpan kunci privat beserta salinan pengamannya secara offline. Hanya kunci publik disertakan pada build komersial. Jangan berikan berkas private.pem kepada toko atau CI. Setiap kali membuat installer komersial, pastikan variabel kunci publik terisi dan layar aktivasi muncul pada profil baru. Pelanggan mengirim ID instalasi dari layar tersebut. Pada komputer penerbit jalankan perintah berikut setelah mengganti ID.

```powershell
node scripts/bizni-issuer.mjs issue D:\KunciBizni ID_INSTALASI "Nama Toko"
```

Kirim hanya berkas .bizni-license yang dihasilkan. Pilih di layar aktivasi untuk memverifikasi tanda tangan Ed25519 secara lokal. Lisensi berlaku untuk ID profil instalasi Windows, tidak kedaluwarsa, tidak terikat perangkat keras dan tidak mencakup APK pendamping. Penghapusan profil memerlukan penerbitan ulang. Lisensi lokal tidak menyediakan pencabutan jarak jauh. Uji build komersial dengan profil sementara sebelum distribusi.

## Paket validasi

Windows belum ditandatangani secara komersial. APK CI memakai kunci uji yang dibuat ulang pada setiap build. Pemasangan APK uji berikutnya mungkin memerlukan penghapusan APK sebelumnya. Siapkan kunci rilis Android permanen sebelum distribusi toko.
