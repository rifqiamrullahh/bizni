"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRightLeft, Plus, Send, PackageCheck } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { EmptyState, ErrorState, PageHeader } from "@/components/ui/states";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiFetch } from "@/lib/api/client";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { formatQty } from "@/lib/utils/money";
import { formatDateTime } from "@/lib/utils/dates";
import { useTenant } from "@/features/tenants/tenant-context";

type Warehouse = { id: string; branch_id: string; code: string; name: string; is_default: boolean };
type Catalog = { variant_id: string; product_name: string; variant_name: string | null; sku: string | null };
type Transfer = {
  id: string; code: string; status: string; from_branch_id: string; to_branch_id: string;
  from_warehouse_id: string; to_warehouse_id: string; created_at: string; note: string | null;
};
type TransferItem = { variant_id: string; quantity: number; received_quantity: number | null };

export function StockTransferView() {
  const tenant = useTenant();
  const qc = useQueryClient();
  const branchId = tenant.activeBranchId;
  const canManage = tenant.can("inventory.manage");
  const [toBranchId, setToBranchId] = useState("");
  const [lines, setLines] = useState<{ variantId: string; quantity: string }[]>([{ variantId: "", quantity: "1" }]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [received, setReceived] = useState<Record<string, string>>({});
  const supabase = getSupabaseBrowserClient();

  const warehouses = useQuery({
    queryKey: ["transfer-warehouses", tenant.tenantId],
    queryFn: async (): Promise<Warehouse[]> => {
      const { data, error } = await supabase.from("warehouses")
        .select("id, branch_id, code, name, is_default")
        .eq("tenant_id", tenant.tenantId).eq("status", "active").order("name");
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
  const catalog = useQuery({
    queryKey: ["transfer-catalog", tenant.tenantId],
    queryFn: async (): Promise<Catalog[]> => {
      const { data, error } = await supabase.from("v_pos_catalog")
        .select("variant_id, product_name, variant_name, sku")
        .eq("tenant_id", tenant.tenantId).order("product_name").limit(5000);
      if (error) throw new Error(error.message);
      return (data ?? []) as Catalog[];
    },
  });
  const docs = useQuery({
    queryKey: ["stock-transfers", tenant.tenantId],
    queryFn: async (): Promise<Transfer[]> => {
      const { data, error } = await supabase.from("stock_transfers")
        .select("id, code, status, from_branch_id, to_branch_id, from_warehouse_id, to_warehouse_id, created_at, note")
        .eq("tenant_id", tenant.tenantId).order("created_at", { ascending: false }).limit(100);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
  const selected = docs.data?.find((d) => d.id === selectedId) ?? null;
  const items = useQuery({
    queryKey: ["stock-transfer-items", tenant.tenantId, selectedId],
    enabled: Boolean(selectedId),
    queryFn: async (): Promise<TransferItem[]> => {
      const { data, error } = await supabase.from("stock_transfer_items")
        .select("variant_id, quantity, received_quantity")
        .eq("tenant_id", tenant.tenantId).eq("transfer_id", selectedId!);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });

  const warehouseByBranch = useMemo(() => new Map(
    (warehouses.data ?? []).filter((w) => w.is_default).map((w) => [w.branch_id, w]),
  ), [warehouses.data]);
  const catalogById = useMemo(() => new Map((catalog.data ?? []).map((v) => [v.variant_id, v])), [catalog.data]);
  const create = useMutation({
    mutationFn: () => apiFetch<{ id: string; code: string }>("/api/inventory/transfers", {
      method: "POST",
      json: {
        fromBranchId: branchId,
        fromWarehouseId: warehouseByBranch.get(branchId!)?.id,
        toBranchId,
        toWarehouseId: warehouseByBranch.get(toBranchId)?.id,
        items: lines.map((line) => ({ variantId: line.variantId, quantity: Number(line.quantity) })),
      },
    }),
    onSuccess: async (result) => {
      toast.success(`Transfer ${result.code} dibuat`);
      setSelectedId(result.id);
      setLines([{ variantId: "", quantity: "1" }]);
      await qc.invalidateQueries({ queryKey: ["stock-transfers", tenant.tenantId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const send = useMutation({
    mutationFn: () => apiFetch<{ movementsCreated: number }>(`/api/inventory/transfers/${selectedId}/send`, { method: "POST" }),
    onSuccess: async () => {
      toast.success("Barang dicatat keluar dan sedang dalam perjalanan");
      await qc.invalidateQueries({ queryKey: ["stock-transfers", tenant.tenantId] });
      await qc.invalidateQueries({ queryKey: ["inventory", tenant.tenantId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const receive = useMutation({
    mutationFn: () => apiFetch<{ received_items: number; completed: boolean }>(`/api/inventory/transfers/${selectedId}/receive`, {
      method: "POST",
      json: { received: (items.data ?? []).map((item) => ({
        variantId: item.variant_id,
        receivedQuantity: Number(received[item.variant_id] ?? item.received_quantity ?? 0),
      })) },
    }),
    onSuccess: async (result) => {
      toast.success(result.completed ? "Transfer sudah diterima seluruhnya" : "Penerimaan parsial tersimpan");
      setReceived({});
      await qc.invalidateQueries({ queryKey: ["stock-transfers", tenant.tenantId] });
      await qc.invalidateQueries({ queryKey: ["stock-transfer-items", tenant.tenantId, selectedId] });
      await qc.invalidateQueries({ queryKey: ["inventory", tenant.tenantId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!branchId) return <EmptyState title="Pilih cabang" description="Pilih cabang aktif sebelum mengelola transfer stok." />;
  const sourceWarehouse = warehouseByBranch.get(branchId);
  const destinationWarehouse = warehouseByBranch.get(toBranchId);
  const canCreate = canManage && Boolean(sourceWarehouse && destinationWarehouse && toBranchId && toBranchId !== branchId)
    && lines.length > 0 && lines.every((l) => l.variantId && Number(l.quantity) > 0 && Number.isFinite(Number(l.quantity)));
  const sourceName = tenant.branches.find((b) => b.id === selected?.from_branch_id)?.name ?? "Cabang asal";
  const destinationName = tenant.branches.find((b) => b.id === selected?.to_branch_id)?.name ?? "Cabang tujuan";

  return (
    <div className="space-y-5">
      <div><Button asChild variant="ghost" size="sm"><Link href="/inventory"><ArrowLeft className="mr-1 size-4" /> Kembali ke stok</Link></Button></div>
      <PageHeader title="Transfer stok" description="Kirim barang antar gudang/cabang. Stok asal berkurang saat dikirim; stok tujuan bertambah sesuai penerimaan." />
      {canManage ? <Card className="space-y-4 p-4">
        <h2 className="font-semibold">Buat transfer dari {tenant.activeBranch?.name ?? "cabang aktif"}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Gudang asal"><Input value={sourceWarehouse?.name ?? "Gudang default tidak tersedia"} disabled /></Field>
          <Field label="Cabang tujuan">
            <NativeSelect value={toBranchId} onChange={(e) => setToBranchId(e.target.value)}>
              <option value="">Pilih cabang tujuan</option>
              {tenant.branches.filter((b) => b.id !== branchId).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Gudang tujuan"><Input value={destinationWarehouse?.name ?? "Pilih cabang tujuan"} disabled /></Field>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">Barang yang ditransfer</p>
          {lines.map((line, index) => <div key={index} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_130px_auto]">
            <NativeSelect value={line.variantId} onChange={(e) => setLines((prev) => prev.map((v, i) => i === index ? { ...v, variantId: e.target.value } : v))}>
              <option value="">Pilih produk / SKU</option>
              {(catalog.data ?? []).map((v) => <option key={v.variant_id} value={v.variant_id}>{v.product_name}{v.variant_name ? ` - ${v.variant_name}` : ""} · {v.sku ?? "-"}</option>)}
            </NativeSelect>
            <Input type="number" min="0.001" max="1000000" step="0.001" value={line.quantity}
              onChange={(e) => setLines((prev) => prev.map((v, i) => i === index ? { ...v, quantity: e.target.value } : v))} />
            <Button variant="ghost" size="icon" disabled={lines.length === 1} onClick={() => setLines((prev) => prev.filter((_, i) => i !== index))} aria-label="Hapus baris">×</Button>
          </div>)}
          <Button variant="outline" size="sm" onClick={() => setLines((prev) => [...prev, { variantId: "", quantity: "1" }])}><Plus className="mr-2 size-4" /> Tambah barang</Button>
        </div>
        <Button loading={create.isPending} disabled={!canCreate || create.isPending} onClick={() => create.mutate()}><ArrowRightLeft className="mr-2 size-4" /> Buat dokumen transfer</Button>
      </Card> : null}

      {docs.isError ? <ErrorState message={docs.error.message} onRetry={() => void docs.refetch()} /> : null}
      <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
        <Card className="p-3">
          <h2 className="mb-2 font-semibold">Daftar transfer</h2>
          <div className="space-y-1">
            {(docs.data ?? []).map((doc) => (
              <button key={doc.id} type="button" onClick={() => { setSelectedId(doc.id); setReceived({}); }}
                className={`w-full rounded-md border p-3 text-left text-sm hover:bg-secondary ${selectedId === doc.id ? "border-primary bg-secondary" : "border-transparent"}`}>
                <span className="flex items-center justify-between gap-2 font-medium">{doc.code}<Badge variant={doc.status === "received" ? "success" : doc.status === "in_transit" ? "warning" : "secondary"}>{doc.status}</Badge></span>
                <span className="mt-1 block text-xs text-muted-foreground">{formatDateTime(doc.created_at)}</span>
              </button>
            ))}
            {docs.data?.length === 0 ? <p className="py-5 text-center text-sm text-muted-foreground">Belum ada transfer.</p> : null}
          </div>
        </Card>
        <Card className="min-w-0 p-3">
          {!selected ? <EmptyState icon={ArrowRightLeft} title="Pilih dokumen transfer" description="Pilih transfer dari daftar untuk mengirim atau menerima barang." /> : <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div><h2 className="font-semibold">{selected.code}</h2><p className="text-xs text-muted-foreground">{sourceName} → {destinationName}</p></div>
              <Badge variant={selected.status === "received" ? "success" : selected.status === "in_transit" ? "warning" : "secondary"}>{selected.status}</Badge>
            </div>
            {items.isError ? <ErrorState message={items.error.message} onRetry={() => void items.refetch()} /> : null}
            <Table>
              <TableHeader><TableRow><TableHead>Produk</TableHead><TableHead className="text-right">Dikirim</TableHead><TableHead className="text-right">Diterima</TableHead></TableRow></TableHeader>
              <TableBody>
                {(items.data ?? []).map((item) => {
                  const product = catalogById.get(item.variant_id);
                  const currentReceived = item.received_quantity ?? 0;
                  return <TableRow key={item.variant_id}>
                    <TableCell><p className="font-medium">{product?.product_name ?? "Produk"}</p><p className="text-xs text-muted-foreground">{[product?.variant_name, product?.sku].filter(Boolean).join(" · ")}</p></TableCell>
                    <TableCell className="text-right tabular-nums">{formatQty(item.quantity)}</TableCell>
                    <TableCell className="text-right">{selected.status === "in_transit" && canManage && selected.to_branch_id === branchId
                      ? <Input type="number" min={currentReceived} max={item.quantity} step="0.001" className="h-9 w-28 text-right" value={received[item.variant_id] ?? String(currentReceived)} onChange={(e) => setReceived((prev) => ({ ...prev, [item.variant_id]: e.target.value }))} />
                      : formatQty(currentReceived)}</TableCell>
                  </TableRow>;
                })}
              </TableBody>
            </Table>
            {canManage && selected.status === "draft" && selected.from_branch_id === branchId ? <div className="mt-3 flex justify-end"><Button loading={send.isPending} onClick={() => send.mutate()}><Send className="mr-2 size-4" /> Kirim barang</Button></div> : null}
            {canManage && selected.status === "in_transit" && selected.to_branch_id === branchId ? <div className="mt-3 flex justify-end"><Button loading={receive.isPending} disabled={receive.isPending || !items.data?.length} onClick={() => receive.mutate()}><PackageCheck className="mr-2 size-4" /> Simpan penerimaan</Button></div> : null}
          </>}
        </Card>
      </div>
    </div>
  );
}
