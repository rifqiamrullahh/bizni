"use client";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, Banknote, CreditCard, Receipt, ShoppingBag, TrendingUp } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState, PageHeader } from "@/components/ui/states";
import { Badge } from "@/components/ui/badge";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { formatQty, formatRupiah } from "@/lib/utils/money";
import { addDays, formatDateTime, formatShortDate, todayInTz } from "@/lib/utils/dates";
import { useTenant } from "@/features/tenants/tenant-context";
import { dashboardSummarySchema, type DashboardSummary } from "../types";

const PRESETS = [
  { value: "today", label: "Hari ini", days: 0 },
  { value: "7d", label: "7 hari", days: 6 },
  { value: "30d", label: "30 hari", days: 29 },
  { value: "custom", label: "Pilih tanggal", days: -1 },
] as const;

const compact = new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 1 });

function Kpi({ title, value, icon: Icon, hint }: { title: string; value: string; icon: typeof Banknote; hint?: string }) {
  return (
    <Card>
      <CardContent className="flex items-start justify-between gap-3 p-4">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</p>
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

function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border bg-card px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-medium">{label ? formatShortDate(label) : ""}</p>
      {payload.map((p) => (
        <p key={p.name} className="flex items-center gap-2">
          <span className="size-2 rounded-full" style={{ background: p.color }} />
          {p.name}: <b className="tabular-nums">{formatRupiah(p.value)}</b>
        </p>
      ))}
    </div>
  );
}

export function DashboardView() {
  const tenant = useTenant();
  const today = todayInTz();
  const [preset, setPreset] = useState<(typeof PRESETS)[number]["value"]>("7d");
  const [custom, setCustom] = useState({ from: addDays(today, -6), to: today });
  const [branch, setBranch] = useState<string>("all");

  const range = useMemo(() => {
    const p = PRESETS.find((x) => x.value === preset)!;
    return p.days >= 0 ? { from: addDays(today, -p.days), to: today } : custom;
  }, [preset, custom, today]);

  const query = useQuery({
    queryKey: ["dashboard", tenant.tenantId, range.from, range.to, branch],
    queryFn: async (): Promise<DashboardSummary> => {
      const { data, error } = await getSupabaseBrowserClient().rpc("dashboard_summary", {
        p_tenant: tenant.tenantId,
        p_from: range.from,
        p_to: range.to,
        p_branch: branch === "all" ? undefined : branch,
      });
      if (error) throw new Error(error.message);
      return dashboardSummarySchema.parse(data);
    },
  });

  const d = query.data;
  const margin = d && d.net_sales > 0 ? Math.round((d.gross_profit / d.net_sales) * 1000) / 10 : 0;

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description={`${formatShortDate(range.from)} – ${formatShortDate(range.to)}`}
        actions={
          <>
            <NativeSelect aria-label="Periode" className="h-9 w-36" value={preset} onChange={(e) => setPreset(e.target.value as typeof preset)}>
              {PRESETS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </NativeSelect>
            {preset === "custom" ? (
              <>
                <Input type="date" aria-label="Dari tanggal" className="h-9 w-40" value={custom.from} max={custom.to} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} />
                <Input type="date" aria-label="Sampai tanggal" className="h-9 w-40" value={custom.to} min={custom.from} max={today} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} />
              </>
            ) : null}
            <NativeSelect aria-label="Cabang" className="h-9 w-44" value={branch} onChange={(e) => setBranch(e.target.value)}>
              <option value="all">Semua cabang</option>
              {tenant.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </NativeSelect>
          </>
        }
      />

      {query.isError ? <ErrorState message={query.error.message} onRetry={() => void query.refetch()} /> : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        {query.isPending
          ? Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-24" />)
          : d
            ? [
                <Kpi key="r" title="Omzet" value={formatRupiah(d.revenue)} icon={Banknote} />,
                <Kpi key="t" title="Transaksi" value={d.transactions.toLocaleString("id-ID")} icon={Receipt} hint={d.transactions ? `Rata-rata ${formatRupiah(Math.round(d.revenue / d.transactions))}` : undefined} />,
                <Kpi key="g" title="Laba kotor" value={formatRupiah(d.gross_profit)} icon={TrendingUp} hint={`Margin ${margin}%`} />,
                <Kpi key="p" title="Pembelian" value={formatRupiah(d.purchases_total)} icon={ShoppingBag} />,
                <Kpi key="a" title="Piutang" value={formatRupiah(d.receivables_outstanding)} icon={CreditCard} hint={`${d.receivables_open} tagihan terbuka`} />,
                <Kpi key="s" title="Stok menipis" value={String(d.low_stock.length)} icon={AlertTriangle} />,
              ]
            : null}
      </div>

      {d ? (
        <div className="mt-4 grid gap-4 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <CardHeader>
              <CardTitle>Penjualan & laba kotor</CardTitle>
            </CardHeader>
            <CardContent className="h-72">
              {d.daily.length === 0 ? (
                <EmptyState title="Belum ada penjualan" description="Transaksi pada periode ini akan tampil di sini." className="h-full" />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={d.daily} margin={{ left: 4, right: 8, top: 8 }}>
                    <defs>
                      <linearGradient id="rev" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#059669" stopOpacity={0.25} />
                        <stop offset="100%" stopColor="#059669" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="day" tickFormatter={formatShortDate} tick={{ fontSize: 11, fill: "#64748b" }} tickLine={false} axisLine={false} />
                    <YAxis tickFormatter={(v: number) => compact.format(v)} tick={{ fontSize: 11, fill: "#64748b" }} tickLine={false} axisLine={false} width={44} />
                    <Tooltip content={<ChartTooltip />} />
                    <Area type="monotone" dataKey="revenue" name="Omzet" stroke="#059669" strokeWidth={2} fill="url(#rev)" />
                    <Area type="monotone" dataKey="profit" name="Laba kotor" stroke="#475569" strokeWidth={2} fill="transparent" />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Produk terlaris</CardTitle>
            </CardHeader>
            <CardContent>
              {d.top_products.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">Belum ada data</p>
              ) : (
                <ol className="space-y-2.5">
                  {d.top_products.map((p, i) => (
                    <li key={p.variant_id} className="flex items-center gap-3 text-sm">
                      <span className="w-5 text-xs font-semibold text-muted-foreground">{i + 1}</span>
                      <span className="min-w-0 flex-1 truncate">
                        {p.product_name}
                        {p.variant_name ? <span className="text-muted-foreground"> · {p.variant_name}</span> : null}
                      </span>
                      <span className="tabular-nums text-muted-foreground">{formatQty(p.quantity)}</span>
                      <span className="w-24 text-right font-medium tabular-nums">{formatRupiah(p.revenue)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Perbandingan cabang</CardTitle>
            </CardHeader>
            <CardContent className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={d.branches} layout="vertical" margin={{ left: 8, right: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis type="number" tickFormatter={(v: number) => compact.format(v)} tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="name" width={90} tick={{ fontSize: 11, fill: "#334155" }} axisLine={false} tickLine={false} />
                  <Tooltip formatter={(v) => formatRupiah(Number(v))} cursor={{ fill: "#f1f5f9" }} />
                  <Bar dataKey="revenue" name="Omzet" fill="#059669" radius={[0, 4, 4, 0]} maxBarSize={22} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Aktivitas kasir</CardTitle>
            </CardHeader>
            <CardContent>
              {d.cashiers.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">Belum ada aktivitas</p>
              ) : (
                <ul className="space-y-3 text-sm">
                  {d.cashiers.map((c) => (
                    <li key={c.cashier_id} className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{c.name}</p>
                        <p className="text-xs text-muted-foreground">Terakhir {formatDateTime(c.last_at)}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-medium tabular-nums">{formatRupiah(c.revenue)}</p>
                        <p className="text-xs text-muted-foreground">{c.transactions} transaksi</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Stok menipis</CardTitle>
            </CardHeader>
            <CardContent>
              {d.low_stock.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">Semua stok aman</p>
              ) : (
                <ul className="space-y-2.5 text-sm">
                  {d.low_stock.map((s) => (
                    <li key={`${s.variant_id}-${s.warehouse_name}`} className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate">
                        {s.product_name}
                        {s.variant_name ? ` · ${s.variant_name}` : ""}
                        <span className="block text-xs text-muted-foreground">{s.warehouse_name}</span>
                      </span>
                      <Badge variant={s.quantity <= 0 ? "destructive" : "warning"}>
                        {formatQty(s.quantity)} / min {formatQty(s.min_stock)}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
