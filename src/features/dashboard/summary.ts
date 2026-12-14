import { addDays } from "@/lib/utils/dates";

/** One day of the summary series returned by `dashboard_summary`. */
export interface DailyPoint {
  day: string;
  revenue: number;
  profit: number;
  transactions: number;
}

/** Timezones the store settings allow (mirrors `store_settings.timezone`). */
export const STORE_TIMEZONES = ["Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura"] as const;

/**
 * Falls back to the device timezone instead of hardcoding Jakarta, so a store
 * in WITA/WIT does not see yesterday's numbers for a few hours. Roles that
 * cannot read `store_settings` (no `settings.manage`) use the device zone.
 */
export function normalizeTimezone(value: string | null | undefined, deviceTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone): string {
  if (value && (STORE_TIMEZONES as readonly string[]).includes(value)) return value;
  return deviceTimeZone || "Asia/Jakarta";
}

/** Fills calendar days without sales with zeros so a 7-day chart always has 7 points. */
export function fillDailySeries(daily: readonly DailyPoint[], from: string, to: string): DailyPoint[] {
  const byDay = new Map(daily.map((point) => [point.day, point]));
  const series: DailyPoint[] = [];
  let day = from;
  // Hard stop: ranges are validated elsewhere, this only prevents a runaway loop.
  for (let guard = 0; guard < 400; guard += 1) {
    series.push(byDay.get(day) ?? { day, revenue: 0, profit: 0, transactions: 0 });
    if (day >= to) break;
    day = addDays(day, 1);
  }
  return series;
}

export function hasAnySale(series: readonly DailyPoint[]): boolean {
  return series.some((point) => point.transactions > 0 || point.revenue > 0);
}

/** Average revenue per transaction, or null when there is nothing to average. */
export function averagePerTransaction(revenue: number, transactions: number): number | null {
  if (!Number.isFinite(revenue) || !Number.isFinite(transactions) || transactions <= 0) return null;
  return Math.round(revenue / transactions);
}

export interface CostReadiness {
  /** Active variants in the catalogue. */
  total: number;
  /** Active variants with a cost price above zero. */
  withCost: number;
  missing: number;
  /**
   * Gross profit is only shown when every active variant has a cost price.
   * A single zero cost makes the profit figure silently too high.
   */
  ready: boolean;
}

export function costReadiness(total: number, withCost: number): CostReadiness {
  const safeTotal = Math.max(0, Math.trunc(total));
  const safeWithCost = Math.min(safeTotal, Math.max(0, Math.trunc(withCost)));
  const missing = safeTotal - safeWithCost;
  return { total: safeTotal, withCost: safeWithCost, missing, ready: safeTotal > 0 && missing === 0 };
}

/** The dashboard only ever shows the first five best sellers. */
export const TOP_PRODUCT_LIMIT = 5;

export function topProducts<T>(rows: readonly T[], limit = TOP_PRODUCT_LIMIT): T[] {
  return rows.slice(0, Math.max(0, limit));
}
