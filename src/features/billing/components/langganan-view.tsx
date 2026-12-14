"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  BadgeCheck,
  Banknote,
  Check,
  Clock3,
  Copy,
  CreditCard,
  Info,
  MessageCircle,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/states";
import { cn } from "@/lib/utils/cn";
import { formatRupiah } from "@/lib/utils/money";
import { formatDateTime } from "@/lib/utils/dates";
import {
  MANUAL_MONTH_OPTIONS,
  manualPaymentAmount,
  paymentStatusLabel,
  transferConfirmationMessage,
  whatsAppLink,
  type ManualMonths,
  type ManualTransferConfig,
} from "../manual-payment";
import type { SubscriptionStatus } from "../subscription";

export interface PlanOption {
  code: string;
  name: string;
  description: string | null;
  priceMonthly: number;
  priceYearly: number;
  maxBranches: number;
  maxUsers: number;
  maxProducts: number;
}

export interface PaymentItem {
  id: string;
  code: string;
  amount: number;
  months: number;
  status: string;
  createdAt: string;
  paidAt: string | null;
  planName: string | null;
  /** True once the period extension was written (`raw_payload.applied_at`). */
  applied: boolean;
}

export interface SubscriptionSnapshot {
  status: SubscriptionStatus;
  statusLabel: string;
  planCode: string;
  planName: string;
  periodEnd: string;
  remainingLabel: string;
  daysLeft: number;
  isActive: boolean;
}

export interface LanggananViewProps {
  tenantName: string;
  timezone: string;
  subscription: SubscriptionSnapshot | null;
  plans: PlanOption[];
  pendingRequest: PaymentItem | null;
  history: PaymentItem[];
  manual: ManualTransferConfig;
}

const STATUS_BADGE: Record<SubscriptionStatus, "default" | "success" | "warning" | "destructive" | "secondary"> = {
  trialing: "secondary",
  active: "success",
  past_due: "warning",
  canceled: "destructive",
  suspended: "destructive",
};

const PAYMENT_BADGE: Record<string, "default" | "success" | "warning" | "destructive" | "secondary"> = {
  pending: "warning",
  paid: "success",
  failed: "destructive",
  expired: "secondary",
  refunded: "secondary",
};

function CopyButton({ value, label }: { value: string; label: string }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      onClick={() => {
        void navigator.clipboard?.writeText(value).then(
          () => toast.success("Disalin"),
          () => toast.error("Gagal menyalin"),
        );
      }}
    >
      <Copy />
    </Button>
  );
}

export function LanggananView({ tenantName, timezone, subscription, plans, pendingRequest, history, manual }: LanggananViewProps) {
  const router = useRouter();
  const initialPlan = plans.find((plan) => plan.code === subscription?.planCode) ?? plans[0] ?? null;
  const [planCode, setPlanCode] = useState(initialPlan?.code ?? "");
  const [months, setMonths] = useState<ManualMonths>(1);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [note, setNote] = useState("");
  const [request, setRequest] = useState<PaymentItem | null>(pendingRequest);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedPlan = plans.find((plan) => plan.code === planCode) ?? null;
  const amount = selectedPlan ? manualPaymentAmount(selectedPlan.priceMonthly, months) : 0;

  const whatsAppMessage = request
    ? transferConfirmationMessage({
        tenantName,
        planName: request.planName ?? selectedPlan?.name ?? subscription?.planName ?? "Langganan",
        months: request.months,
        amount: request.amount,
        code: request.code,
      })
    : `Halo Bizni, saya ingin memperpanjang langganan toko ${tenantName}. Mohon informasi cara pembayarannya.`;
  const waHref = whatsAppLink(manual.whatsapp, whatsAppMessage);

  async function submitRequest() {
    if (!selectedPlan || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch("/api/billing/payment-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planCode: selectedPlan.code, months, note }),
      });
      const body = (await response.json().catch(() => null)) as
        | { data?: { code: string; amount: number; months: number; planCode: string; planName: string; status: string; createdAt: string; duplicate: boolean }; error?: { message?: string } }
        | null;
      if (!response.ok || !body?.data) {
        throw new Error(body?.error?.message ?? "Gagal membuat permintaan pembayaran");
      }
      const data = body.data;
      setRequest({
        id: data.code,
        code: data.code,
        amount: data.amount,
        months: data.months,
        status: "pending",
        createdAt: data.createdAt,
        paidAt: null,
        planName: data.planName,
        applied: false,
      });
      setDialogOpen(false);
      setNote("");
      toast.success(data.duplicate ? "Permintaan sebelumnya masih menunggu verifikasi" : "Permintaan pembayaran dibuat");
      router.refresh();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Terjadi kesalahan";
      setError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  }

  const canRequest = Boolean(selectedPlan) && !request;
  const looksExpired = subscription ? !subscription.isActive : false;

  return (
    <div className="space-y-4">
      {subscription ? (
        <Card className={cn(looksExpired && "border-red-200")}>
          <CardContent className="p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-muted-foreground">Paket saat ini</p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold">{subscription.planName}</h2>
                  <Badge variant={subscription.isActive ? STATUS_BADGE[subscription.status] : "destructive"}>{subscription.statusLabel}</Badge>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  Berlaku sampai {formatDateTime(subscription.periodEnd, timezone)}
                </p>
              </div>
              <div className="text-right">
                <p className={cn("text-lg font-semibold tabular-nums", looksExpired ? "text-red-700" : "text-emerald-700")}>
                  {subscription.remainingLabel}
                </p>
                {subscription.daysLeft > 0 && subscription.daysLeft <= 7 ? (
                  <p className="text-xs text-amber-700">Segera perpanjang agar transaksi tidak terhenti.</p>
                ) : null}
              </div>
            </div>

            {looksExpired ? (
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                <p>
                  Kasir tidak dapat memproses <b>transaksi baru</b> sampai langganan aktif. Transaksi offline yang sudah tersimpan di antrean tetap
                  aman dan akan terkirim setelah langganan diperpanjang.
                </p>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <EmptyState
          icon={CreditCard}
          title="Data langganan belum tersedia"
          description="Hubungi admin Bizni untuk mengaktifkan langganan toko Anda."
          action={waHref ? <Button asChild><a href={waHref} target="_blank" rel="noreferrer">Hubungi admin</a></Button> : undefined}
        />
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {request ? (
            <Card className="border-amber-200 bg-amber-50/40">
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <Clock3 className="size-4 text-amber-700" aria-hidden /> Permintaan pembayaran
                  </CardTitle>
                  <Badge variant={PAYMENT_BADGE[request.status] ?? "warning"}>{paymentStatusLabel(request.status, { applied: request.applied })}</Badge>
                </div>
                <CardDescription>
                  Dibuat {formatDateTime(request.createdAt, timezone)}. Pembayaran tidak aktif otomatis — operator memverifikasi transfer Anda.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed bg-card px-3 py-2">
                  <span className="text-xs text-muted-foreground">Kode permintaan</span>
                  <span className="font-mono text-sm font-semibold tracking-wide">{request.code}</span>
                  <CopyButton value={request.code} label="Salin kode permintaan" />
                </div>
                <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                  <div>
                    <p className="text-xs text-muted-foreground">Paket</p>
                    <p className="font-medium">{request.planName ?? "—"}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Durasi</p>
                    <p className="font-medium">{request.months} bulan</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Jumlah</p>
                    <p className="font-medium tabular-nums">{formatRupiah(request.amount)}</p>
                  </div>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  {waHref ? (
                    <Button asChild className="sm:flex-1">
                      <a href={waHref} target="_blank" rel="noreferrer">
                        <MessageCircle /> Konfirmasi via WhatsApp
                      </a>
                    </Button>
                  ) : (
                    <p className="text-xs text-muted-foreground">Nomor WhatsApp admin belum diatur.</p>
                  )}
                  <Button asChild variant="outline" className="sm:flex-1">
                    <a href="#perpanjang">Lihat cara transfer</a>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : null}

          <Card id="perpanjang">
            <CardHeader>
              <CardTitle>Perpanjang langganan</CardTitle>
              <CardDescription>Pilih paket dan durasi. Harga dihitung otomatis.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {plans.length === 0 ? (
                <p className="text-sm text-muted-foreground">Belum ada paket berbayar yang tersedia. Hubungi admin Bizni.</p>
              ) : (
                <>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {plans.map((plan) => {
                      const active = plan.code === planCode;
                      return (
                        <button
                          key={plan.code}
                          type="button"
                          onClick={() => setPlanCode(plan.code)}
                          className={cn(
                            "rounded-lg border p-3 text-left transition hover:border-primary/60",
                            active ? "border-primary bg-accent/50 ring-1 ring-primary/30" : "bg-card",
                          )}
                          aria-pressed={active}
                        >
                          <span className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold">{plan.name}</span>
                            {active ? <Check className="size-4 text-primary" aria-hidden /> : null}
                          </span>
                          <span className="mt-1 block text-sm font-medium tabular-nums">{formatRupiah(plan.priceMonthly)}<span className="text-xs font-normal text-muted-foreground">/bulan</span></span>
                          <span className="mt-1 block text-xs text-muted-foreground">
                            {plan.maxBranches} cabang · {plan.maxUsers} pengguna · {plan.maxProducts.toLocaleString("id-ID")} produk
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm text-muted-foreground">Durasi</span>
                    {MANUAL_MONTH_OPTIONS.map((option) => (
                      <Button
                        key={option}
                        type="button"
                        size="sm"
                        variant={months === option ? "default" : "outline"}
                        onClick={() => setMonths(option)}
                      >
                        {option} bulan
                      </Button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-secondary/60 px-3 py-2.5">
                    <div>
                      <p className="text-xs text-muted-foreground">Total yang perlu ditransfer</p>
                      <p className="text-lg font-semibold tabular-nums">{formatRupiah(amount)}</p>
                    </div>
                    <Button onClick={() => setDialogOpen(true)} disabled={!canRequest}>
                      <Banknote /> Saya sudah transfer
                    </Button>
                  </div>
                  {request ? <p className="text-xs text-muted-foreground">Selesaikan permintaan yang menunggu verifikasi sebelum membuat yang baru.</p> : null}
                  {error ? <p className="text-xs text-destructive">{error}</p> : null}
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Riwayat pembayaran</CardTitle>
            </CardHeader>
            <CardContent>
              {history.length === 0 ? (
                <p className="py-4 text-sm text-muted-foreground">Belum ada permintaan pembayaran.</p>
              ) : (
                <ul className="divide-y text-sm">
                  {history.map((item) => (
                    <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div className="min-w-0">
                        <p className="font-medium">
                          {item.planName ?? "Langganan"} · {item.months} bulan
                        </p>
                        <p className="text-xs text-muted-foreground">
                          <span className="font-mono">{item.code}</span> · {formatDateTime(item.createdAt, timezone)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="tabular-nums">{formatRupiah(item.amount)}</span>
                        <Badge variant={PAYMENT_BADGE[item.status] ?? "secondary"}>
                          {paymentStatusLabel(item.status, { applied: item.applied })}
                        </Badge>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        <Card className="h-fit lg:sticky lg:top-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <ShieldCheck className="size-4 text-primary" aria-hidden /> Cara memperpanjang
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <ol className="list-decimal space-y-2 pl-4 text-muted-foreground">
              <li>Tekan <b className="text-foreground">Saya sudah transfer</b> untuk membuat kode permintaan.</li>
              <li>Transfer sesuai total ke rekening di bawah, cantumkan kode permintaan pada berita transfer.</li>
              <li>Kirim bukti lewat WhatsApp, lalu tunggu verifikasi operator (maksimal 1×24 jam kerja).</li>
            </ol>

            {manual.configured ? (
              <div className="space-y-1 rounded-lg border bg-secondary/40 px-3 py-2">
                <p className="text-xs text-muted-foreground">Transfer ke</p>
                <p className="font-semibold">{manual.bankName}</p>
                <p className="flex items-center gap-1 font-mono text-sm">
                  {manual.accountNumber}
                  {manual.accountNumber ? <CopyButton value={manual.accountNumber} label="Salin nomor rekening" /> : null}
                </p>
                <p className="text-xs text-muted-foreground">a.n. {manual.accountHolder}</p>
              </div>
            ) : (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
                <p>Rekening transfer manual belum diatur. Hubungi admin untuk mendapatkan instruksi pembayaran.</p>
              </div>
            )}

            {waHref ? (
              <Button asChild variant="outline" className="w-full">
                <a href={waHref} target="_blank" rel="noreferrer">
                  <MessageCircle /> Hubungi admin via WhatsApp
                </a>
              </Button>
            ) : (
              <p className="text-xs text-muted-foreground">Nomor WhatsApp admin belum diatur di server.</p>
            )}

            <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
              <BadgeCheck className="mt-0.5 size-3.5 shrink-0 text-emerald-600" aria-hidden />
              Status hanya berubah setelah transfer benar-benar diverifikasi.
            </p>
          </CardContent>
        </Card>
      </div>

      <Dialog open={dialogOpen} onOpenChange={(open) => !submitting && setDialogOpen(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Konfirmasi permintaan pembayaran</DialogTitle>
            <DialogDescription>
              Permintaan dibuat sebagai <b>menunggu verifikasi</b>. Langganan belum aktif sampai operator memeriksa transfer Anda.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-3 rounded-lg border bg-secondary/40 p-3">
              <div>
                <p className="text-xs text-muted-foreground">Paket</p>
                <p className="font-medium">{selectedPlan?.name ?? "—"}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Durasi</p>
                <p className="font-medium">{months} bulan</p>
              </div>
              <div className="col-span-2">
                <p className="text-xs text-muted-foreground">Jumlah transfer</p>
                <p className="text-base font-semibold tabular-nums">{formatRupiah(amount)}</p>
              </div>
            </div>
            {manual.configured ? (
              <p className="text-xs text-muted-foreground">
                Transfer ke <b>{manual.bankName}</b> {manual.accountNumber} a.n. {manual.accountHolder}, lalu kirim bukti via WhatsApp.
              </p>
            ) : (
              <p className="text-xs text-amber-700">Rekening transfer belum diatur. Setelah membuat permintaan, hubungi admin melalui WhatsApp.</p>
            )}
            <label className="block space-y-1.5">
              <span className="text-xs font-medium">Catatan untuk operator (opsional)</span>
              <Textarea value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} placeholder="Contoh: transfer dari rekening BCA a.n. Sari" />
            </label>
            {error ? <p className="text-xs text-destructive">{error}</p> : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={submitting}>
              Batal
            </Button>
            <Button onClick={() => void submitRequest()} loading={submitting}>
              Buat permintaan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
