import { describe, expect, it } from "vitest";
import { GRACE_DAYS, subscriptionNotice, subscriptionRemainingLabel, subscriptionStatusLabel, summarizeSubscription } from "./subscription";

const NOW = new Date("2026-06-15T10:00:00Z");
const daysFromNow = (days: number) => new Date(NOW.getTime() + days * 86_400_000).toISOString();

function info(status: string, days: number) {
  return summarizeSubscription({ status, periodEnd: daysFromNow(days), planCode: "trial", planName: "Trial" }, NOW);
}

describe("summarizeSubscription", () => {
  it("treats a trialing subscription inside the period as active", () => {
    const result = info("trialing", 10);
    expect(result.status).toBe("trialing");
    expect(result.isActive).toBe(true);
    expect(result.daysLeft).toBe(10);
  });

  it("keeps operating during the grace window after the period ends", () => {
    const result = info("active", -(GRACE_DAYS - 1));
    expect(result.isActive).toBe(true);
    expect(result.daysLeft).toBeLessThan(0);
  });

  it("stops operating once the grace window is over", () => {
    const result = info("active", -(GRACE_DAYS + 1));
    expect(result.isActive).toBe(false);
  });

  it("treats canceled and suspended as inactive", () => {
    expect(info("canceled", 30).isActive).toBe(false);
    expect(info("suspended", 30).isActive).toBe(false);
  });

  it("keeps past_due active while within grace", () => {
    expect(info("past_due", 2).isActive).toBe(true);
  });

  it("falls back to a safe status for unknown values and invalid dates", () => {
    const result = summarizeSubscription({ status: "weird", periodEnd: "not-a-date" }, NOW);
    expect(result.status).toBe("suspended");
    expect(result.isActive).toBe(false);
  });

  it("counts the remaining grace days separately", () => {
    expect(info("active", 5).graceDaysLeft).toBe(GRACE_DAYS + 5);
    expect(info("active", -(GRACE_DAYS + 1)).graceDaysLeft).toBe(0);
  });
});

describe("subscription labels", () => {
  it("names each status in plain Indonesian", () => {
    expect(subscriptionStatusLabel({ status: "trialing", isActive: true })).toBe("Masa coba");
    expect(subscriptionStatusLabel({ status: "active", isActive: true })).toBe("Aktif");
    expect(subscriptionStatusLabel({ status: "past_due", isActive: true })).toBe("Pembayaran tertunda");
    expect(subscriptionStatusLabel({ status: "canceled", isActive: false })).toBe("Dibatalkan");
    expect(subscriptionStatusLabel({ status: "suspended", isActive: false })).toBe("Ditangguhkan");
  });

  it("labels an elapsed period as expired even when the stored status is active", () => {
    expect(subscriptionStatusLabel({ status: "active", isActive: false })).toBe("Kedaluwarsa");
    expect(subscriptionStatusLabel({ status: "trialing", isActive: false })).toBe("Kedaluwarsa");
  });

  it("explains remaining days, grace and expiry", () => {
    expect(subscriptionRemainingLabel(info("active", 12))).toBe("Sisa 12 hari");
    expect(subscriptionRemainingLabel(info("active", -1))).toBe(`Masa tenggang ${GRACE_DAYS - 1} hari`);
    expect(subscriptionRemainingLabel(info("active", -(GRACE_DAYS + 2)))).toBe("Sudah berakhir");
  });
});

describe("subscriptionNotice", () => {
  it("stays quiet with more than a week left", () => {
    expect(subscriptionNotice(info("active", 30))).toBeNull();
    expect(subscriptionNotice(null)).toBeNull();
  });

  it("warns during the last week of a trial", () => {
    const notice = subscriptionNotice(info("trialing", 3));
    expect(notice?.tone).toBe("warning");
    expect(notice?.title).toContain("3 hari");
  });

  it("warns once the period ends but grace remains", () => {
    const notice = subscriptionNotice(info("active", -1));
    expect(notice?.tone).toBe("warning");
    expect(notice?.title).toContain("Masa tenggang");
  });

  it("blocks with a danger notice after grace expires", () => {
    const notice = subscriptionNotice(info("active", -(GRACE_DAYS + 2)));
    expect(notice?.tone).toBe("danger");
    expect(notice?.message).toMatch(/tidak dapat diproses/i);
  });

  it("asks for payment when past_due", () => {
    const notice = subscriptionNotice(info("past_due", 2));
    expect(notice?.title).toBe("Pembayaran tertunda");
  });
});
