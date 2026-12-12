import type { Prisma } from "@/generated/prisma/client";
import { TRIAL_DAYS, TRIAL_PLAN } from "./plans";

const DAY = 86_400_000;

/** New businesses get the trial plan for TRIAL_DAYS. Demo businesses never lock (seeded sample data). */
export async function startTrial(tx: Prisma.TransactionClient, tenantId: string, opts: { isDemo?: boolean; now?: Date } = {}) {
  const now = opts.now ?? new Date();
  if (opts.isDemo)
    return tx.subscription.create({
      data: { tenantId, planKey: "business", status: "ACTIVE", currentPeriodStart: now, currentPeriodEnd: new Date(now.getTime() + 3650 * DAY) },
    });
  return tx.subscription.create({
    data: { tenantId, planKey: TRIAL_PLAN, status: "TRIALING", currentPeriodStart: now, currentPeriodEnd: new Date(now.getTime() + TRIAL_DAYS * DAY) },
  });
}
