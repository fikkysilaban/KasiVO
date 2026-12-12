import { describe, expect, it } from "vitest";
import { computeAccess, nextPeriod } from "../access";
import { PLANS, priceFor } from "../plans";

const DAY = 86_400_000;
const now = new Date("2026-12-12T03:00:00Z");
const at = (days: number) => new Date(now.getTime() + days * DAY);

describe("computeAccess", () => {
  it("trial is writable until it ends, then read-only with no grace", () => {
    expect(computeAccess({ planKey: "pro", status: "TRIALING", currentPeriodEnd: at(5) }, now)).toMatchObject({ state: "trial", readOnly: false, daysLeft: 5 });
    expect(computeAccess({ planKey: "pro", status: "TRIALING", currentPeriodEnd: at(-0.1) }, now)).toMatchObject({ state: "expired", readOnly: true });
  });
  it("paid plan gets a grace period before read-only", () => {
    const sub = { planKey: "basic", status: "ACTIVE" as const, currentPeriodEnd: at(-1) };
    expect(computeAccess(sub, now)).toMatchObject({ state: "grace", readOnly: false });
    expect(computeAccess({ ...sub, currentPeriodEnd: at(-3.5) }, now)).toMatchObject({ state: "expired", readOnly: true });
    expect(computeAccess({ ...sub, currentPeriodEnd: at(10) }, now)).toMatchObject({ state: "active", plan: PLANS.basic });
  });
  it("a missing subscription is never treated as unlimited", () => {
    expect(computeAccess(null, now).readOnly).toBe(true);
  });
});

describe("nextPeriod", () => {
  it("renewing the same plan early adds months after the current end", () => {
    const p = nextPeriod({ planKey: "pro", status: "ACTIVE", currentPeriodEnd: at(10) }, "pro", 1, now);
    expect(p.renewing).toBe(true);
    expect(p.start).toEqual(at(10));
    expect(p.end.getTime()).toBeGreaterThan(at(10 + 27).getTime());
  });
  it("after a trial the paid period starts now", () => {
    const p = nextPeriod({ planKey: "pro", status: "TRIALING", currentPeriodEnd: at(10) }, "basic", 12, now);
    expect(p.start).toEqual(now);
    expect(p.end.toISOString()).toBe("2027-12-12T03:00:00.000Z");
    expect(p.creditDays).toBe(0);
  });
  it("upgrading converts unused time at the price ratio", () => {
    // 20 days of Basic (99k) on Pro (249k) ≈ 7.95 days of credit.
    const p = nextPeriod({ planKey: "basic", status: "ACTIVE", currentPeriodEnd: at(20) }, "pro", 1, now);
    expect(p.renewing).toBe(false);
    expect(p.creditDays).toBe(7);
  });
  it("yearly price is ten months", () => {
    expect(priceFor("pro", 12)).toBe(PLANS.pro.monthlyPrice * 10);
  });
});
