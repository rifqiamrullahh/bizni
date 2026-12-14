import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/utils/dates";
import { averagePerTransaction, costReadiness, fillDailySeries, hasAnySale, normalizeTimezone, topProducts } from "./summary";

describe("fillDailySeries", () => {
  const daily = [
    { day: "2026-12-09", revenue: 50_000, profit: 10_000, transactions: 2 },
    { day: "2026-12-11", revenue: 80_000, profit: 20_000, transactions: 3 },
  ];

  it("adds zero days so the chart always has one point per day", () => {
    const series = fillDailySeries(daily, "2026-12-05", "2026-12-11");
    expect(series).toHaveLength(7);
    expect(series[0]).toEqual({ day: "2026-12-05", revenue: 0, profit: 0, transactions: 0 });
    expect(series.map((point) => point.day)).toEqual([
      "2026-12-05",
      "2026-12-06",
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
    ]);
  });

  it("keeps the real values on days that have sales", () => {
    const series = fillDailySeries(daily, "2026-12-05", "2026-12-11");
    expect(series.find((point) => point.day === "2026-12-09")?.revenue).toBe(50_000);
    expect(series.find((point) => point.day === "2026-12-11")?.transactions).toBe(3);
  });

  it("returns a single point when the range starts and ends on the same day", () => {
    expect(fillDailySeries(daily, "2026-12-11", "2026-12-11")).toHaveLength(1);
  });

  it("does not invent days before the requested range", () => {
    expect(fillDailySeries(daily, "2026-12-10", "2026-12-11").map((point) => point.day)).toEqual(["2026-12-10", "2026-12-11"]);
  });

  it("spans month boundaries", () => {
    const series = fillDailySeries([], "2026-11-29", "2026-12-02");
    expect(series.map((point) => point.day)).toEqual(["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02"]);
  });
});

describe("hasAnySale", () => {
  it("is false for an empty or all-zero series", () => {
    expect(hasAnySale([])).toBe(false);
    expect(hasAnySale([{ day: "2026-12-11", revenue: 0, profit: 0, transactions: 0 }])).toBe(false);
  });

  it("is true as soon as one day has a transaction", () => {
    expect(hasAnySale([{ day: "2026-12-11", revenue: 0, profit: 0, transactions: 1 }])).toBe(true);
  });
});

describe("averagePerTransaction", () => {
  it("rounds to whole rupiah", () => {
    expect(averagePerTransaction(100_000, 3)).toBe(33_333);
  });

  it("returns null instead of dividing by zero", () => {
    expect(averagePerTransaction(0, 0)).toBeNull();
    expect(averagePerTransaction(50_000, 0)).toBeNull();
  });
});

describe("costReadiness", () => {
  it("is ready only when every active variant has a cost price", () => {
    expect(costReadiness(10, 10)).toEqual({ total: 10, withCost: 10, missing: 0, ready: true });
    expect(costReadiness(10, 9).ready).toBe(false);
    expect(costReadiness(10, 9).missing).toBe(1);
  });

  it("is not ready for a shop without products", () => {
    expect(costReadiness(0, 0).ready).toBe(false);
  });

  it("clamps impossible counters", () => {
    expect(costReadiness(3, 9)).toEqual({ total: 3, withCost: 3, missing: 0, ready: true });
    expect(costReadiness(-1, 2)).toEqual({ total: 0, withCost: 0, missing: 0, ready: false });
  });
});

describe("topProducts", () => {
  it("keeps at most five rows and preserves the order from the server", () => {
    const rows = Array.from({ length: 10 }, (_, i) => ({ id: i }));
    expect(topProducts(rows).map((row) => row.id)).toEqual([0, 1, 2, 3, 4]);
    expect(topProducts(rows, 2)).toHaveLength(2);
  });

  it("handles an empty list", () => {
    expect(topProducts([])).toEqual([]);
  });
});

describe("normalizeTimezone", () => {
  it("accepts the three supported store timezones", () => {
    expect(normalizeTimezone("Asia/Makassar")).toBe("Asia/Makassar");
    expect(normalizeTimezone("Asia/Jayapura")).toBe("Asia/Jayapura");
  });

  it("falls back to the device timezone for unknown or missing values", () => {
    expect(normalizeTimezone(null, "Asia/Makassar")).toBe("Asia/Makassar");
    expect(normalizeTimezone("Mars/Olympus", "Asia/Jakarta")).toBe("Asia/Jakarta");
  });

  it("still returns a usable timezone when the device reports none", () => {
    expect(normalizeTimezone(undefined, "")).toBe("Asia/Jakarta");
  });
});

describe("date helpers used by the dashboard", () => {
  it("walks days with addDays", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-12-01", -1)).toBe("2026-11-30");
  });
});
