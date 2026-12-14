"use client";
import { useQuery } from "@tanstack/react-query";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { costReadiness, normalizeTimezone, type CostReadiness } from "./summary";
import { dashboardSummarySchema, type DashboardSummary } from "./types";

/**
 * Read-only queries for the dashboard. Everything goes through data that
 * already exists (the `dashboard_summary` RPC, `product_variants` and
 * `store_settings`) — no new RPC and no migration.
 */

export function useDashboardSummary(params: { tenantId: string; from: string; to: string; branchId: string | null; enabled?: boolean }) {
  return useQuery({
    queryKey: ["dashboard", params.tenantId, params.from, params.to, params.branchId],
    enabled: params.enabled ?? true,
    queryFn: async (): Promise<DashboardSummary> => {
      const { data, error } = await getSupabaseBrowserClient().rpc("dashboard_summary", {
        p_tenant: params.tenantId,
        p_from: params.from,
        p_to: params.to,
        p_branch: params.branchId ?? undefined,
      });
      if (error) throw new Error(error.message);
      return dashboardSummarySchema.parse(data);
    },
  });
}

/**
 * Store timezone, so "hari ini" matches the calendar day the RPC aggregates on.
 * Members without `settings.manage` cannot read `store_settings`; the query
 * then yields no row and the device timezone is used.
 */
export function useStoreTimezone(tenantId: string) {
  return useQuery({
    queryKey: ["store-timezone", tenantId],
    staleTime: Infinity,
    queryFn: async (): Promise<string> => {
      const { data, error } = await getSupabaseBrowserClient()
        .from("store_settings")
        .select("timezone")
        .eq("tenant_id", tenantId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return normalizeTimezone(data?.timezone);
    },
  });
}

/**
 * Whether a gross-profit number can be trusted: every active variant needs a
 * cost price, otherwise the RPC profit (which subtracts `total_cost`) is
 * silently too high.
 */
export function useCostReadiness(tenantId: string) {
  return useQuery({
    queryKey: ["cost-readiness", tenantId],
    staleTime: 60_000,
    queryFn: async (): Promise<CostReadiness> => {
      const supabase = getSupabaseBrowserClient();
      const active = () =>
        supabase
          .from("product_variants")
          .select("id", { count: "exact", head: true })
          .eq("tenant_id", tenantId)
          .eq("status", "active");

      const [all, withCost] = await Promise.all([active(), active().gt("cost_price", 0)]);
      if (all.error) throw new Error(all.error.message);
      if (withCost.error) throw new Error(withCost.error.message);
      return costReadiness(all.count ?? 0, withCost.count ?? 0);
    },
  });
}
