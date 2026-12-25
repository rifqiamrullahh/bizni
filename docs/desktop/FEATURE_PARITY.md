# Bizni Desktop — Feature Parity Register
Lihat [perubahan operasional 0.1.2](OFFLINE_012.md) untuk pembaruan setelah audit di bawah.

## Pembaruan 0.1.7

- Pengaturan → Tampilan, printer & backup → Aktifkan backup harian (izin settings.manage). Jadwal lokal per profil perangkat. Aktifkan untuk langsung membuat salinan hari ini bila belum ada. Cek berikutnya saat aplikasi dibuka dan setiap 15 menit selama berjalan. Hari mengikuti WIB. Aplikasi yang ditutup tidak menjalankan jadwal.
- Folder Backup di dalam data aplikasi menyimpan tujuh salinan harian. Pola nama harian-YYYY-MM-DD.bizni-backup khusus rotasi otomatis. Jangan gunakan nama tersebut untuk backup manual. Menonaktifkan jadwal mempertahankan salinan yang ada.
- Setiap pemulihan membuat salinan pengaman sebelum mengganti database. Gunakan Buka folder backup lalu Pulihkan dari backup dan pilih berkas sebelum-pemulihan-… untuk kembali. Salinan pengaman disimpan sampai dipindahkan atau dihapus manual. Waktu pada nama salinan pengaman menggunakan UTC.
- Backup mencakup database SQLite, tidak mencakup preferensi perangkat di luar database. File tidak terenkripsi. Jaga akses ke folder, periksa status di Pengaturan, dan simpan backup manual di media terpisah untuk mengantisipasi kerusakan komputer.
- Salinan dibuat melalui koneksi baca terpisah dan diperiksa sebelum dipublikasikan. Kegagalan validasi menghentikan rotasi dan pemulihan. Tidak ada perubahan skema SQLite.

## Pembaruan 0.1.6

- Tab Laba rugi dan Arus dana, dengan filter tanggal WIB/cabang dan ekspor CSV. Pendapatan barang tidak termasuk pajak; HPP berdasarkan snapshot transaksi. Retur serta void dicatat pada tanggal kejadian; HPP retur dipulihkan hanya jika stok dikembalikan. Laba tidak ditaksir apabila harga modal terkait kosong. Dashboard memakai estimasi laba kotor yang sama.
- Arus dana mencakup pembayaran penjualan nonkredit, pelunasan piutang, refund, void, pembayaran supplier, dan pergerakan kas manual. Pencatatan otomatis ke laci kas tidak dihitung dua kali.
- Pembayaran supplier menggunakan formulir terpadu dengan nominal, metode, referensi, dan pilihan laci kas aktif untuk tunai. Pembayaran dan ledger kas disimpan atomik, dengan izin kas, cakupan cabang, serta idempotensi.
- Laporan operasional berdasarkan kejadian tercatat, bukan pembukuan akrual lengkap, saldo bank, atau perhitungan pajak resmi. Tidak ada integrasi pembayaran eksternal otomatis. Tidak ada perubahan skema SQLite; LAN antarkomputer dan pengujian printer fisik masih terpisah.
- Pengujian lokal serta CI Windows harus lulus sebelum installer dianggap terverifikasi.

## Pembaruan 0.1.5

- Laporan usaha memiliki filter cabang dengan akses berdasarkan peran, tanpa mengubah cabang aktif kasir.
- Laporan pembelian memisahkan nilai pesanan, pembayaran, dan retur pada periode WIB dari sisa tagihan/komitmen pesanan saat ini, termasuk jatuh tempo. Tidak menyamakan pesanan belum diterima dengan hutang faktur terverifikasi.
- Laporan persediaan menampilkan saldo per gudang dikalikan harga modal master saat ini. Harga modal nol ditandai belum terisi dan dikecualikan dari estimasi. Ini bukan valuasi historis, FIFO, atau laporan akuntansi.
- Ekspor CSV gabungan memuat cabang, periode, penjualan/kas, pembelian/supplier dan persediaan. Pencarian stok berdasarkan SKU, produk atau gudang.
- Tetap menggunakan SQLite skema 22. Tidak diperlukan koneksi untuk fitur di atas.
- Pengujian SQLite mencakup pengembalian barang, pembayaran bertahap, pemisahan cabang, harga modal kosong, dan penolakan akses cabang yang tidak ditugaskan. Lihat CI artefak build untuk status pengujian Windows.


Updated: 19 December 2026  
Target branch: `desktop-migration`  
Reference: existing SaaS application on this repository  
Product rule: operational features must work on local SQLite without internet. SaaS-only platform services are excluded from the offline runtime.

## Scope and acceptance rule

This register tracks parity by business workflow, not just by the presence of database tables. A feature is not complete until it has a usable desktop screen, validated local service, permission checks, migration coverage, automated tests, and a verified packaged build. Features that change money or stock must be atomic and auditable.

## Current parity snapshot

| Area | SaaS reference | Desktop status | Remaining work |
|---|---|---|---|
| First-run business setup | auth / tenants | Local setup exists | Verify full onboarding and recovery on installed Windows build |
| Local login and account recovery | auth | Local username/password, PIN and recovery-file flow exists | Add staff PIN recovery and session revocation |
| Dashboard | dashboard | Local summary shows today's sales, transaction count, active products, low-stock variants and recent sales; quick navigation to core workflows | Add date/branch filters, cash and receivable KPIs, profit/margin and trend charts |
| POS checkout | pos / sales | Local SQLite checkout, split/multi-tender payments, held carts, customer/member selection, shipping/extra charges, local pricing, point redemption with program cap, atomic ledger and retry protection; receipt printing and 58/80 mm preferences | Verify tax/discount/receipt edge cases and physical printer/end-to-end Windows testing |
| Product catalogue | products | Local product/variant CRUD exists | Category/brand/unit management screens, full filters, bulk actions |
| Product Excel import/export | products/excel.ts | XLSX/CSV import with SID Retail aliases, manual column mapping, preview, duplicate checks and atomic rollback; XLSX export by variant | Verify latest CI; legacy XLS binary remains unsupported; add whole-workflow integration coverage and import history/recovery UI |
| Barcode | barcode | Product barcode field exists | Camera/scanner workflow, barcode generation and label printing |
| Inventory adjustment | inventory | Local adjustment service and validated form action exist | Add end-to-end permission, concurrency and reconciliation tests |
| Stock opname | inventory/opname | Local draft/count/save/finalize workflow with snapshot, stale-stock guard, saved-session resume/cancel and append-only ledger adjustments; CI verified | Add review/difference report and multi-warehouse stocktake selection |
| Stock transfer | inventory/transfers | Local warehouse list/create, draft, dispatch, partial receipt, complete and draft-cancel workflow; idempotent create/dispatch/receipt and append-only stock ledger; SQLite integration tests cover partial receipt, duplicate retries, over-receipt rollback and insufficient source stock | Add concurrency tests, receipt discrepancy handling and multi-warehouse stocktake selection |
| Customers and members | customers | Offline tenant-scoped create/edit/search; WhatsApp, email, address, member number/status, credit limit and notes; POS customer lookup; customer sales history and loyalty history | Combined customer account statement across branches, merge/archive workflow |
| Loyalty | customers / loyalty schema | Membership tier/rules UI; automatic tier upgrade and point multiplier; append-only point history; manual reward redemption; POS point discount; conservative automatic expiry on login | Per-earn-lot redemption allocation for precise expiry after partial spending; manual adjustment/reversal workflow beyond void/return |
| Sales history and detail | sales | Local branch-scoped list (latest 200) with invoice/customer search; transaction detail includes items, return quantities, totals and payment history; receipt reprint | Add date/status filters, pagination beyond 200, and void workflow if permitted by accounting rules |
| Sales returns and voids | sales | Return workflow available from sale detail: item-level partial/full quantity selection, reason, restock choice, refund payment method, and local return service; status and returned quantities shown in history/detail | Add void workflow (not currently exposed), return history/printable credit note, and stronger end-to-end UI tests |
| Purchasing and suppliers | purchasing | Local supplier and purchase workflow exists | Verify complete UI, supplier balance and purchase detail |
| Purchase return | purchasing | Local service/schema exists | Verify UI and ledger/credit behavior |
| Receivables | sales / receivables | Offline branch-scoped receivable list/search/status filter, detail and payment history; partial/full collections; idempotent payment payload; cash receipts post to append-only cash ledger | Due-date editing, overdue aging, WhatsApp reminders, customer statements and receivable write-offs |
| Cash management | POS / settings | Local open/close sessions, cash-in/out and expense entries; branch-scoped history with inclusive opening-date filters and a 200-session cap per result; per-session movement detail (latest 500 records) with cashier, timestamp, type, reason and amount; CSV export of movement details for filtered sessions (up to 500 movements per session); date validation and branch isolation covered by service tests | CSV export for up to 200 filtered sessions; reconciliation summary for closed sessions shows mismatch count and aggregate shortages/overages without auto-adjusting cash; review/acknowledgement audit UI and permission/branch-isolation regression coverage |
| Team, users and roles | team | Owner-only local staff create/edit/disable, role create/edit, 27-permission matrix and branch assignments; password reset by owner | Add staff recovery workflow, owner-controlled account audit history and multi-device session revocation |
| Reports | laporan | Offline branch-scoped date-range report for sales, returns, discounts, tax, payments, top products, receivables and cash movements; WIB date boundaries; report permission enforced; CSV export includes summary, daily totals, payment methods and top products | Stock valuation, purchasing analytics, margin/profit accounting, multi-branch comparison and XLSX export |
| Business settings | settings | Branding/logo and printer settings exist | Business identity, branches, warehouses, payment methods, tax, invoice and receipt settings |
| User profile | profile | Basic local user identity exists | Profile edit and password/PIN change screen |
| Backup and restore | desktop requirement | Manual local backup and restore controls; SQLite `VACUUM INTO` snapshot, integrity/foreign-key/schema-version validation, temporary restore file and rollback copy; access requires `settings.manage` | Add direct backup/restore failure-injection tests, packaged Windows runtime testing, backup checksum/metadata and optional scheduled backup |
| Offline licensing | desktop requirement | Not implemented | Signed offline license, activation/import and recovery procedure |
| LAN host/client | desktop requirement | Not implemented | Windows local host API, Android client, idempotent sync and conflict review |
| Android app | desktop requirement | Not implemented | Capacitor shell, native SQLite, camera, file and printing integration |

## SaaS-only capabilities intentionally not ported

The following must not become runtime dependencies for the offline product: Supabase Auth, Supabase Storage, hosted subscription enforcement, online billing, platform Super Admin console, Vercel deployment, cloud-only rate limiting, and Supabase outbox replay. Their customer-facing operational equivalents must be local where relevant (local users, local license, local audit data, local backups).

## Delivery order

### Member & loyalitas (desktop)

- Pengelolaan tingkat member lokal: nama, minimal belanja, diskon, pengali poin, urutan, dan jumlah pelanggan per tingkat.
- Pengaturan program poin lokal: status aktif, belanja per poin, nilai poin, ambang penukaran, batas diskon penukaran, dan masa berlaku.
- Penetapan tingkat member pada form pelanggan; transaksi penjualan otomatis menaikkan tingkat berdasarkan total belanja member dan menerapkan pengali poin tingkat tersebut.
- Tampilan riwayat ledger poin per pelanggan serta pencatatan penukaran reward manual dengan validasi saldo, ambang minimum, nilai reward, izin `loyalty.manage`, dan idempotensi; ledger tetap append-only dan saldo dipelihara oleh trigger SQLite.
- Penukaran poin langsung sebagai potongan harga saat checkout dengan validasi ulang aturan, saldo, batas diskon, transaksi atomik, ledger append-only, dan perlindungan retry.
- Pemrosesan kedaluwarsa otomatis saat login lokal: hanya lot perolehan yang belum pernah diikuti transaksi pengurangan poin yang kedaluwarsa; lot dengan pemakaian setelah perolehan dipertahankan secara konservatif karena alokasi per-lot historis belum tersedia. Proses idempoten dan saldo dipelihara trigger SQLite.
- Pembalikan manual selain void/retur masih memerlukan workflow tersendiri.

### P0 — restore reliable daily checkout
1. Make insufficient-stock errors identify product, SKU, available quantity and requested quantity.
2. Confirm opening stock and manual adjustment produce the same branch/default-warehouse balance used by POS.
3. Add an explicit stock initialization / adjustment workflow and test checkout after it.
4. Add transaction success, insufficient stock, rollback, duplicate retry and print-failure tests.

### P1 — essential operating modules
1. Customers and members, including POS customer selection.
2. Staff users, roles and permission matrix.
3. XLSX product import/export.
4. Sales history, sale detail, returns/void and receipt reprint.
5. Cash movements, expenses, cash-session history and per-session movement detail; CSV recap and movement exports; closed-session reconciliation summary and immutable one-time review/acknowledgement with reviewer, timestamp and note.
6. Receivables and loyalty screens.

### P2 — inventory, reporting and settings
1. Stock opname and stock transfer.
2. Reports and exports.
3. Full business settings, branches, warehouses and payment methods.
4. Barcode scanning and label printing.
5. Backup and restore verification, recovery drills and backup metadata.

### P3 — device and release readiness
1. Offline license lifecycle.
2. Android standalone package.
3. Windows-hosted LAN mode and Android client sync.
4. Full Windows/Android regression and hardware printer tests.

## Rules for implementation

- Keep all operational writes in local SQLite transactions; renderer code must not issue SQL.
- Do not bypass stock validation to make checkout succeed. Show the exact missing stock and provide a proper audited adjustment path.
- Preserve append-only stock, cash, payment and loyalty ledgers.
- Keep integer Rupiah and milli-unit quantity arithmetic.
- Enforce local role and branch permissions in services, not only by hiding buttons.
- No required internet connection for setup, login, POS, inventory, purchasing, reports, backup or restore.
- Do not modify SaaS `staging`, production Supabase projects, or production deployments.
- Do not label a feature complete until UI + local service + tests + packaged build are verified.
