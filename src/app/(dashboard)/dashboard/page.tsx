import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requirePageContext } from "@/lib/auth/context";
import { can } from "@/lib/permissions/permissions";
import { DashboardView } from "@/features/dashboard/components/dashboard-view";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const ctx = await requirePageContext();
  if (!can(ctx.permissions, "dashboard.view")) redirect(can(ctx.permissions, "pos.access") ? "/pos" : "/products");
  return <DashboardView />;
}
