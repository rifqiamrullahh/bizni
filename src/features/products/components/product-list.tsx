"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download, FileUp, MoreHorizontal, Package, Pencil, Plus, Printer, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input, NativeSelect } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState, PageHeader } from "@/components/ui/states";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiFetch, downloadFile } from "@/lib/api/client";
import { formatQty, formatRupiah } from "@/lib/utils/money";
import { useTenant } from "@/features/tenants/tenant-context";
import { useCategories, useProducts, type ProductListRow } from "../queries";
import { CatalogNav } from "./catalog-nav";

const PAGE_SIZE = 25;

interface ImportReport {
  created: number;
  updated: number;
  errors: { row: number; message: string }[];
  totalErrors: number;
}

export function ProductList() {
  const tenant = useTenant();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const [toDelete, setToDelete] = useState<ProductListRow | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const canManage = tenant.can("products.manage");

  const categories = useCategories(tenant.tenantId);
  const products = useProducts({ tenantId: tenant.tenantId, branchId: tenant.activeBranchId, search, categoryId, status, page, pageSize: PAGE_SIZE });

  const remove = useMutation({
    mutationFn: (id: string) => apiFetch<{ id: string }>(`/api/products/${id}`, { method: "DELETE", tenantId: tenant.tenantId }),
    onSuccess: () => {
      toast.success("Produk dihapus");
      setToDelete(null);
      void queryClient.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const importFile = useMutation({
    mutationFn: async (file: File) => {
      const body = new FormData();
      body.set("file", file);
      return apiFetch<ImportReport>("/api/products/import", { method: "POST", body });
    },
    onSuccess: (r) => {
      setReport(r);
      void queryClient.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const total = products.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div>
      <CatalogNav />
      <PageHeader
        title="Produk"
        description={`${total.toLocaleString("id-ID")} produk`}
        actions={
          <>
            <Button variant="outline" onClick={() => void downloadFile("/api/products/export", "produk.xlsx").catch((e: Error) => toast.error(e.message))}>
              <Download /> Ekspor Excel
            </Button>
            {canManage ? (
              <>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) importFile.mutate(f);
                    e.target.value = "";
                  }}
                />
                <Button variant="outline" onClick={() => fileRef.current?.click()} loading={importFile.isPending}>
                  <FileUp /> Impor Excel
                </Button>
                <Button variant="outline" asChild>
                  <Link href="/products/labels">
                    <Printer /> Cetak label
                  </Link>
                </Button>
                <Button asChild>
                  <Link href="/products/new">
                    <Plus /> Tambah produk
                  </Link>
                </Button>
              </>
            ) : null}
          </>
        }
      />

      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_200px_160px]">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            placeholder="Cari nama produk…"
            className="pl-9"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
          />
        </div>
        <NativeSelect aria-label="Kategori" value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setPage(0); }}>
          <option value="">Semua kategori</option>
          {(categories.data ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }}>
          <option value="">Semua status</option>
          <option value="active">Aktif</option>
          <option value="inactive">Nonaktif</option>
        </NativeSelect>
      </div>

      {products.isError ? <ErrorState message={products.error.message} onRetry={() => void products.refetch()} /> : null}

      {products.isPending ? (
        <div className="space-y-2">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-14" />
          ))}
        </div>
      ) : products.data && products.data.rows.length === 0 ? (
        <EmptyState
          icon={Package}
          title="Belum ada produk"
          description="Tambahkan produk satu per satu atau impor dari file Excel."
          action={
            canManage ? (
              <Button asChild>
                <Link href="/products/new">
                  <Plus /> Tambah produk
                </Link>
              </Button>
            ) : undefined
          }
        />
      ) : products.data ? (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Produk</TableHead>
                <TableHead className="hidden md:table-cell">SKU / Barcode</TableHead>
                <TableHead className="text-right">Harga jual</TableHead>
                <TableHead className="text-right">Stok cabang</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {products.data.rows.map((p) => {
                const prices = p.variants.map((v) => v.sellPrice);
                const min = Math.min(...prices);
                const max = Math.max(...prices);
                const stock = p.variants.reduce((s, v) => s + v.stock, 0);
                const low = p.variants.some((v) => v.minStock > 0 && v.stock <= v.minStock);
                return (
                  <TableRow key={p.id}>
                    <TableCell>
                      <Link href={`/products/${p.id}`} className="font-medium hover:text-primary">
                        {p.name}
                      </Link>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        {p.categoryName ? <span>{p.categoryName}</span> : null}
                        {p.variants.length > 1 ? <Badge variant="secondary">{p.variants.length} varian</Badge> : null}
                        {p.status === "inactive" ? <Badge variant="outline">Nonaktif</Badge> : null}
                      </div>
                    </TableCell>
                    <TableCell className="hidden font-mono text-xs text-muted-foreground md:table-cell">
                      {p.variants[0]?.sku}
                      {p.variants[0]?.barcode ? <div>{p.variants[0].barcode}</div> : null}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{min === max ? formatRupiah(min) : `${formatRupiah(min)} – ${formatRupiah(max)}`}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      <Badge variant={stock <= 0 ? "destructive" : low ? "warning" : "secondary"}>{formatQty(stock)}</Badge>
                    </TableCell>
                    <TableCell>
                      {canManage ? (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon-sm" aria-label={`Aksi ${p.name}`}>
                              <MoreHorizontal />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem asChild>
                              <Link href={`/products/${p.id}`}>
                                <Pencil /> Edit
                              </Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem asChild>
                              <Link href={`/products/labels?product=${p.id}`}>
                                <Printer /> Cetak barcode
                              </Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem className="text-destructive" onSelect={() => setToDelete(p)}>
                              <Trash2 /> Hapus
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <div className="flex items-center justify-between border-t px-3 py-2 text-sm">
            <span className="text-muted-foreground">
              Halaman {page + 1} dari {pages}
            </span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                Sebelumnya
              </Button>
              <Button variant="outline" size="sm" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>
                Berikutnya
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      <Dialog open={toDelete !== null} onOpenChange={(o) => !o && setToDelete(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Hapus produk?</DialogTitle>
            <DialogDescription>
              &ldquo;{toDelete?.name}&rdquo; akan disembunyikan dari kasir dan daftar produk. Riwayat transaksi & stok tetap tersimpan.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setToDelete(null)}>
              Batal
            </Button>
            <Button variant="destructive" loading={remove.isPending} onClick={() => toDelete && remove.mutate(toDelete.id)}>
              Hapus
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={report !== null} onOpenChange={(o) => !o && setReport(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Hasil impor</DialogTitle>
            <DialogDescription>
              {report?.created ?? 0} produk baru, {report?.updated ?? 0} diperbarui, {report?.totalErrors ?? 0} baris gagal.
            </DialogDescription>
          </DialogHeader>
          {report && report.errors.length > 0 ? (
            <ul className="max-h-64 space-y-1 overflow-y-auto rounded-md bg-red-50 p-3 text-sm text-red-800">
              {report.errors.map((e) => (
                <li key={`${e.row}-${e.message}`}>
                  Baris {e.row}: {e.message}
                </li>
              ))}
            </ul>
          ) : null}
          <DialogFooter>
            <Button onClick={() => setReport(null)}>Tutup</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
