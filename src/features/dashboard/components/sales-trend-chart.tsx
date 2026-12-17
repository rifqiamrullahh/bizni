"use client";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { formatRupiah } from "@/lib/utils/money";
import { formatShortDate } from "@/lib/utils/dates";
import { hasAnySale, type DailyPoint } from "../summary";

const compact = new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 1 });

function ChartTooltip({ active, payload }: { active?: boolean; payload?: { payload?: DailyPoint }[] }) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return (
    <div className="rounded-lg border bg-card px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-medium">{formatShortDate(point.day)}</p>
      <p className="flex items-center gap-2">
        <span className="size-2 rounded-full bg-emerald-600" />
        Omzet: <b className="tabular-nums">{formatRupiah(point.revenue)}</b>
      </p>
      <p className="text-muted-foreground">{point.transactions} transaksi</p>
    </div>
  );
}

/** Fixed seven-day trend, independent from the period chosen for the KPIs. */
export function SalesTrendChart({ series, className }: { series: readonly DailyPoint[]; className?: string }) {
  const total = series.reduce((sum, point) => sum + point.revenue, 0);

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>Penjualan 7 hari terakhir</CardTitle>
        {total > 0 ? <CardDescription>Total {formatRupiah(total)}</CardDescription> : null}
      </CardHeader>
      <CardContent className="h-52 sm:h-64">
        {!hasAnySale(series) ? (
          <EmptyState title="Belum ada penjualan" description="Transaksi tujuh hari terakhir akan tampil di sini." className="h-full" />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={[...series]} margin={{ left: 0, right: 12, top: 8 }}>
              <defs>
                <linearGradient id="dashboard-revenue" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#1F4BFF" stopOpacity={0.25} />
                  <stop offset="100%" stopColor="#1F4BFF" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="day"
                tickFormatter={formatShortDate}
                tick={{ fontSize: 11, fill: "#64748b" }}
                tickLine={false}
                axisLine={false}
                interval={0}
                padding={{ left: 8, right: 8 }}
              />
              <YAxis tickFormatter={(value: number) => compact.format(value)} tick={{ fontSize: 11, fill: "#64748b" }} tickLine={false} axisLine={false} width={44} />
              <Tooltip content={<ChartTooltip />} />
              <Area type="monotone" dataKey="revenue" name="Omzet" stroke="#1F4BFF" strokeWidth={2} fill="url(#dashboard-revenue)" dot={{ r: 2, strokeWidth: 0, fill: "#1F4BFF" }} activeDot={{ r: 4 }} />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}
