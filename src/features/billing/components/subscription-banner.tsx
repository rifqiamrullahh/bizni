"use client";
import Link from "next/link";
import { useMemo } from "react";
import { AlertTriangle, Info, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { useTenant } from "@/features/tenants/tenant-context";
import { subscriptionNotice } from "../subscription";

const TONE = {
  info: { wrap: "border-sky-200 bg-sky-50 text-sky-900", icon: Info, cta: "text-sky-800" },
  warning: { wrap: "border-amber-200 bg-amber-50 text-amber-900", icon: AlertTriangle, cta: "text-amber-900" },
  danger: { wrap: "border-red-200 bg-red-50 text-red-900", icon: ShieldAlert, cta: "text-red-900" },
} as const;

/**
 * Shell-level reminder about the subscription. Rendered for every role, but the
 * renewal link is only offered to members who can manage settings; cashiers are
 * told to contact the owner instead.
 */
export function SubscriptionBanner() {
  const tenant = useTenant();
  const notice = useMemo(() => subscriptionNotice(tenant.subscription), [tenant.subscription]);
  if (!notice) return null;

  const tone = TONE[notice.tone];
  const Icon = tone.icon;
  const canManage = tenant.can("settings.manage");

  return (
    <div className={cn("mx-3 mt-3 flex flex-col gap-2 rounded-lg border px-3 py-2.5 text-sm sm:mx-5 sm:flex-row sm:items-center", tone.wrap)}>
      <div className="flex min-w-0 items-start gap-2">
        <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
        <div className="min-w-0">
          <p className="font-medium">{notice.title}</p>
          <p className="text-xs opacity-90">{notice.message}</p>
        </div>
      </div>
      <div className="shrink-0 sm:ml-auto">
        {canManage && notice.showRenewLink ? (
          <Link href="/langganan" className={cn("text-sm font-semibold underline underline-offset-2", tone.cta)}>
            Perpanjang langganan
          </Link>
        ) : (
          <span className="text-xs opacity-90">Hubungi pemilik toko untuk memperpanjang.</span>
        )}
      </div>
    </div>
  );
}
