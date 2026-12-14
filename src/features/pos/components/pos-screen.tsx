"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CloudOff,
  Crown,
  History,
  Minus,
  PauseCircle,
  Percent,
  Plus,
  RefreshCw,
  ScanBarcode,
  Search,
  ShoppingCart,
  StickyNote,
  Trash2,
  Truck,
  UserRound,
  Wifi,
} from "lucide-react";
import { toast } from "sonner";
import { useLiveQuery } from "dexie-react-hooks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { MoneyInput, QuantityInput } from "@/components/ui/money-input";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/states";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { cn } from "@/lib/utils/cn";
import { formatQty, formatRupiah, percentToBp } from "@/lib/utils/money";
import { formatDateTime } from "@/lib/utils/dates";
import { computeCart, effectiveDiscountBp, PricingError, type CartTotals, type DiscountInput, type PricedVariant } from "@/features/sales/pricing";
import type { CheckoutRequestInput } from "@/features/sales/schemas";
import { retryFailed } from "@/features/sync/outbox";
import { searchCatalog } from "@/features/sync/catalog-sync";
import type { CatalogItem, HeldCart, OutboxEntry } from "@/features/sync/db";
import { useTenant } from "@/features/tenants/tenant-context";
import { subscriptionNotice } from "@/features/billing/subscription";
import { productImageUrl } from "@/features/products/queries";
import type { ReceiptData, ReceiptTemplate } from "@/features/printing/receipt";
import { cartReducer, emptyCart, posCartSchema } from "../cart";
import { usePosData } from "../use-pos-data";
import { buildPosReceipt } from "../build-receipt";
import { CheckoutRejectedError, submitSale } from "../checkout-client";
import { CameraScanner } from "./camera-scanner";
import { CustomerPicker } from "./customer-picker";
import { PaymentDialog, type PaymentSubmit } from "./payment-dialog";
import { ReceiptDialog } from "./receipt-dialog";

function toPriced(item: CatalogItem): PricedVariant {
  return {
    variantId: item.variantId,
    sellPrice: item.sellPrice,
    branchPrice: item.branchPrice,
    memberPrice: item.memberPrice,
    wholesalePrice: item.wholesalePrice,
    wholesaleMinQty: item.wholesaleMinQty,
    allowDecimal: item.allowDecimal,
  };
}

function DiscountEditor({
  title,
  value,
  maxBp,
  onSave,
  onClose,
}: {
  title: string;
  value: DiscountInput | null;
  maxBp: number | null;
  onSave: (d: DiscountInput | null) => void;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<"percent" | "amount">(value?.kind ?? "percent");
  const [percent, setPercent] = useState<number | null>(value?.kind === "percent" ? value.value / 100 : null);
  const [amount, setAmount] = useState<number | null>(value?.kind === "amount" ? value.value : null);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-2">
          <Button variant={kind === "percent" ? "default" : "outline"} onClick={() => setKind("percent")}>
            Persen (%)
          </Button>
          <Button variant={kind === "amount" ? "default" : "outline"} onClick={() => setKind("amount")}>
            Nominal (Rp)
          </Button>
        </div>
        {kind === "percent" ? (
          <QuantityInput value={percent} onValueChange={(n) => setPercent(n === null ? null : Math.min(100, n))} className="h-12 text-lg" aria-label="Diskon persen" autoFocus />
        ) : (
          <MoneyInput value={amount} onValueChange={setAmount} className="h-12 text-lg" aria-label="Diskon nominal" autoFocus />
        )}
        {maxBp !== null ? <p className="text-xs text-muted-foreground">Batas diskon kasir: {maxBp / 100}% dari subtotal. Diskon lebih besar butuh izin manager.</p> : null}
        <DialogFooter>
          <Button variant="outline" onClick={() => { onSave(null); onClose(); }}>
            Hapus diskon
          </Button>
          <Button
            onClick={() => {
              const d: DiscountInput | null =
                kind === "percent" ? (percent ? { kind: "percent", value: percentToBp(percent) } : null) : amount ? { kind: "amount", value: amount } : null;
              onSave(d);
              onClose();
            }}
          >
            Terapkan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function PosScreen() {
  const tenant = useTenant();
  const online = useOnlineStatus();
  const branchId = tenant.activeBranchId;
  // Expired subscription: keep the catalog visible and the outbox untouched,
  // but block new sales until the owner renews.
  const subscription = tenant.subscription;
  const locked = subscription !== null && !subscription.isActive;
  const subNotice = subscriptionNotice(subscription);
  const pos = usePosData(tenant.tenantId, branchId);
  const [cart, dispatch] = useReducer(cartReducer, emptyCart);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [customerOpen, setCustomerOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [discountFor, setDiscountFor] = useState<string | "transaction" | null>(null);
  const [extrasOpen, setExtrasOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [heldOpen, setHeldOpen] = useState(false);
  const [mobileCart, setMobileCart] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<{ data: ReceiptData; template: ReceiptTemplate } | null>(null);
  const [offlineReason, setOfflineReason] = useState<string | null>(null);
  const [offlineBlocked, setOfflineBlocked] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const catalogMap = useMemo(() => new Map((pos.catalog ?? []).map((c) => [c.variantId, c])), [pos.catalog]);
  const barcodeMap = useMemo(() => {
    const m = new Map<string, CatalogItem>();
    for (const c of pos.catalog ?? []) {
      for (const b of c.barcodes) m.set(b, c);
      m.set(c.sku.toLowerCase(), c);
    }
    return m;
  }, [pos.catalog]);
  const categories = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of pos.catalog ?? []) if (c.categoryId && c.categoryName) m.set(c.categoryId, c.categoryName);
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], "id"));
  }, [pos.catalog]);
  const results = useMemo(() => {
    const base = category ? (pos.catalog ?? []).filter((c) => c.categoryId === category) : (pos.catalog ?? []);
    return searchCatalog(base, query, 80);
  }, [pos.catalog, query, category]);
  const methods = useMemo(() => new Map(pos.paymentMethods.map((m) => [m.id, m])), [pos.paymentMethods]);
  const customer = cart.customerId ? (pos.customers.find((c) => c.id === cart.customerId) ?? null) : null;
  const pendingCount = pos.outbox.filter((e) => e.status === "pending" || e.status === "syncing").length;
  const failedCount = pos.outbox.filter((e) => e.status === "failed").length;

  // Remove lines whose product disappeared after a catalog refresh
  useEffect(() => {
    if (!pos.catalog) return;
    for (const l of cart.lines) if (!catalogMap.has(l.variantId)) dispatch({ type: "remove", variantId: l.variantId });
  }, [catalogMap, cart.lines, pos.catalog]);

  const totals: CartTotals | null = useMemo(() => {
    if (!pos.config || cart.lines.length === 0) return null;
    const priced = new Map<string, PricedVariant>();
    for (const l of cart.lines) {
      const item = catalogMap.get(l.variantId);
      if (item) priced.set(l.variantId, toPriced(item));
    }
    try {
      return computeCart(
        { lines: cart.lines.filter((l) => priced.has(l.variantId)), transactionDiscount: cart.transactionDiscount, shippingFee: cart.shippingFee },
        priced,
        { isMember: customer?.isMember ?? false, tax: { enabled: pos.config.taxEnabled, rateBp: pos.config.taxRateBp, inclusive: pos.config.taxInclusive } },
      );
    } catch (e) {
      if (e instanceof PricingError) return null;
      throw e;
    }
  }, [cart, catalogMap, customer, pos.config]);

  const addItem = useCallback(
    (item: CatalogItem, quantity = 1) => {
      const available = pos.stock.get(item.variantId) ?? 0;
      const inCart = cart.lines.find((l) => l.variantId === item.variantId)?.quantity ?? 0;
      if (item.trackStock && pos.config && !pos.config.allowNegativeStock && inCart + quantity > available) {
        toast.warning(`Stok ${item.productName} tersisa ${formatQty(Math.max(0, available))} (perkiraan)`);
      }
      dispatch({ type: "add", variantId: item.variantId, quantity });
    },
    [cart.lines, pos.config, pos.stock],
  );

  const handleCode = useCallback(
    (raw: string) => {
      const code = raw.trim();
      if (!code) return false;
      const item = barcodeMap.get(code) ?? barcodeMap.get(code.toLowerCase());
      if (item) {
        addItem(item);
        return true;
      }
      return false;
    },
    [addItem, barcodeMap],
  );

  // USB / Bluetooth scanners act as fast keyboards ending with Enter. Capture
  // them globally (even when the search box is not focused).
  useEffect(() => {
    let buffer = "";
    let lastKey = 0;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if (typing || payOpen || receipt) return;
      const now = Date.now();
      if (now - lastKey > 80) buffer = "";
      lastKey = now;
      if (e.key === "Enter") {
        if (buffer.length >= 3 && !handleCode(buffer)) toast.error(`Barcode ${buffer} tidak ditemukan`);
        buffer = "";
      } else if (e.key.length === 1) {
        buffer += e.key;
      } else if (e.key === "F2") {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleCode, payOpen, receipt]);

  async function holdCart() {
    if (!branchId || cart.lines.length === 0) return;
    const label = customer?.name ?? `Antrian ${new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}`;
    await pos.db.heldCarts.put({ id: crypto.randomUUID(), tenantId: tenant.tenantId, branchId, label, createdAt: Date.now(), cart });
    dispatch({ type: "clear" });
    toast.success(`Transaksi disimpan sementara: ${label}`);
  }

  const heldCarts = useHeld(pos.db, tenant.tenantId, branchId);

  async function checkout(payment: PaymentSubmit) {
    if (!totals || !branchId || !pos.config || !pos.deviceId) return;
    if (locked) {
      toast.error("Langganan tidak aktif. Transaksi baru belum bisa diproses.");
      return;
    }
    if (!tenant.can("sales.discount") && effectiveDiscountBp(totals) > pos.config.maxCashierDiscountBp) {
      toast.error(`Diskon melebihi batas kasir (${pos.config.maxCashierDiscountBp / 100}%)`);
      return;
    }
    setSubmitting(true);
    const clientTxId = crypto.randomUUID();
    const payload: CheckoutRequestInput = {
      clientTxId,
      branchId,
      customerId: cart.customerId,
      lines: totals.lines.map((l) => ({
        variantId: l.variantId,
        quantity: l.quantity,
        discount: cart.lines.find((x) => x.variantId === l.variantId)?.discount ?? null,
        unitPrice: l.unitPrice,
      })),
      transactionDiscount: cart.transactionDiscount,
      shippingFee: cart.shippingFee,
      note: cart.note || null,
      payments: payment.payments.map((p) => ({ methodId: p.methodId, type: p.type, amount: p.amount, reference: p.reference ?? null })),
      dueDate: payment.dueDate,
      deviceId: pos.deviceId,
      clientCreatedAt: new Date().toISOString(),
      expectedGrandTotal: totals.grandTotal,
    };
    try {
      const outcome = await submitSale(pos.db, {
        tenantId: tenant.tenantId,
        deviceId: pos.deviceId,
        payload,
        grandTotal: totals.grandTotal,
        itemCount: totals.lines.length,
      });
      const r = buildPosReceipt({
        config: pos.config,
        totals,
        settlement: payment.settlement,
        catalog: catalogMap,
        methods,
        invoiceNumber: outcome.kind === "online" ? outcome.result.invoiceNumber : outcome.tempNumber,
        cashierName: tenant.userName,
        customerName: customer?.name ?? null,
        note: cart.note || null,
        offline: outcome.kind === "offline",
      });
      setOfflineReason(outcome.kind === "offline" ? outcome.reason : null);
      setOfflineBlocked(outcome.kind === "offline" && outcome.blocked === true);
      if (outcome.kind === "offline" && outcome.blocked) {
        toast.warning("Langganan tidak aktif. Transaksi ditahan di perangkat dan belum tersinkron.");
      }
      if (outcome.kind === "online" && outcome.result.needsReview) toast.warning(`Transaksi ditandai untuk ditinjau: ${outcome.result.reviewReason ?? ""}`);
      setReceipt(r);
      setPayOpen(false);
      setMobileCart(false);
      dispatch({ type: "clear" });
    } catch (e) {
      if (e instanceof CheckoutRejectedError) {
        toast.error(e.message);
        if (e.code === "price_changed") void pos.refreshCatalog();
      } else {
        toast.error("Gagal menyimpan transaksi di perangkat");
        console.error(e);
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (!branchId) {
    return <EmptyState title="Belum ada cabang yang dapat diakses" description="Minta owner memberi akses cabang untuk akun Anda." className="m-6" />;
  }

  const cartPanel = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b p-3">
        <Button variant="outline" className="min-w-0 flex-1 justify-start" onClick={() => setCustomerOpen(true)}>
          {customer?.isMember ? <Crown className="text-amber-500" /> : <UserRound />}
          <span className="truncate">{customer ? customer.name : "Pelanggan umum"}</span>
        </Button>
        <Button variant="outline" size="icon" onClick={() => setHeldOpen(true)} aria-label="Transaksi tersimpan" className="relative">
          <PauseCircle />
          {heldCarts.length > 0 ? <span className="absolute -right-1 -top-1 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] text-white">{heldCarts.length}</span> : null}
        </Button>
        <Button variant="outline" size="icon" onClick={() => dispatch({ type: "clear" })} disabled={cart.lines.length === 0} aria-label="Kosongkan keranjang">
          <Trash2 />
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {cart.lines.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground">
            <ScanBarcode className="size-10" aria-hidden />
            Scan barcode atau pilih produk
          </div>
        ) : (
          <ul className="divide-y">
            {(totals?.lines ?? []).map((l) => {
              const item = catalogMap.get(l.variantId);
              const line = cart.lines.find((x) => x.variantId === l.variantId);
              if (!item || !line) return null;
              return (
                <li key={l.variantId} className="px-3 py-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{item.productName}</p>
                      <p className="text-xs text-muted-foreground">
                        {item.variantName ? `${item.variantName} · ` : ""}
                        {formatRupiah(l.unitPrice)}
                        {l.priceTier !== "retail" ? <Badge variant="secondary" className="ml-1 py-0">{l.priceTier === "member" ? "member" : "grosir"}</Badge> : null}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-semibold tabular-nums">{formatRupiah(l.lineTotal)}</p>
                      {l.discountAmount > 0 ? <p className="text-xs text-emerald-700 tabular-nums">−{formatRupiah(l.discountAmount)}</p> : null}
                    </div>
                  </div>
                  <div className="mt-2 flex items-center gap-1.5">
                    <Button variant="outline" size="icon-sm" onClick={() => dispatch({ type: "increment", variantId: l.variantId, delta: -1 })} aria-label="Kurangi">
                      <Minus />
                    </Button>
                    <QuantityInput
                      value={line.quantity}
                      decimals={item.allowDecimal}
                      onValueChange={(n) => n !== null && dispatch({ type: "setQty", variantId: l.variantId, quantity: n })}
                      className="h-8 w-16 px-1 text-center"
                      aria-label={`Jumlah ${item.productName}`}
                    />
                    <Button variant="outline" size="icon-sm" onClick={() => dispatch({ type: "increment", variantId: l.variantId, delta: 1 })} aria-label="Tambah">
                      <Plus />
                    </Button>
                    <span className="text-xs text-muted-foreground">{item.unitName ?? ""}</span>
                    <Button variant="ghost" size="icon-sm" className="ml-auto" onClick={() => setDiscountFor(l.variantId)} aria-label="Diskon item">
                      <Percent className={line.discount ? "text-primary" : undefined} />
                    </Button>
                    <Button variant="ghost" size="icon-sm" onClick={() => dispatch({ type: "remove", variantId: l.variantId })} aria-label="Hapus item">
                      <Trash2 className="text-muted-foreground" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="space-y-2 border-t bg-secondary/30 p-3 text-sm">
        <div className="flex gap-2">
          <Button variant="outline" size="sm" className="flex-1" onClick={() => setDiscountFor("transaction")} disabled={!totals}>
            <Percent /> Diskon {totals && totals.transactionDiscount > 0 ? `(${formatRupiah(totals.transactionDiscount)})` : ""}
          </Button>
          <Button variant="outline" size="sm" className="flex-1" onClick={() => setExtrasOpen(true)}>
            <Truck /> Ongkir & catatan
          </Button>
        </div>
        {totals ? (
          <div className="space-y-1">
            <Row label="Subtotal" value={totals.subtotal - totals.itemDiscountTotal} />
            {totals.transactionDiscount > 0 ? <Row label="Diskon" value={-totals.transactionDiscount} /> : null}
            {totals.taxAmount > 0 ? <Row label={`${pos.config?.taxLabel ?? "Pajak"}${totals.taxInclusive ? " (termasuk)" : ""}`} value={totals.taxAmount} /> : null}
            {totals.shippingFee > 0 ? <Row label="Ongkos kirim" value={totals.shippingFee} /> : null}
          </div>
        ) : null}
        {locked ? (
          <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <p>
              Langganan tidak aktif, transaksi baru belum bisa diproses.{" "}
              {tenant.can("settings.manage") ? (
                <Link href="/langganan" className="font-semibold underline underline-offset-2">
                  Buka halaman Langganan
                </Link>
              ) : (
                "Hubungi pemilik toko."
              )}
            </p>
          </div>
        ) : null}
        <Button size="xl" className="w-full justify-between" disabled={!totals || !pos.config || locked} onClick={() => setPayOpen(true)}>
          <span>Bayar</span>
          <span className="tabular-nums">{formatRupiah(totals?.grandTotal ?? 0)}</span>
        </Button>
        <Button variant="ghost" size="sm" className="w-full" disabled={cart.lines.length === 0} onClick={() => void holdCart()}>
          <PauseCircle /> Simpan sementara
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex h-dvh flex-col bg-background">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b bg-card px-3">
        <Button variant="ghost" size="icon" asChild aria-label="Kembali">
          <Link href={tenant.can("dashboard.view") ? "/dashboard" : "/sales"}>
            <ArrowLeft />
          </Link>
        </Button>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold leading-tight">{pos.config?.storeName ?? tenant.tenantName}</p>
          <p className="truncate text-xs text-muted-foreground">
            {tenant.activeBranch?.name} · {tenant.userName}
          </p>
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setQueueOpen(true)}
            className={cn(
              "flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
              !online ? "bg-amber-100 text-amber-800" : failedCount > 0 ? "bg-red-100 text-red-700" : pendingCount > 0 ? "bg-sky-100 text-sky-800" : "bg-emerald-50 text-emerald-700",
            )}
          >
            {online ? <Wifi className="size-3.5" /> : <CloudOff className="size-3.5" />}
            {!online ? "Offline" : "Online"}
            {pendingCount > 0 ? ` · ${pendingCount} antre` : ""}
            {failedCount > 0 ? ` · ${failedCount} gagal` : ""}
          </button>
          <Button variant="ghost" size="icon" onClick={() => void pos.refreshCatalog()} disabled={pos.syncing || !online} aria-label="Sinkron katalog">
            <RefreshCw className={pos.syncing ? "animate-spin" : undefined} />
          </Button>
          {tenant.can("sales.view") ? (
            <Button variant="ghost" size="icon" asChild aria-label="Riwayat transaksi">
              <Link href="/sales">
                <History />
              </Link>
            </Button>
          ) : null}
        </div>
      </header>

      {subNotice ? (
        <div
          className={cn(
            "flex flex-col gap-2 border-b px-3 py-2 text-sm sm:flex-row sm:items-center",
            subNotice.tone === "danger" ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-800",
          )}
        >
          <div className="flex min-w-0 items-start gap-2">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <div className="min-w-0">
              <p className="font-medium">{subNotice.title}</p>
              <p className="text-xs opacity-90">{subNotice.message}</p>
              {locked && pendingCount + failedCount > 0 ? (
                <p className="text-xs opacity-90">
                  {pendingCount + failedCount} transaksi di antrean tetap tersimpan dan akan terkirim setelah langganan aktif.
                </p>
              ) : null}
            </div>
          </div>
          <div className="shrink-0 sm:ml-auto">
            {tenant.can("settings.manage") ? (
              <Button asChild size="sm" variant="outline">
                <Link href="/langganan">Buka Langganan</Link>
              </Button>
            ) : (
              <span className="text-xs opacity-90">Hubungi pemilik toko untuk memperpanjang.</span>
            )}
          </div>
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1">
        <section className="flex min-w-0 flex-1 flex-col">
          <div className="space-y-2 border-b p-3">
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (handleCode(query)) {
                  setQuery("");
                  return;
                }
                if (results.length === 1) {
                  addItem(results[0]!);
                  setQuery("");
                }
              }}
            >
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input ref={searchRef} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari produk / scan barcode (F2)" className="h-11 pl-9 text-base" autoFocus />
              </div>
              <Button type="button" variant="outline" size="icon" className="size-11" onClick={() => setCameraOpen(true)} aria-label="Scan dengan kamera">
                <Camera />
              </Button>
            </form>
            {categories.length > 0 ? (
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                <Button size="sm" variant={category === "" ? "default" : "outline"} onClick={() => setCategory("")}>
                  Semua
                </Button>
                {categories.map(([id, name]) => (
                  <Button key={id} size="sm" variant={category === id ? "default" : "outline"} onClick={() => setCategory(id)} className="shrink-0">
                    {name}
                  </Button>
                ))}
              </div>
            ) : null}
            {!online ? (
              <p className="rounded-md bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
                Mode offline — stok yang ditampilkan adalah perkiraan dari sinkron terakhir{pos.lastSync ? ` (${formatDateTime(new Date(pos.lastSync))})` : ""}.
              </p>
            ) : null}
          </div>

          <div className="flex-1 overflow-y-auto p-3">
            {pos.catalog === null ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
                {Array.from({ length: 12 }, (_, i) => (
                  <Skeleton key={i} className="h-28" />
                ))}
              </div>
            ) : pos.catalog.length === 0 ? (
              <EmptyState
                title={pos.syncing ? "Memuat katalog…" : "Katalog kosong"}
                description={pos.syncError ?? "Tambahkan produk terlebih dahulu, lalu sinkronkan katalog."}
                action={tenant.can("products.manage") ? <Button asChild><Link href="/products/new">Tambah produk</Link></Button> : undefined}
              />
            ) : results.length === 0 ? (
              <EmptyState icon={Search} title="Produk tidak ditemukan" description={`Tidak ada hasil untuk “${query}”`} />
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                {results.map((item) => {
                  const stock = pos.stock.get(item.variantId) ?? 0;
                  const price = item.branchPrice ?? item.sellPrice;
                  const img = productImageUrl(item.imagePath);
                  return (
                    <button
                      key={item.variantId}
                      type="button"
                      onClick={() => addItem(item)}
                      className="flex min-h-28 flex-col overflow-hidden rounded-xl border bg-card text-left shadow-xs transition active:scale-[0.98] hover:border-primary/50"
                    >
                      {img ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={img} alt="" loading="lazy" className="h-20 w-full object-cover" />
                      ) : null}
                      <div className="flex flex-1 flex-col p-2.5">
                        <p className="line-clamp-2 text-sm font-medium leading-snug">{item.productName}</p>
                        {item.variantName ? <p className="truncate text-xs text-muted-foreground">{item.variantName}</p> : null}
                        <div className="mt-auto flex items-end justify-between gap-1 pt-1">
                          <span className="text-sm font-semibold text-primary tabular-nums">{formatRupiah(price)}</span>
                          {item.trackStock ? (
                            <span className={cn("text-[11px] tabular-nums", stock <= 0 ? "text-destructive" : "text-muted-foreground")}>{formatQty(stock)}</span>
                          ) : null}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        <aside className="hidden w-[380px] shrink-0 border-l bg-card lg:block">{cartPanel}</aside>
      </div>

      {/* Mobile / tablet portrait cart bar */}
      <div className="border-t bg-card p-2 lg:hidden">
        <Button size="lg" className="w-full justify-between" onClick={() => setMobileCart(true)}>
          <span className="flex items-center gap-2">
            <ShoppingCart /> {cart.lines.length} item
          </span>
          <span className="tabular-nums">{formatRupiah(totals?.grandTotal ?? 0)}</span>
        </Button>
      </div>
      <Dialog open={mobileCart} onOpenChange={setMobileCart}>
        <DialogContent side="bottom" className="h-[88dvh] p-0">
          <DialogTitle className="sr-only">Keranjang</DialogTitle>
          {cartPanel}
        </DialogContent>
      </Dialog>

      <CameraScanner
        open={cameraOpen}
        onOpenChange={setCameraOpen}
        onDetected={(code) => {
          if (handleCode(code)) toast.success("Produk ditambahkan", { duration: 900 });
          else toast.error(`Barcode ${code} tidak ditemukan`);
        }}
      />
      <CustomerPicker
        open={customerOpen}
        onOpenChange={setCustomerOpen}
        customers={pos.customers}
        onSelect={(id) => dispatch({ type: "customer", customerId: id })}
        tenantId={tenant.tenantId}
        canCreate={tenant.can("customers.create") || tenant.can("customers.manage")}
        db={pos.db}
      />
      {totals ? (
        <PaymentDialog
          open={payOpen}
          onOpenChange={setPayOpen}
          total={totals.grandTotal}
          methods={pos.paymentMethods}
          allowCredit={Boolean(pos.config?.allowCreditSales) && tenant.can("sales.credit")}
          hasCustomer={Boolean(customer)}
          submitting={submitting}
          onSubmit={(p) => void checkout(p)}
        />
      ) : null}
      <ReceiptDialog
        receipt={receipt}
        offlineReason={offlineReason}
        offlineBlocked={offlineBlocked}
        onClose={() => {
          setReceipt(null);
          setOfflineReason(null);
          setOfflineBlocked(false);
          searchRef.current?.focus();
        }}
      />

      {discountFor ? (
        <DiscountEditor
          title={discountFor === "transaction" ? "Diskon transaksi" : `Diskon: ${catalogMap.get(discountFor)?.productName ?? ""}`}
          value={discountFor === "transaction" ? cart.transactionDiscount : (cart.lines.find((l) => l.variantId === discountFor)?.discount ?? null)}
          maxBp={tenant.can("sales.discount") ? null : (pos.config?.maxCashierDiscountBp ?? null)}
          onSave={(d) => (discountFor === "transaction" ? dispatch({ type: "transactionDiscount", discount: d }) : dispatch({ type: "lineDiscount", variantId: discountFor, discount: d }))}
          onClose={() => setDiscountFor(null)}
        />
      ) : null}

      <Dialog open={extrasOpen} onOpenChange={setExtrasOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ongkos kirim & catatan</DialogTitle>
          </DialogHeader>
          <label className="space-y-1.5 text-sm font-medium">
            <span className="flex items-center gap-2"><Truck className="size-4" /> Ongkos kirim</span>
            <MoneyInput value={cart.shippingFee || null} onValueChange={(n) => dispatch({ type: "shipping", amount: n ?? 0 })} aria-label="Ongkos kirim" />
          </label>
          <label className="space-y-1.5 text-sm font-medium">
            <span className="flex items-center gap-2"><StickyNote className="size-4" /> Catatan transaksi</span>
            <Textarea value={cart.note} maxLength={500} onChange={(e) => dispatch({ type: "note", note: e.target.value })} />
          </label>
          <DialogFooter>
            <Button onClick={() => setExtrasOpen(false)}>Selesai</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={heldOpen} onOpenChange={setHeldOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Transaksi tersimpan</DialogTitle>
          </DialogHeader>
          {heldCarts.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">Tidak ada transaksi tersimpan</p> : null}
          <ul className="space-y-2">
            {heldCarts.map((h) => (
              <li key={h.id} className="flex items-center justify-between gap-2 rounded-lg border p-3">
                <div>
                  <p className="text-sm font-medium">{h.label}</p>
                  <p className="text-xs text-muted-foreground">{formatDateTime(new Date(h.createdAt))}</p>
                </div>
                <div className="flex gap-1">
                  <Button
                    size="sm"
                    onClick={async () => {
                      const parsed = posCartSchema.safeParse(h.cart);
                      if (!parsed.success) {
                        toast.error("Data transaksi tersimpan rusak");
                        return;
                      }
                      if (cart.lines.length > 0) await holdCart();
                      dispatch({ type: "restore", cart: parsed.data });
                      await pos.db.heldCarts.delete(h.id);
                      setHeldOpen(false);
                    }}
                  >
                    Lanjutkan
                  </Button>
                  <Button size="icon-sm" variant="ghost" onClick={() => void pos.db.heldCarts.delete(h.id)} aria-label="Hapus">
                    <Trash2 className="text-destructive" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>

      <SyncQueueDialog
        open={queueOpen}
        onOpenChange={setQueueOpen}
        entries={pos.outbox}
        onRetry={async (id) => {
          await retryFailed(pos.db, id);
          await pos.flush();
        }}
        onFlush={() => void pos.flush()}
        lastSync={pos.lastSync}
        online={online}
        subscriptionLocked={locked}
      />
    </div>
  );
}

function Row({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex justify-between text-muted-foreground">
      <span>{label}</span>
      <span className="tabular-nums text-foreground">{value < 0 ? `−${formatRupiah(-value)}` : formatRupiah(value)}</span>
    </div>
  );
}

function useHeld(db: ReturnType<typeof usePosData>["db"], tenantId: string, branchId: string | null) {
  const rows = useLiveQuery(
    async (): Promise<HeldCart[]> => (branchId ? db.heldCarts.where("[tenantId+branchId]").equals([tenantId, branchId]).reverse().sortBy("createdAt") : []),
    [db, tenantId, branchId],
  );
  return rows ?? [];
}

function SyncQueueDialog({
  open,
  onOpenChange,
  entries,
  onRetry,
  onFlush,
  lastSync,
  online,
  subscriptionLocked = false,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  entries: OutboxEntry[];
  onRetry: (id: string) => Promise<void>;
  onFlush: () => void;
  lastSync: number | null;
  online: boolean;
  subscriptionLocked?: boolean;
}) {
  const [filter, setFilter] = useState<"all" | "pending" | "failed" | "synced">("all");
  const shown = entries.filter((e) => filter === "all" || e.status === filter || (filter === "pending" && e.status === "syncing"));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Status sinkronisasi</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          {online ? "Terhubung ke server." : "Perangkat offline."} Katalog terakhir disinkron: {lastSync ? formatDateTime(new Date(lastSync)) : "belum pernah"}.
        </p>
        {subscriptionLocked ? (
          <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Langganan tidak aktif. Transaksi baru ditahan dan antrean tidak dikirim sampai langganan aktif kembali — tidak ada transaksi yang dihapus.
          </p>
        ) : null}
        <div className="flex gap-2">
          <NativeSelect value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} className="h-9">
            <option value="all">Semua</option>
            <option value="pending">Menunggu</option>
            <option value="failed">Gagal</option>
            <option value="synced">Tersinkron</option>
          </NativeSelect>
          <Button variant="outline" onClick={onFlush} disabled={!online}>
            <RefreshCw /> Sinkron sekarang
          </Button>
        </div>
        <ul className="max-h-[50dvh] space-y-2 overflow-y-auto">
          {shown.length === 0 ? <li className="py-6 text-center text-sm text-muted-foreground">Tidak ada data</li> : null}
          {shown.map((e) => (
            <li key={e.id} className="rounded-lg border p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs">{e.result?.invoiceNumber ?? e.summary.tempNumber}</span>
                <Badge variant={e.status === "synced" ? "success" : e.status === "failed" ? "destructive" : "warning"}>
                  {e.status === "synced" ? "Tersinkron" : e.status === "failed" ? "Gagal" : e.status === "syncing" ? "Mengirim" : `Menunggu (${e.attempts}x)`}
                </Badge>
              </div>
              <p className="mt-1 text-muted-foreground">
                {formatDateTime(new Date(e.createdAt))} · {e.summary.itemCount} item · {formatRupiah(e.summary.grandTotal)}
              </p>
              {e.lastError && e.status !== "synced" ? <p className="mt-1 text-xs text-destructive">{e.lastError}</p> : null}
              {e.result?.needsReview ? <p className="mt-1 text-xs text-amber-700">Perlu ditinjau: {e.result.reviewReason}</p> : null}
              {e.status === "failed" ? (
                <Button size="sm" variant="outline" className="mt-2" onClick={() => void onRetry(e.id)}>
                  Coba kirim ulang
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
