"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertTriangle, Ban, MessageCircle, Printer } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/states";
import { apiFetch } from "@/lib/api/client";
import { formatRupiah } from "@/lib/utils/money";
import { formatDateTime } from "@/lib/utils/dates";
import { ReceiptPreview } from "@/features/printing/receipt-preview";
import { getPrintMode, printViaBridge, printViaBrowser } from "@/features/printing/print-service";
import { useTenant } from "@/features/tenants/tenant-context";
import { shareReceiptImage } from "@/features/printing/receipt-image";
import type { SaleDetail } from "../load-sale.server";

export function SaleDetailView({ sale }: { sale: SaleDetail }) {
  const tenant = useTenant();
  const router = useRouter();
  const [voidOpen, setVoidOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const receipt = { ...sale.receipt, date: new Date(sale.receipt.date) };

  async function doVoid() {
    setBusy(true);
    try {
      await apiFetch(`/api/sales/${sale.id}/void`, { method: "POST", json: { reason }, tenantId: tenant.tenantId });
      toast.success("Transaksi dibatalkan, stok dikembalikan");
      setVoidOpen(false);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal membatalkan");
    } finally {
      setBusy(false);
    }
  }

  async function shareWhatsApp() {
    try {
      const result = await shareReceiptImage(receipt, sale.template, sale.logoUrl);
      if (result === "downloaded") toast.success("Gambar nota diunduh. Lampirkan PNG tersebut di WhatsApp.");
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      toast.error(error instanceof Error ? error.message : "Gagal membagikan gambar nota.");
    }
  }

  async function print() {
    if (getPrintMode() === "bridge") {
      try {
        await printViaBridge(receipt, sale.template);
        toast.success("Nota dikirim ke printer");
        return;
      } catch (e) {
        toast.error(`${e instanceof Error ? e.message : "Gagal"} — menggunakan cetak browser`);
      }
    }
    printViaBrowser();
  }

  return (
    <div>
      <div className="no-print">
        <PageHeader
          title={sale.invoiceNumber}
          description={`${formatDateTime(sale.createdAt)} · ${sale.branchName} · ${sale.cashierName}`}
          actions={
            <>
              <Button variant="outline" onClick={() => void print()}>
                <Printer /> Cetak ulang
              </Button>
              <Button variant="outline" onClick={() => void shareWhatsApp()}>
                <MessageCircle /> Bagikan WA
              </Button>
              {tenant.can("sales.void") && sale.status === "completed" ? (
                <Button variant="destructive" onClick={() => setVoidOpen(true)}>
                  <Ban /> Batalkan
                </Button>
              ) : null}
            </>
          }
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_auto]">
        <div className="no-print space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Ringkasan</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex flex-wrap gap-1.5">
                <Badge variant={sale.status === "voided" ? "destructive" : "success"}>{sale.status === "voided" ? "Dibatalkan" : "Selesai"}</Badge>
                <Badge variant={sale.paymentStatus === "paid" ? "secondary" : "warning"}>{sale.paymentStatus === "paid" ? "Lunas" : "Tempo"}</Badge>
                {sale.source === "offline" ? <Badge variant="secondary">Dibuat offline</Badge> : null}
              </div>
              {sale.needsReview ? (
                <p className="flex items-start gap-2 rounded-md bg-amber-50 p-3 text-amber-800">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" /> Perlu ditinjau: {sale.reviewReason}
                </p>
              ) : null}
              {sale.voidReason ? <p className="rounded-md bg-red-50 p-3 text-red-800">Alasan pembatalan: {sale.voidReason}</p> : null}
              <dl className="grid grid-cols-2 gap-y-1.5 pt-2">
                <dt className="text-muted-foreground">Pelanggan</dt>
                <dd className="text-right">{sale.customerName ?? "Umum"}</dd>
                <dt className="text-muted-foreground">Total</dt>
                <dd className="text-right font-semibold tabular-nums">{formatRupiah(sale.grandTotal)}</dd>
                {tenant.can("reports.view") ? (
                  <>
                    <dt className="text-muted-foreground">HPP</dt>
                    <dd className="text-right tabular-nums">{formatRupiah(sale.totalCost)}</dd>
                  </>
                ) : null}
              </dl>
            </CardContent>
          </Card>
        </div>
        <div className="rounded-xl border bg-slate-100 p-4">
          <ReceiptPreview data={receipt} template={sale.template} logoUrl={sale.logoUrl} className="print-area shadow-sm" />
        </div>
      </div>

      <Dialog open={voidOpen} onOpenChange={setVoidOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Batalkan transaksi?</DialogTitle>
            <DialogDescription>Stok seluruh item akan dikembalikan dan transaksi ditandai dibatalkan. Tindakan ini tercatat di audit log dan tidak dapat diulang.</DialogDescription>
          </DialogHeader>
          <Textarea placeholder="Alasan pembatalan (wajib)" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setVoidOpen(false)}>Kembali</Button>
            <Button variant="destructive" loading={busy} disabled={reason.trim().length < 3} onClick={() => void doVoid()}>
              Batalkan transaksi
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
