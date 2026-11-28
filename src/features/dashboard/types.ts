import { z } from "zod";

/** Runtime-validated shape of public.dashboard_summary() (jsonb). */
export const dashboardSummarySchema = z.object({
  revenue: z.number(),
  net_sales: z.number(),
  transactions: z.number(),
  gross_profit: z.number(),
  refunds: z.number(),
  purchases_total: z.number(),
  receivables_outstanding: z.number(),
  receivables_open: z.number(),
  daily: z.array(z.object({ day: z.string(), revenue: z.number(), profit: z.number(), transactions: z.number() })),
  top_products: z.array(z.object({ variant_id: z.string(), product_name: z.string(), variant_name: z.string(), quantity: z.number(), revenue: z.number() })),
  branches: z.array(z.object({ branch_id: z.string(), name: z.string(), revenue: z.number(), transactions: z.number() })),
  cashiers: z.array(z.object({ cashier_id: z.string(), name: z.string(), transactions: z.number(), revenue: z.number(), last_at: z.string() })),
  low_stock: z.array(
    z.object({ variant_id: z.string(), product_name: z.string(), variant_name: z.string(), sku: z.string(), quantity: z.number(), min_stock: z.number(), warehouse_name: z.string() }),
  ),
});
export type DashboardSummary = z.infer<typeof dashboardSummarySchema>;
