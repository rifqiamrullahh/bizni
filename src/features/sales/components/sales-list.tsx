"use client";
import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CloudOff, Receipt, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState, PageHeader } from "@/components/ui/states";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { formatRupiah } from "@/lib/utils/money";
import { addDays, formatDateTime, todayInTz } from "@/lib/utils/dates";
import { useTenant } from "@/features/tenants/tenant-context";

const PAGE = 30;
const STATUS_LABEL = { completed: "Selesai", voided: "Dibatalkan", partially_returned: "Retur sebagian", returned: "Diretur" } as const;
const PAY_LABEL = { paid: "Lunas", partial: "Sebagian", unpaid: "Tempo" } as const;

export function SalesList() {
  const tenant = useTenant();
  const today = todayInTz();
  const [from, setFrom] = useState(addDays(today, -6));
  const [to, setTo] = useState(today);
  const [branch, setBranch] = useState(tenant.activeBranchId ?? "");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);

  const query = useQuery({
    queryKey: ["sales", tenant.tenantId, from, to, branch, status, search, page],
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const startIso = new Date(`${from}T00:00:00+07:00`).toISOString();
      const endIso = new Date(`${addDays(to, 1)}T00:00:00+07:00`).toISOString();
      let q = getSupabaseBrowserClient()
        .from("sales")
        .select("id, invoice_number, created_at, grand_total, status, payment_status, source, needs_review, customers(name), branches(name)", { count: "exact" })
        .eq("tenant_id", tenant.tenantId)
        .gte("created_at", startIso)
        .lt("created_at", endIso)
        .order("created_at", { ascending: false })
        .range(page * PAGE, page * PAGE + PAGE - 1);
      if (branch) q = q.eq("branch_id", branch);
      if (status === "review") q = q.eq("needs_review", true);
      else if (status) q = q.eq("status", status as keyof typeof STATUS_LABEL);
      const term = search.trim().replace(/[%,()]/g, "");
      if (term) q = q.ilike("invoice_number", `%${term}%`);
      const { data, error, count } = await q;
      if (error) throw new Error(error.message);
      return { rows: data ?? [], total: count ?? 0 };
    },
  });

  const pages = Math.max(1, Math.ceil((query.data?.total ?? 0) / PAGE));

  return (
    <div>
      <PageHeader title="Riwayat penjualan" description={`${query.data?.total ?? 0} transaksi`} />
      <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-[1fr_150px_150px_180px_170px]">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input className="pl-9" placeholder="Cari nomor nota" value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} />
        </div>
        <Input type="date" aria-label="Dari" value={from} max={to} onChange={(e) => { setFrom(e.target.value); setPage(0); }} />
        <Input type="date" aria-label="Sampai" value={to} min={from} onChange={(e) => { setTo(e.target.value); setPage(0); }} />
        <NativeSelect aria-label="Cabang" value={branch} onChange={(e) => { setBranch(e.target.value); setPage(0); }}>
          <option value="">Semua cabang</option>
          {tenant.branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }}>
          <option value="">Semua status</option>
          <option value="completed">Selesai</option>
          <option value="voided">Dibatalkan</option>
          <option value="review">Perlu ditinjau</option>
        </NativeSelect>
      </div>
      {query.isError ? <ErrorState message={query.error.message} onRetry={() => void query.refetch()} /> : null}
      {query.isPending ? (
        <div className="space-y-2">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-12" />)}</div>
      ) : query.data && query.data.rows.length === 0 ? (
        <EmptyState icon={Receipt} title="Belum ada transaksi" description="Transaksi pada periode dan filter ini akan tampil di sini." />
      ) : query.data ? (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>No. nota</TableHead>
                <TableHead className="hidden sm:table-cell">Waktu</TableHead>
                <TableHead className="hidden md:table-cell">Pelanggan</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {query.data.rows.map((s) => (
                <TableRow key={s.id}>
                  <TableCell>
                    <Link href={`/sales/${s.id}`} className="font-mono text-xs font-medium hover:text-primary sm:text-sm">
                      {s.invoice_number}
                    </Link>
                    <div className="mt-0.5 flex gap-1 text-xs text-muted-foreground sm:hidden">{formatDateTime(s.created_at)}</div>
                  </TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground sm:table-cell">
                    {formatDateTime(s.created_at)}
                    {tenant.branches.length > 1 ? <div className="text-xs">{s.branches?.name}</div> : null}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{s.customers?.name ?? <span className="text-muted-foreground">Umum</span>}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{formatRupiah(s.grand_total)}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      <Badge variant={s.status === "voided" ? "destructive" : "success"}>{STATUS_LABEL[s.status]}</Badge>
                      {s.payment_status !== "paid" ? <Badge variant="warning">{PAY_LABEL[s.payment_status]}</Badge> : null}
                      {s.source === "offline" ? <Badge variant="secondary"><CloudOff className="size-3" /> offline</Badge> : null}
                      {s.needs_review ? <Badge variant="warning"><AlertTriangle className="size-3" /> tinjau</Badge> : null}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="flex items-center justify-between border-t px-3 py-2 text-sm">
            <span className="text-muted-foreground">Halaman {page + 1} dari {pages}</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Sebelumnya</Button>
              <Button variant="outline" size="sm" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>Berikutnya</Button>
            </div>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
