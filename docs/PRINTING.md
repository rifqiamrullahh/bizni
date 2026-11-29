# Receipt & label printing

## Receipt layout

`src/features/printing/receipt.ts` builds a list of lines (text / divider / feed) for **58 mm (32 chars)**
or **80 mm (48 chars)** paper. The same lines feed:

* `ReceiptPreview` (HTML preview & browser printing), and
* `encodeEscPos()` (raw ESC/POS bytes: init, alignment, bold, double size, feed, optional cash-drawer kick, partial cut).

Templates (Pengaturan → Nota): logo, address, WhatsApp, cashier, customer, SKU, header & footer text,
paper width. Offline receipts are marked *TRANSAKSI OFFLINE – MENUNGGU SINKRON*; reprints *CETAK ULANG*;
voided sales *DIBATALKAN*.

## Mode 1 — Browser printing (default, no install)

`window.print()` with print CSS that only shows `.print-area` and removes page margins. In the print
dialog choose the thermal printer and set paper size to 58/80 mm, margins *None*, scale 100%.
Works on Windows/macOS/ChromeOS/Android (with a print service app).

## Mode 2 — ESC/POS via local printing bridge

Browsers cannot open raw USB/TCP printer connections reliably, so KasirPro posts the ESC/POS bytes to a
small bridge running on the cashier machine:

```bash
# Network printer (most LAN thermal printers listen on 9100)
PRINTER=tcp://192.168.1.50:9100 ALLOWED_ORIGIN=https://your-app.example.com node tools/print-bridge/bridge.mjs
# Linux USB printer
PRINTER=/dev/usb/lp0 node tools/print-bridge/bridge.mjs
# Dry run (writes bytes to a file)
PRINTER=file:///tmp/receipt.bin node tools/print-bridge/bridge.mjs
```

Then on that device: Pengaturan → Printer → mode *ESC/POS via printing bridge*, address
`http://127.0.0.1:9632`, *Tes koneksi*. If the bridge is unreachable the app falls back to browser printing.

Protocol: `GET /health` → `{ok:true}`; `POST /print` body = raw bytes (`application/octet-stream`, ≤256 KB).
The bridge listens on `127.0.0.1` only and sends `Access-Control-Allow-Private-Network` for Chrome's
private network access checks.

> **Status:** the bridge was verified end-to-end with the `file://` target only. It has **not** been
> tested with physical printers yet. Windows USB printers and Bluetooth printers usually need an
> OS-level raw queue or virtual COM port; test with your printer model before go-live. Non-ASCII
> characters are replaced (printers default to code page 437).

## Barcode labels

Produk → Cetak label: choose products & quantities, label size (33×15, 38×25, 50×30 mm or A4 3×7),
optional price. Rendering uses JsBarcode (SVG) and the browser print dialog.

## Barcode scanning

* **USB / Bluetooth HID scanners** act as keyboards: the POS captures fast key bursts ending with Enter
  globally (no need to focus the search box) and also accepts Enter in the search box.
* **Camera**: ZXing (`@zxing/browser`) with the rear camera; repeated reads of the same code within 1.5 s are ignored.
* Supported formats & checksum validation: EAN-13, EAN-8, UPC-A (GS1 mod-10), Code 128, Code 39.
