"use client";

import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, Wallet, RotateCcw, PackageCheck } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { EmptyState, ErrorState, PageHeader } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api/client";
import { useTenant } from "@/features/tenants/tenant-context";

type OptionData = {
  suppliers: { id: string; name: string; phone: string | null }[];
  warehouses: { id: string; name: string; code: string; is_default: boolean }[];
  variants: { id: string; sku: string; name: string; costPrice: number }[];
  paymentMethods: { id: string; name: string; type: string }[];
};
type PurchaseItem = { id: string; variant_id: string; quantity: number; received_quantity: number; unit_cost: number; line_total: number };
type Purchase = {
  id: string; po_number: string; status: string; order_date: string; due_date: string | null;
  grand_total: number; paid_amount: number; returned_amount: number; supplier_credit_amount: number; balance: number; supplier_id: string;
  suppliers: { name: string } | { name: string }[] | null;
  purchase_items: PurchaseItem[];
};
type Line = { variantId: string; quantity: string; unitCost: string };
const rupiah = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
const supplierName = (value: Purchase["suppliers"]) => Array.isArray(value) ? value[0]?.name ?? "Supplier" : value?.name ?? "Supplier";

export function PurchasingView() {
  const tenant = useTenant();
  const qc = useQueryClient();
  const branchId = tenant.activeBranchId;
  const canManage = tenant.can("purchases.manage");
  const [supplierId, setSupplierId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [lines, setLines] = useState<Line[]>([{ variantId: "", quantity: "1", unitCost: "0" }]);
  const [note, setNote] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [newSupplier, setNewSupplier] = useState("");
  const [receiveQty, setReceiveQty] = useState<Record<string, string>>({});
  const [payAmounts, setPayAmounts] = useState<Record<string, string>>({});
  const [payMethods, setPayMethods] = useState<Record<string, string>>({});
  const [returnQty, setReturnQty] = useState<Record<string, string>>({});
  const [returnReason, setReturnReason] = useState<Record<string, string>>({});
  const txKeys = useRef(new Map<string, string>());
  const txKey = (key: string) => { const current = txKeys.current.get(key); if (current) return current; const next = crypto.randomUUID(); txKeys.current.set(key, next); return next; };

  const options = useQuery({
    queryKey: ["purchase-options", tenant.tenantId, branchId],
    enabled: Boolean(branchId),
    queryFn: () => apiFetch<OptionData>(`/api/purchases/options?branchId=${branchId}`),
  });
  const purchases = useQuery({
    queryKey: ["purchases", tenant.tenantId, branchId],
    enabled: Boolean(branchId),
    queryFn: () => apiFetch<Purchase[]>(`/api/purchases?branchId=${branchId}`),
  });
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["purchases", tenant.tenantId, branchId] });
    void qc.invalidateQueries({ queryKey: ["purchase-options", tenant.tenantId, branchId] });
  };

  const create = useMutation({
    mutationFn: () => apiFetch<{ purchase_id: string; po_number: string }>("/api/purchases", {
      method: "POST", json: {
        clientTxId: txKey("create"), supplierId, branchId, warehouseId: selectedWarehouse,
        dueDate: dueDate || null, note,
        items: lines.map((line) => ({ variantId: line.variantId, quantity: Number(line.quantity), unitCost: Number(line.unitCost) })),
      },
    }),
    onSuccess: (result) => { txKeys.current.delete("create"); toast.success(`Pesanan ${result.po_number} dibuat`); setLines([{ variantId: "", quantity: "1", unitCost: "0" }]); setNote(""); setDueDate(""); invalidate(); },
    onError: (error: Error) => toast.error(error.message),
  });
  const addSupplier = useMutation({
    mutationFn: () => apiFetch<{ id: string; name: string }>("/api/purchases/suppliers", { method: "POST", json: { name: newSupplier } }),
    onSuccess: (result) => { toast.success("Supplier ditambahkan"); setSupplierId(result.id); setNewSupplier(""); invalidate(); },
    onError: (error: Error) => toast.error(error.message),
  });
  const receive = useMutation({
    mutationFn: ({ purchase, item, quantity }: { purchase: Purchase; item: PurchaseItem; quantity: number }) =>
      apiFetch(`/api/purchases/${purchase.id}/receive`, { method: "POST", json: { clientTxId: txKey(`receive:${purchase.id}:${item.id}`), items: [{ purchaseItemId: item.id, quantity }], note: "Penerimaan melalui aplikasi" } }),
    onSuccess: (_result, variables) => { txKeys.current.delete(`receive:${variables.purchase.id}:${variables.item.id}`); toast.success("Penerimaan barang dicatat dan stok diperbarui"); invalidate(); },
    onError: (error: Error) => toast.error(error.message),
  });
  const pay = useMutation({
    mutationFn: ({ purchase }: { purchase: Purchase }) => apiFetch(`/api/purchases/${purchase.id}/payments`, {
      method: "POST", json: { clientTxId: txKey(`pay:${purchase.id}`), paymentMethodId: payMethods[purchase.id], amount: Number(payAmounts[purchase.id]), reference: null },
    }),
    onSuccess: (_result, variables) => { txKeys.current.delete(`pay:${variables.purchase.id}`); toast.success("Pembayaran supplier dicatat"); invalidate(); },
    onError: (error: Error) => toast.error(error.message),
  });
  const returnGoods = useMutation({
    mutationFn: ({ purchase, item }: { purchase: Purchase; item: PurchaseItem }) =>
      apiFetch(`/api/purchases/${purchase.id}/returns`, { method: "POST", json: { clientTxId: txKey(`return:${purchase.id}:${item.id}`), reason: returnReason[item.id] ?? "", items: [{ purchaseItemId: item.id, quantity: Number(returnQty[item.id]) }] } }),
    onSuccess: (_result, variables) => {
      txKeys.current.delete(`return:${variables.purchase.id}:${variables.item.id}`);
      toast.success("Retur supplier dicatat dan stok dikurangi");
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const total = useMemo(() => lines.reduce((sum, line) => sum + Math.round(Number(line.quantity || 0) * Number(line.unitCost || 0)), 0), [lines]);
  const selectedWarehouse = warehouseId || options.data?.warehouses.find((w) => w.is_default)?.id || "";
  const variantOptions = options.data?.variants ?? [];

  return (
    <div className="space-y-5">
      <PageHeader title="Pembelian" description="Pesanan supplier, penerimaan barang, pembayaran, dan retur pembelian." />
      {options.isError ? <ErrorState message={options.error.message} onRetry={() => void options.refetch()} /> : null}
      {canManage && options.data ? (
        <Card className="space-y-4 p-4">
          <div className="flex items-center justify-between gap-2"><h2 className="font-semibold">Buat pesanan pembelian</h2><Badge variant="secondary">Otomatis masuk status dipesan</Badge></div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input placeholder="Tambah supplier baru" value={newSupplier} onChange={(e) => setNewSupplier(e.target.value)} />
            <Button variant="outline" disabled={!newSupplier.trim() || addSupplier.isPending} onClick={() => addSupplier.mutate()}><Plus className="size-4" /> Tambah supplier</Button>
          </div>
          {options.data.suppliers.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Supplier"><NativeSelect value={supplierId} onChange={(e) => setSupplierId(e.target.value)}><option value="">Pilih supplier</option>{options.data.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</NativeSelect></Field>
              <Field label="Gudang penerimaan"><NativeSelect value={selectedWarehouse} onChange={(e) => setWarehouseId(e.target.value)}>{options.data.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}{w.is_default ? " (Utama)" : ""}</option>)}</NativeSelect></Field>
            </div>
          ) : <p className="text-sm text-muted-foreground">Tambahkan supplier terlebih dahulu untuk membuat pesanan.</p>}
          {options.data.suppliers.length > 0 && (
            <>
              <div className="space-y-3">
                {lines.map((line, index) => (
                  <div key={index} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[minmax(0,2fr)_1fr_1fr_auto]">
                    <Field label="Produk / varian"><NativeSelect value={line.variantId} onChange={(e) => {
                      const variant = variantOptions.find((v) => v.id === e.target.value);
                      setLines((old) => old.map((v, i) => i === index ? { ...v, variantId: e.target.value, unitCost: String(variant?.costPrice ?? 0) } : v));
                    }}><option value="">Pilih produk</option>{variantOptions.map((v) => <option key={v.id} value={v.id}>{v.name} · {v.sku}</option>)}</NativeSelect></Field>
                    <Field label="Jumlah"><Input inputMode="decimal" value={line.quantity} onChange={(e) => setLines((old) => old.map((v, i) => i === index ? { ...v, quantity: e.target.value } : v))} /></Field>
                    <Field label="Harga modal / unit"><Input inputMode="numeric" value={line.unitCost} onChange={(e) => setLines((old) => old.map((v, i) => i === index ? { ...v, unitCost: e.target.value } : v))} /></Field>
                    <div className="flex items-end"><Button type="button" variant="ghost" size="icon" disabled={lines.length === 1} onClick={() => setLines((old) => old.filter((_, i) => i !== index))} aria-label="Hapus item"><Trash2 /></Button></div>
                  </div>
                ))}
                <Button type="button" variant="outline" size="sm" onClick={() => setLines((old) => [...old, { variantId: "", quantity: "1", unitCost: "0" }])}><Plus className="size-4" /> Tambah barang</Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Jatuh tempo (opsional)"><Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
                <Field label="Catatan"><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Catatan pesanan" /></Field>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
                <p className="font-semibold">Total: {rupiah(total)}</p>
                <Button disabled={create.isPending || !supplierId || !selectedWarehouse || lines.some((l) => !l.variantId || Number(l.quantity) <= 0 || Number(l.unitCost) < 0)} onClick={() => create.mutate()}><Plus className="size-4" /> Buat pesanan</Button>
              </div>
            </>
          )}
        </Card>
      ) : null}

      <div className="space-y-3">
        <h2 className="font-semibold">Riwayat pembelian</h2>
        {purchases.isPending ? <div className="space-y-2">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24" />)}</div> : null}
        {purchases.isError ? <ErrorState message={purchases.error.message} onRetry={() => void purchases.refetch()} /> : null}
        {purchases.data?.length === 0 ? <EmptyState title="Belum ada pembelian" description="Pesanan pembelian yang dibuat akan muncul di sini." /> : null}
        {purchases.data?.map((purchase) => (
          <Card key={purchase.id} className="space-y-3 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div><p className="font-semibold">{purchase.po_number}</p><p className="text-sm text-muted-foreground">{supplierName(purchase.suppliers)} · {purchase.order_date}</p></div>
              <Badge variant={purchase.status === "received" ? "success" : purchase.status === "partially_received" ? "warning" : "secondary"}>{purchase.status === "received" ? "Diterima" : purchase.status === "partially_received" ? "Diterima sebagian" : purchase.status === "canceled" ? "Dibatalkan" : "Dipesan"}</Badge>
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm"><span>Total {rupiah(purchase.grand_total)}</span><span>Dibayar {rupiah(purchase.paid_amount)}</span><span>Sisa {rupiah(purchase.balance)}</span></div>
            <div className="space-y-2 border-t pt-2">
              {purchase.purchase_items.map((item) => {
                const remaining = Number(item.quantity) - Number(item.received_quantity);
                return <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="min-w-0 flex-1">{variantOptions.find((v) => v.id === item.variant_id)?.name ?? item.variant_id.slice(0, 8)} · diterima {item.received_quantity}/{item.quantity}</span>
                  {canManage && remaining > 0 && purchase.status !== "canceled" ? <div className="flex items-center gap-1"><Input className="h-8 w-20" inputMode="decimal" placeholder={String(remaining)} value={receiveQty[item.id] ?? ""} onChange={(e) => setReceiveQty((old) => ({ ...old, [item.id]: e.target.value }))} /><Button size="sm" variant="outline" disabled={receive.isPending || Number(receiveQty[item.id] || remaining) <= 0 || Number(receiveQty[item.id] || remaining) > remaining} onClick={() => receive.mutate({ purchase, item, quantity: Number(receiveQty[item.id] || remaining) })}><PackageCheck className="size-4" /> Terima</Button></div> : null}
                  {canManage && item.received_quantity > 0 && purchase.status !== "canceled" ? <div className="flex flex-wrap items-center gap-1">
                    <Input className="h-8 w-20" inputMode="decimal" placeholder="Qty" value={returnQty[item.id] ?? ""} onChange={(e) => setReturnQty((old) => ({ ...old, [item.id]: e.target.value }))} />
                    <Input className="h-8 w-32" placeholder="Alasan retur" value={returnReason[item.id] ?? ""} onChange={(e) => setReturnReason((old) => ({ ...old, [item.id]: e.target.value }))} />
                    <Button size="sm" variant="outline" disabled={returnGoods.isPending || !returnQty[item.id] || !returnReason[item.id]?.trim()} onClick={() => returnGoods.mutate({ purchase, item })}><RotateCcw className="size-4" /> Retur</Button>
                  </div> : null}
                </div>;
              })}
            </div>
            {canManage && purchase.balance > 0 && purchase.status !== "draft" && purchase.status !== "canceled" ? (
              <div className="flex flex-wrap items-end gap-2 border-t pt-3">
                <Field label="Nominal bayar"><Input className="w-36" inputMode="numeric" placeholder="Nominal" value={payAmounts[purchase.id] ?? ""} onChange={(e) => setPayAmounts((old) => ({ ...old, [purchase.id]: e.target.value }))} /></Field>
                <Field label="Metode"><NativeSelect value={payMethods[purchase.id] ?? ""} onChange={(e) => setPayMethods((old) => ({ ...old, [purchase.id]: e.target.value }))}><option value="">Pilih metode</option>{options.data?.paymentMethods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</NativeSelect></Field>
                <Button size="sm" disabled={pay.isPending || !payAmounts[purchase.id] || Number(payAmounts[purchase.id]) <= 0 || !payMethods[purchase.id]} onClick={() => pay.mutate({ purchase })}><Wallet className="size-4" /> Catat pembayaran</Button>
              </div>
            ) : null}
            {purchase.supplier_credit_amount > 0 ? <p className="text-sm text-muted-foreground">Kredit supplier: {rupiah(purchase.supplier_credit_amount)}</p> : null}
          </Card>
        ))}
      </div>
    </div>
  );
}
