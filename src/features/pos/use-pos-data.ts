"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { toast } from "sonner";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { getDeviceId, getLocalDb, getMeta } from "@/features/sync/db";
import { lastCatalogSync, syncCatalog } from "@/features/sync/catalog-sync";
import { flushOutbox, httpSubmitter, pendingStockDeltas, pruneSynced } from "@/features/sync/outbox";
import { useOnReconnect } from "@/hooks/use-online-status";
import { loadCachedPosConfig, type PosConfig } from "./pos-config";

const CATALOG_REFRESH_MS = 5 * 60_000;

export function usePosData(tenantId: string, branchId: string | null) {
  const db = getLocalDb();
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [config, setConfig] = useState<PosConfig | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState<number | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const syncingRef = useRef(false);

  const catalog = useLiveQuery(
    () => (branchId ? db.catalogByBranch.where("[tenantId+branchId]").equals([tenantId, branchId]).sortBy("productName") : Promise.resolve([])),
    [tenantId, branchId],
  );
  const customers = useLiveQuery(() => db.customers.where("tenantId").equals(tenantId).toArray(), [tenantId]);
  const paymentMethods = useLiveQuery(
    () => db.paymentMethods.where("tenantId").equals(tenantId).sortBy("sortOrder"),
    [tenantId],
  );
  const outbox = useLiveQuery(() => db.outbox.where("tenantId").equals(tenantId).reverse().sortBy("createdAt"), [tenantId]);
  const stock = useLiveQuery(async () => {
    const map = new Map<string, number>();
    if (!branchId) return map;
    const warehouseId = await getMeta(db, `warehouse:${tenantId}:${branchId}`);
    if (typeof warehouseId !== "string" || !warehouseId) return map;
    const rows = await db.stock.where("tenantId").equals(tenantId).filter((r) => r.warehouseId === warehouseId).toArray();
    const deltas = await pendingStockDeltas(db, tenantId, branchId);
    for (const r of rows) map.set(r.variantId, r.quantity);
    // Local estimate = this branch's balance less this branch's unsynced sales.
    for (const [variantId, qty] of deltas) map.set(variantId, (map.get(variantId) ?? 0) - qty);
    return map;
  }, [tenantId, branchId]);

  const refreshCatalog = useCallback(
    async (opts: { silent?: boolean } = {}) => {
      if (!branchId || syncingRef.current) return;
      if (navigator.onLine === false) return;
      syncingRef.current = true;
      setSyncing(true);
      try {
        const result = await syncCatalog(getSupabaseBrowserClient(), db, tenantId, branchId);
        setLastSync(result.syncedAt);
        setConfig(await loadCachedPosConfig(db, tenantId, branchId));
        setSyncError(null);
        if (!opts.silent) toast.success(`Katalog diperbarui (${result.products} produk)`);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Gagal sinkron katalog";
        setSyncError(message);
        if (!opts.silent) toast.error(message);
      } finally {
        syncingRef.current = false;
        setSyncing(false);
      }
    },
    [branchId, db, tenantId],
  );

  const flush = useCallback(async ({ silent = false }: { silent?: boolean } = {}) => {
    const report = await flushOutbox(db, httpSubmitter());
    if (report.synced > 0) toast.success(`${report.synced} transaksi offline tersinkron`);
    if (!silent) {
      if (report.failed > 0) toast.error(`${report.failed} transaksi offline ditolak server — periksa antrean sinkron`);
      // Blocked entries stay queued. The message is intentionally explicit so a
      // cashier does not think the sale was lost or already reported to the server.
      if (report.blocked > 0) toast.warning("Langganan tidak aktif. Transaksi ditahan di perangkat dan belum tersinkron.");
      if (report.authRequired) toast.warning("Sesi login berakhir. Login ulang untuk melanjutkan sinkronisasi.");
    }
    if (report.synced > 0 && branchId) void refreshCatalog({ silent: true }); // refresh server stock
    await pruneSynced(db);
  }, [db, branchId, refreshCatalog]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const id = await getDeviceId(db);
      if (cancelled) return;
      setDeviceId(id);
      if (!branchId) return;
      setConfig(await loadCachedPosConfig(db, tenantId, branchId));
      const last = await lastCatalogSync(db, tenantId, branchId);
      setLastSync(last);
      if (!last || Date.now() - last > 60_000) await refreshCatalog({ silent: Boolean(last) });
      await flush();
    })();
    const timer = window.setInterval(() => void refreshCatalog({ silent: true }), CATALOG_REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [db, tenantId, branchId, refreshCatalog, flush]);

  useOnReconnect(useCallback(() => void flush(), [flush]), 30_000);

  // The `locked` banner is a server-rendered snapshot. If the owner renews in
  // another tab, this silent retry lets queued (including subscription-blocked)
  // sales drain as soon as the server gate allows them, without a reload.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (navigator.onLine === false) return;
      void db.outbox
        .where("status")
        .equals("pending")
        .count()
        .then((count) => {
          if (count > 0) void flush({ silent: true });
        });
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [db, flush]);

  return {
    db,
    deviceId,
    config,
    catalog: catalog ?? null,
    customers: customers ?? [],
    paymentMethods: paymentMethods ?? [],
    outbox: outbox ?? [],
    stock: stock ?? new Map<string, number>(),
    syncing,
    lastSync,
    syncError,
    refreshCatalog,
    flush,
  };
}
