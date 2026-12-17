"use client";
import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Banknote, Calculator, Receipt, TrendingUp, type LucideIcon } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState, PageHeader } from "@/components/ui/states";
import { cn } from "@/lib/utils/cn";
import { formatQty, formatRupiah } from "@/lib/utils/money";
import { addDays, formatDateTime, formatShortDate, todayInTz } from "@/lib/utils/dates";
import { useTenant } from "@/features/tenants/tenant-context";
import { getLocalDb } from "@/features/sync/db";
import { useCostReadiness, useDashboardSummary, useStoreTimezone } from "../queries";
import { averagePerTransaction, fillDailySeries, normalizeTimezone, topProducts } from "../summary";
import { AttentionPanel, type AttentionItem } from "./attention-panel";
import { SalesTrendChart } from "./sales-trend-chart";

const PRESETS = [
  { value: "today", label: "Hari ini", days: 0 },
  { value: "7d", label: "7 hari terakhir", days: 6 },
  { value: "30d", label: "30 hari terakhir", days: 29 },
  { value: "custom", label: "Pilih tanggal", days: -1 },
] as const;

type PresetValue = (typeof PRESETS)[number]["value"];

const compact = new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 1 });
const number = new Intl.NumberFormat("id-ID");

/**
 * The device timezone is only known in the browser. `useSyncExternalStore`
 * gives the server the store default and swaps in the real device zone after
 * hydration, so the header date never causes a hydration mismatch.
 */
function subscribeToNothing() {
  return () => {};
}
function deviceTimeZoneSnapshot() {
  return normalizeTimezone(null);
}
function serverTimeZoneSnapshot() {
  return "Asia/Jakarta";
}

function Kpi({ title, value, hint, icon: Icon, className }: { title: string; value: string; hint?: string; icon: LucideIcon; className?: string }) {
  return (
    <Card className={className}>
      <CardContent className="flex items-start justify-between gap-3 p-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">{title}</p>
          <p className="mt-1 truncate text-xl font-semibold tabular-nums sm:text-2xl">{value}</p>
          {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
        </div>
        <span className="rounded-lg bg-accent p-2 text-accent-foreground">
          <Icon className="size-4" aria-hidden />
        </span>
      </CardContent>
    </Card>
  );
}

function BranchTooltip({ active, payload }: { active?: boolean; payload?: { payload?: { name: string; revenue: number; transactions: number } }[] }) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="rounded-lg border bg-card px-3 py-2 text-xs shadow-md">
      <p className="font-medium">{row.name}</p>
      <p className="tabular-nums">Omzet: {formatRupiah(row.revenue)}</p>
      <p className="text-muted-foreground">{row.transactions} transaksi</p>
    </div>
  );
}

export function DashboardView() {
  const tenant = useTenant();
  const deviceTimeZone = useSyncExternalStore(subscribeToNothing, deviceTimeZoneSnapshot, serverTimeZoneSnapshot);
  const timezone = useStoreTimezone(tenant.tenantId);
  const timeZone = timezone.data ?? deviceTimeZone;
  const today = todayInTz(timeZone);

  const [preset, setPreset] = useState<PresetValue>("today");
  const [custom, setCustom] = useState({ from: addDays(today, -6), to: today });
  const [branchFilter, setBranchFilter] = useState<string>("all");

  const branchId = tenant.branches.length === 1 ? tenant.branches[0]!.id : branchFilter === "all" ? null : branchFilter;

  const range = useMemo(() => {
    const selected = PRESETS.find((item) => item.value === preset)!;
    if (selected.days >= 0) return { from: addDays(today, -selected.days), to: today };
    const from = custom.from || today;
    const to = custom.to || today;
    return from <= to ? { from, to } : { from: to, to: from };
  }, [preset, custom, today]);

  const ready = !timezone.isPending;
  const summary = useDashboardSummary({ tenantId: tenant.tenantId, ...range, branchId, enabled: ready });

  const chartRange = useMemo(() => ({ from: addDays(today, -6), to: today }), [today]);
  const chartIsRange = range.from === chartRange.from && range.to === chartRange.to;
  const chartSummary = useDashboardSummary({
    tenantId: tenant.tenantId,
    ...chartRange,
    branchId,
    enabled: ready && !chartIsRange,
  });
  const chartDaily = chartIsRange ? summary.data?.daily : chartSummary.data?.daily;
  const series = useMemo(() => fillDailySeries(chartDaily ?? [], chartRange.from, chartRange.to), [chartDaily, chartRange]);

  const cost = useCostReadiness(tenant.tenantId);
  const profitReady = cost.data?.ready === true && Boolean(summary.data);

  const db = getLocalDb();
  const outbox = useLiveQuery(() => db.outbox.where("tenantId").equals(tenant.tenantId).toArray(), [tenant.tenantId]);
  const failedOffline = (outbox ?? []).filter((entry) => entry.status === "failed").length;

  const d = summary.data;
  const average = d ? averagePerTransaction(d.revenue, d.transactions) : null;
  const margin = d && d.net_sales > 0 ? Math.round((d.gross_profit / d.net_sales) * 1000) / 10 : null;

  const attention = useMemo<AttentionItem[]>(() => {
    const items: AttentionItem[] = [];
    if (cost.data && cost.data.total === 0 && summary.data?.transactions === 0) {
      items.push({
        id: "no-products",
        tone: "warning",
        title: "Belum ada produk",
        description: "Tambahkan produk pertama Anda agar bisa mulai berjualan.",
        href: "/products",
        actionLabel: "Tambah produk",
      });
    }
    if (d && d.low_stock.length > 0) {
      const names = d.low_stock.slice(0, 3).map((row) => [row.product_name, row.variant_name].filter(Boolean).join(" · "));
      items.push({
        id: "low-stock",
        tone: d.low_stock.some((row) => row.quantity <= 0) ? "danger" : "warning",
        title: `${number.format(d.low_stock.length)} produk stoknya menipis`,
        description: names.join(", ") + (d.low_stock.length > names.length ? ", dan lainnya" : ""),
        href: "/inventory",
        actionLabel: "Lihat stok",
      });
    }
    if (failedOffline > 0) {
      items.push({
        id: "offline-failed",
        tone: "danger",
        title: `${number.format(failedOffline)} transaksi offline gagal terkirim`,
        description: "Buka Kasir lalu kirim ulang agar penjualan tercatat di server.",
        href: "/pos",
        actionLabel: "Buka Kasir",
      });
    }
    return items;
  }, [cost.data, d, failedOffline, summary.data]);

  const bestSellers = d ? topProducts(d.top_products) : [];
  const branchHasSales = d ? d.branches.some((branch) => branch.revenue > 0) : false;
  const showBranches = tenant.branches.length > 1 && branchHasSales;
  const showCashiers = (d?.cashiers.length ?? 0) > 1;
  const periodLabel = PRESETS.find((item) => item.value === preset)!;

  return (
    <div>
      <PageHeader
        title="Beranda"
        description={
          range.from === range.to
            ? `${periodLabel.label} · ${formatShortDate(range.to)}`
            : `${periodLabel.label} · ${formatShortDate(range.from)} – ${formatShortDate(range.to)}`
        }
        actions={
          <>
            <NativeSelect aria-label="Periode" className="h-9 w-40" value={preset} onChange={(e) => setPreset(e.target.value as PresetValue)}>
              {PRESETS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </NativeSelect>
            {preset === "custom" ? (
              <>
                <Input
                  type="date"
                  aria-label="Dari tanggal"
                  className="h-9 w-40"
                  value={custom.from}
                  max={custom.to}
                  onChange={(e) => setCustom((current) => ({ ...current, from: e.target.value }))}
                />
                <Input
                  type="date"
                  aria-label="Sampai tanggal"
                  className="h-9 w-40"
                  value={custom.to}
                  min={custom.from}
                  max={today}
                  onChange={(e) => setCustom((current) => ({ ...current, to: e.target.value }))}
                />
              </>
            ) : null}
            {tenant.branches.length > 1 ? (
              <NativeSelect aria-label="Cabang" className="h-9 w-44" value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)}>
                <option value="all">Semua cabang</option>
                {tenant.branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </NativeSelect>
            ) : null}
          </>
        }
      />

      <AttentionPanel items={attention} />

      {summary.isError ? <ErrorState message={summary.error.message} onRetry={() => void summary.refetch()} /> : null}

      <div className={cn("grid grid-cols-2 gap-3", profitReady ? "lg:grid-cols-4" : "lg:grid-cols-3")}>
        {summary.isPending ? (
          <>
            <Skeleton className="col-span-2 h-[86px] lg:col-span-1" />
            <Skeleton className="h-[86px]" />
            <Skeleton className="h-[86px]" />
          </>
        ) : d ? (
          <>
            <Kpi className="col-span-2 lg:col-span-1" title="Omzet" value={formatRupiah(d.revenue)} icon={Banknote} />
            <Kpi
              title="Transaksi"
              value={number.format(d.transactions)}
              icon={Receipt}
              hint={d.transactions === 0 ? "Belum ada transaksi" : undefined}
            />
            <Kpi
              title="Rata-rata per transaksi"
              value={average === null ? "—" : formatRupiah(average)}
              icon={Calculator}
              hint={average === null ? "Belum ada transaksi" : undefined}
            />
            {profitReady ? (
              <Kpi
                className="col-span-2 lg:col-span-1"
                title="Laba kotor"
                value={formatRupiah(d.gross_profit)}
                icon={TrendingUp}
                hint={margin === null ? "Margin belum tersedia" : `Margin ${margin}%`}
              />
            ) : null}
          </>
        ) : null}
      </div>

      {cost.data && !cost.data.ready && !summary.isPending && d && !(d.transactions === 0 && cost.data.total === 0) ? (
        <p className="mt-2 text-xs text-muted-foreground">
          {cost.data.total === 0 ? (
            <>
              Laba kotor muncul setelah ada produk dengan harga modal.{" "}
              <Link href="/products" className="font-medium underline underline-offset-2">
                Tambah produk
              </Link>
              .
            </>
          ) : (
            <>
              Laba kotor belum ditampilkan karena {number.format(cost.data.missing)} dari {number.format(cost.data.total)} produk belum punya harga
              modal.{" "}
              <Link href="/products" className="font-medium underline underline-offset-2">
                Lengkapi harga modal
              </Link>
              .
            </>
          )}
        </p>
      ) : null}

      {d ? (
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <SalesTrendChart series={series} className="lg:col-span-2" />

          <Card>
            <CardHeader>
              <CardTitle>Produk terlaris</CardTitle>
            </CardHeader>
            <CardContent>
              {bestSellers.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">Belum ada produk terjual pada periode ini.</p>
              ) : (
                <ol className="space-y-2.5">
                  {bestSellers.map((product, index) => (
                    <li key={product.variant_id} className="flex items-center gap-3 text-sm">
                      <span className="w-5 text-xs font-semibold text-muted-foreground">{index + 1}</span>
                      <span className="min-w-0 flex-1 truncate">
                        {product.product_name}
                        {product.variant_name ? <span className="text-muted-foreground"> · {product.variant_name}</span> : null}
                      </span>
                      <span className="shrink-0 text-right text-xs text-muted-foreground">
                        {formatQty(product.quantity)}
                        <span className="block font-medium tabular-nums text-foreground">{formatRupiah(product.revenue)}</span>
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>

          {showBranches ? (
            <Card>
              <CardHeader>
                <CardTitle>Omzet per cabang</CardTitle>
              </CardHeader>
              <CardContent className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={d.branches} layout="vertical" margin={{ left: 4, right: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                    <XAxis type="number" tickFormatter={(value: number) => compact.format(value)} tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="name" width={96} tick={{ fontSize: 11, fill: "#334155" }} axisLine={false} tickLine={false} />
                    <Tooltip content={<BranchTooltip />} cursor={{ fill: "#f1f5f9" }} />
                    <Bar dataKey="revenue" name="Omzet" fill="#1F4BFF" radius={[0, 4, 4, 0]} maxBarSize={22} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          ) : null}

          {showCashiers ? (
            <Card>
              <CardHeader>
                <CardTitle>Penjualan per kasir</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-3 text-sm">
                  {d.cashiers.map((cashier) => (
                    <li key={cashier.cashier_id} className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{cashier.name}</p>
                        <p className="text-xs text-muted-foreground">Terakhir {formatDateTime(cashier.last_at, timeZone)}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-medium tabular-nums">{formatRupiah(cashier.revenue)}</p>
                        <p className="text-xs text-muted-foreground">{cashier.transactions} transaksi</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
