"use client";
import { useMemo, useState } from "react";
import { Banknote, CreditCard, Landmark, QrCode, Smartphone, Trash2, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { MoneyInput } from "@/components/ui/money-input";
import { cn } from "@/lib/utils/cn";
import { formatRupiah } from "@/lib/utils/money";
import { addDays, todayInTz } from "@/lib/utils/dates";
import { PaymentError, quickCashOptions, settlePayments, type PaymentInput, type Settlement } from "@/features/sales/payments";
import type { CachedPaymentMethod } from "@/features/sync/db";

const ICONS: Record<CachedPaymentMethod["type"], LucideIcon> = {
  cash: Banknote,
  transfer: Landmark,
  qris: QrCode,
  ewallet: Smartphone,
  card: CreditCard,
  credit: CreditCard,
};

export interface PaymentSubmit {
  payments: PaymentInput[];
  settlement: Settlement;
  dueDate: string | null;
}

export function PaymentDialog({
  open,
  onOpenChange,
  total,
  methods,
  allowCredit,
  hasCustomer,
  submitting,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  total: number;
  methods: CachedPaymentMethod[];
  allowCredit: boolean;
  hasCustomer: boolean;
  submitting: boolean;
  onSubmit: (value: PaymentSubmit) => void;
}) {
  const usable = methods.filter((m) => m.type !== "credit");
  const [rows, setRows] = useState<{ key: string; methodId: string; amount: number | null; reference: string }[]>([]);
  const [useCredit, setUseCredit] = useState(false);
  const [dueDate, setDueDate] = useState(addDays(todayInTz(), 30));

  // Reset when the dialog opens for a new total
  const [openedFor, setOpenedFor] = useState<number | null>(null);
  if (open && openedFor !== total) {
    setOpenedFor(total);
    const cash = usable.find((m) => m.type === "cash");
    setRows(cash ? [{ key: crypto.randomUUID(), methodId: cash.id, amount: total, reference: "" }] : []);
    setUseCredit(false);
  }
  if (!open && openedFor !== null) setOpenedFor(null);

  const byId = useMemo(() => new Map(usable.map((m) => [m.id, m])), [usable]);
  const inputs: PaymentInput[] = rows
    .filter((r) => byId.has(r.methodId) && (r.amount ?? 0) > 0)
    .map((r) => ({ methodId: r.methodId, type: byId.get(r.methodId)!.type, amount: r.amount ?? 0, reference: r.reference || null }));

  let settlement: Settlement | null = null;
  let error: string | null = null;
  try {
    settlement = settlePayments(total, inputs, { allowCredit: useCredit, hasCustomer });
  } catch (e) {
    error = e instanceof PaymentError || e instanceof RangeError ? e.message : "Pembayaran tidak valid";
  }
  const paid = inputs.reduce((s, p) => s + p.amount, 0);
  const remaining = Math.max(0, total - paid);

  function addMethod(m: CachedPaymentMethod) {
    setRows((r) => {
      const existing = r.find((x) => x.methodId === m.id);
      if (existing) return r;
      return [...r.filter((x) => (x.amount ?? 0) > 0), { key: crypto.randomUUID(), methodId: m.id, amount: remaining || null, reference: "" }];
    });
  }

  const cashRow = rows.find((r) => byId.get(r.methodId)?.type === "cash");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Pembayaran</DialogTitle>
        </DialogHeader>
        <div className="rounded-xl bg-emerald-50 p-4 text-center">
          <p className="text-sm text-emerald-800">Total tagihan</p>
          <p className="text-3xl font-bold tabular-nums text-emerald-900">{formatRupiah(total)}</p>
        </div>

        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {usable.map((m) => {
            const Icon = ICONS[m.type];
            const active = rows.some((r) => r.methodId === m.id);
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => addMethod(m)}
                className={cn("flex flex-col items-center gap-1 rounded-lg border p-2.5 text-xs font-medium transition-colors", active ? "border-primary bg-accent text-accent-foreground" : "hover:bg-secondary")}
              >
                <Icon className="size-5" aria-hidden />
                <span className="line-clamp-1">{m.name}</span>
              </button>
            );
          })}
        </div>

        <div className="space-y-2">
          {rows.map((r) => {
            const m = byId.get(r.methodId);
            if (!m) return null;
            return (
              <div key={r.key} className="grid grid-cols-[1fr_auto] gap-2 rounded-lg border p-2.5">
                <div className="space-y-2">
                  <p className="text-sm font-medium">{m.type === "cash" ? `${m.name} — uang diterima` : m.name}</p>
                  <MoneyInput value={r.amount} onValueChange={(n) => setRows((all) => all.map((x) => (x.key === r.key ? { ...x, amount: n } : x)))} aria-label={`Nominal ${m.name}`} className="h-12 text-lg" />
                  {m.type !== "cash" ? (
                    <Input placeholder="No. referensi (opsional)" value={r.reference} maxLength={100} onChange={(e) => setRows((all) => all.map((x) => (x.key === r.key ? { ...x, reference: e.target.value } : x)))} />
                  ) : null}
                </div>
                <Button variant="ghost" size="icon" onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))} aria-label="Hapus pembayaran">
                  <Trash2 className="text-muted-foreground" />
                </Button>
              </div>
            );
          })}
        </div>

        {cashRow ? (
          <div className="flex flex-wrap gap-2">
            {quickCashOptions(Math.max(0, total - inputs.filter((p) => p.type !== "cash").reduce((s, p) => s + p.amount, 0))).map((v) => (
              <Button key={v} variant="outline" size="sm" onClick={() => setRows((all) => all.map((x) => (x.key === cashRow.key ? { ...x, amount: v } : x)))}>
                {formatRupiah(v)}
              </Button>
            ))}
          </div>
        ) : null}

        {allowCredit ? (
          <label className="flex items-start gap-2 rounded-lg border p-3 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 accent-emerald-600" checked={useCredit} onChange={(e) => setUseCredit(e.target.checked)} />
            <span className="flex-1">
              <span className="font-medium">Sisa sebagai tempo (piutang)</span>
              {!hasCustomer ? <span className="block text-xs text-amber-700">Pilih pelanggan terlebih dahulu</span> : null}
              {useCredit ? (
                <Field label="Jatuh tempo" htmlFor="due" className="mt-2">
                  <Input id="due" type="date" value={dueDate} min={todayInTz()} onChange={(e) => setDueDate(e.target.value)} />
                </Field>
              ) : null}
            </span>
          </label>
        ) : null}

        <div className="space-y-1 rounded-lg bg-secondary/60 p-3 text-sm">
          <div className="flex justify-between">
            <span>Dibayar</span>
            <span className="tabular-nums">{formatRupiah(paid)}</span>
          </div>
          {settlement && settlement.changeAmount > 0 ? (
            <div className="flex justify-between text-base font-semibold text-emerald-700">
              <span>Kembalian</span>
              <span className="tabular-nums">{formatRupiah(settlement.changeAmount)}</span>
            </div>
          ) : null}
          {settlement && settlement.dueAmount > 0 ? (
            <div className="flex justify-between font-semibold text-amber-700">
              <span>Sisa tempo</span>
              <span className="tabular-nums">{formatRupiah(settlement.dueAmount)}</span>
            </div>
          ) : null}
          {error ? <p className="pt-1 text-destructive">{error}</p> : null}
        </div>

        <Button
          size="xl"
          className="w-full"
          disabled={!settlement || submitting}
          loading={submitting}
          onClick={() => settlement && onSubmit({ payments: inputs, settlement, dueDate: settlement.dueAmount > 0 ? dueDate : null })}
        >
          Selesaikan transaksi
        </Button>
      </DialogContent>
    </Dialog>
  );
}
