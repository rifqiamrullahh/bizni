/**
 * Subscription status helpers (pure, framework-free).
 *
 * Mirrors the SQL gate `app.tenant_subscription_ok()`: a tenant may operate
 * while the subscription is trialing/active/past_due AND the current period
 * end plus a 3-day grace window is still in the future.
 */

export const GRACE_DAYS = 3;
export const RENEWAL_WARNING_DAYS = 7;

export type SubscriptionStatus = "trialing" | "active" | "past_due" | "canceled" | "suspended";
export type SubscriptionTone = "info" | "warning" | "danger";

export interface SubscriptionInfo {
  status: SubscriptionStatus;
  planCode: string;
  planName: string;
  /** ISO timestamp of the current period end. */
  periodEnd: string;
  /** Days until the period ends; 0 or negative once passed. */
  daysLeft: number;
  /** Days left in the grace window after the period end (0 once it passed). */
  graceDaysLeft: number;
  /** Whether new transactions are currently allowed. */
  isActive: boolean;
}

const ACTIVE_STATUSES: readonly SubscriptionStatus[] = ["trialing", "active", "past_due"];
const DAY_MS = 86_400_000;

function normalizeStatus(value: string): SubscriptionStatus {
  return (ACTIVE_STATUSES as readonly string[]).includes(value) || value === "canceled" || value === "suspended"
    ? (value as SubscriptionStatus)
    : "suspended";
}

export function summarizeSubscription(
  input: { status: string; periodEnd: string; planCode?: string | null; planName?: string | null },
  now: Date = new Date(),
): SubscriptionInfo {
  const status = normalizeStatus(input.status);
  const endMs = new Date(input.periodEnd).getTime();
  const safeEndMs = Number.isNaN(endMs) ? 0 : endMs;
  const daysLeft = Math.ceil((safeEndMs - now.getTime()) / DAY_MS);
  const graceMs = safeEndMs + GRACE_DAYS * DAY_MS - now.getTime();
  const withinGrace = graceMs > 0;
  return {
    status,
    planCode: input.planCode ?? "",
    planName: input.planName ?? "—",
    periodEnd: input.periodEnd,
    daysLeft,
    graceDaysLeft: withinGrace ? Math.ceil(graceMs / DAY_MS) : 0,
    isActive: ACTIVE_STATUSES.includes(status) && withinGrace,
  };
}

const STATUS_LABEL: Record<SubscriptionStatus, string> = {
  trialing: "Masa coba",
  active: "Aktif",
  past_due: "Pembayaran tertunda",
  canceled: "Dibatalkan",
  suspended: "Ditangguhkan",
};

/** Plain-Indonesian label for the subscription status badge. */
export function subscriptionStatusLabel(info: Pick<SubscriptionInfo, "status" | "isActive">): string {
  if (!info.isActive) {
    if (info.status === "canceled") return "Dibatalkan";
    if (info.status === "suspended") return "Ditangguhkan";
    return "Kedaluwarsa";
  }
  return STATUS_LABEL[info.status];
}

/**
 * Human sentence about the remaining validity. Kept separate from the banner
 * because the Langganan page needs the same wording in a calmer place.
 */
export function subscriptionRemainingLabel(info: Pick<SubscriptionInfo, "daysLeft" | "graceDaysLeft" | "isActive">): string {
  if (info.daysLeft > 0) return `Sisa ${info.daysLeft} hari`;
  if (info.isActive && info.graceDaysLeft > 0) return `Masa tenggang ${info.graceDaysLeft} hari`;
  return "Sudah berakhir";
}

export interface SubscriptionNotice {
  tone: SubscriptionTone;
  title: string;
  message: string;
  /** Renewal needs `settings.manage`; the banner hides the CTA otherwise. */
  showRenewLink: boolean;
}

/**
 * Returns the reminder to show in the app shell, or null when nothing needs
 * attention. Never dismissible: an expired subscription is the only way the
 * owner learns why checkout stopped.
 */
export function subscriptionNotice(info: SubscriptionInfo | null): SubscriptionNotice | null {
  if (!info) return null;

  if (!info.isActive) {
    return {
      tone: "danger",
      title: "Langganan tidak aktif",
      message: "Transaksi baru tidak dapat diproses sampai langganan diperpanjang.",
      showRenewLink: true,
    };
  }

  if (info.status === "past_due") {
    return {
      tone: "warning",
      title: "Pembayaran tertunda",
      message: "Selesaikan pembayaran agar layanan tidak terhenti.",
      showRenewLink: true,
    };
  }

  if (info.daysLeft <= 0) {
    return {
      tone: "warning",
      title: `Masa tenggang ${GRACE_DAYS} hari`,
      message: "Perpanjang hari ini agar transaksi tidak terhenti.",
      showRenewLink: true,
    };
  }

  if (info.daysLeft <= RENEWAL_WARNING_DAYS) {
    return {
      tone: "warning",
      title: info.status === "trialing" ? `Masa coba berakhir dalam ${info.daysLeft} hari` : `Langganan berakhir dalam ${info.daysLeft} hari`,
      message: "Perpanjang sekarang agar transaksi tetap berjalan.",
      showRenewLink: true,
    };
  }

  return null;
}
