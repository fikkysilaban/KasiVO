import { GRACE_DAYS, getPlan, type Plan } from "./plans";

const DAY = 86_400_000;

export type AccessState = "trial" | "active" | "grace" | "expired";

export type Access = {
  state: AccessState;
  readOnly: boolean;
  plan: Plan;
  /** End of the paid period or trial. */
  endsAt: Date;
  /** Whole days left until endsAt (0 when past). */
  daysLeft: number;
  /** Last moment the business can still write (endsAt + grace for paid plans). */
  writableUntil: Date;
};

/**
 * Pure access rules (no cron needed: evaluated on every request).
 * Trial: full access until the trial ends, then read-only.
 * Paid: full access until the period ends, then GRACE_DAYS with a warning, then read-only.
 * Read-only never deletes data: everything stays visible and exportable.
 */
export function computeAccess(
  sub: { planKey: string; status: "TRIALING" | "ACTIVE" | "CANCELLED"; currentPeriodEnd: Date } | null,
  now: Date = new Date(),
): Access {
  if (!sub) {
    // A business without a subscription row is treated as expired, never as unlimited.
    return { state: "expired", readOnly: true, plan: getPlan("basic"), endsAt: now, daysLeft: 0, writableUntil: now };
  }
  const plan = getPlan(sub.planKey);
  const endsAt = sub.currentPeriodEnd;
  const daysLeft = Math.max(0, Math.ceil((endsAt.getTime() - now.getTime()) / DAY));
  const trial = sub.status === "TRIALING";
  const writableUntil = trial || sub.status === "CANCELLED" ? endsAt : new Date(endsAt.getTime() + GRACE_DAYS * DAY);

  let state: AccessState;
  if (now < endsAt) state = trial ? "trial" : "active";
  else if (now < writableUntil) state = "grace";
  else state = "expired";

  return { state, readOnly: state === "expired", plan, endsAt, daysLeft, writableUntil };
}

/**
 * Next period after a payment.
 * - Same plan, still active: the new months are added after the current end (early renewal loses nothing).
 * - Different plan, still active: starts now; unused time on the old plan is converted into extra time
 *   on the new plan at the ratio of their monthly prices (upgrades are fair without refunds).
 * - Trial or lapsed: starts now.
 */
export function nextPeriod(
  sub: { planKey: string; status: "TRIALING" | "ACTIVE" | "CANCELLED"; currentPeriodEnd: Date } | null,
  planKey: string,
  months: number,
  now: Date = new Date(),
) {
  const active = sub && sub.status === "ACTIVE" && sub.currentPeriodEnd > now;
  const renewing = active && sub.planKey === planKey;
  const start = renewing ? sub.currentPeriodEnd : now;
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + months);
  let creditMs = 0;
  if (active && !renewing) {
    const left = sub.currentPeriodEnd.getTime() - now.getTime();
    creditMs = Math.floor((left * getPlan(sub.planKey).monthlyPrice) / getPlan(planKey).monthlyPrice);
  }
  return { start, end: new Date(end.getTime() + creditMs), renewing: Boolean(renewing), creditDays: Math.floor(creditMs / DAY) };
}
