"use client";
import { useState } from "react";
import { CheckCircle2, CloudOff, MessageCircle, Printer, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatRupiah } from "@/lib/utils/money";
import { ReceiptPreview } from "@/features/printing/receipt-preview";
import { getPrintMode, printViaBridge, printViaBrowser } from "@/features/printing/print-service";
import { type ReceiptData, type ReceiptTemplate } from "@/features/printing/receipt";
import { shareReceiptImage } from "@/features/printing/receipt-image";

export function ReceiptDialog({
  receipt,
  offlineReason,
  offlineBlocked = false,
  onClose,
}: {
  receipt: { data: ReceiptData; template: ReceiptTemplate } | null;
  offlineReason: string | null;
  offlineBlocked?: boolean;
  onClose: () => void;
}) {
  const [printing, setPrinting] = useState(false);

  async function shareWhatsApp() {
    if (!receipt) return;
    try {
      const result = await shareReceiptImage(receipt.data, receipt.template, receipt.data.logoUrl);
      if (result === "downloaded") toast.success("Gambar nota diunduh. Lampirkan PNG tersebut di WhatsApp.");
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      toast.error(error instanceof Error ? error.message : "Gagal membagikan gambar nota.");
    }
  }

  async function print() {
    if (!receipt) return;
    if (getPrintMode() === "bridge") {
      setPrinting(true);
      try {
        await printViaBridge(receipt.data, receipt.template, { openDrawer: receipt.data.payments.some((p) => p.label.toLowerCase().includes("tunai")) });
        toast.success("Nota dikirim ke printer");
      } catch (e) {
        toast.error(`${e instanceof Error ? e.message : "Gagal mencetak"} — menggunakan cetak browser`);
        printViaBrowser();
      } finally {
        setPrinting(false);
      }
      return;
    }
    printViaBrowser();
  }

  return (
    <Dialog open={receipt !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader className="no-print">
          <DialogTitle className="flex items-center gap-2">
            {offlineReason ? <CloudOff className="size-5 text-amber-600" /> : <CheckCircle2 className="size-5 text-primary" />}
            {offlineBlocked ? "Transaksi tertahan" : offlineReason ? "Tersimpan offline" : "Transaksi berhasil"}
          </DialogTitle>
        </DialogHeader>
        {offlineReason ? (
          <p className="no-print rounded-md bg-amber-50 p-3 text-sm text-amber-800">
            {offlineBlocked
              ? "Langganan tidak aktif. Transaksi sudah tersimpan di perangkat ini dan belum tersinkron ke server. Jangan hapus data browser — transaksi akan dikirim setelah langganan aktif kembali."
              : `${offlineReason}. Transaksi tersimpan di perangkat dan akan disinkronkan otomatis. Nomor nota final diterbitkan setelah sinkron.`}
          </p>
        ) : null}
        {receipt && receipt.data.changeAmount > 0 ? (
          <div className="no-print rounded-xl bg-emerald-50 p-3 text-center">
            <p className="text-sm text-emerald-800">Kembalian</p>
            <p className="text-3xl font-bold tabular-nums text-emerald-900">{formatRupiah(receipt.data.changeAmount)}</p>
          </div>
        ) : null}
        <div className="max-h-[50dvh] overflow-y-auto rounded-md border bg-slate-100 p-3">
          {receipt ? <ReceiptPreview data={receipt.data} template={receipt.template} className="print-area shadow-sm" /> : null}
        </div>
        <div className="no-print grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Button variant="outline" size="lg" onClick={() => void print()} loading={printing}>
            <Printer /> Cetak nota
          </Button>
          <Button variant="outline" size="lg" onClick={shareWhatsApp}>
            <MessageCircle /> Bagikan WA
          </Button>
          <Button size="lg" onClick={onClose} autoFocus>
            <RotateCcw /> Transaksi baru
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
