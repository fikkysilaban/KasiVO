import type { AppContext } from "@/lib/session";

/** Writable trial access for service-level tests that build an AppContext by hand. */
export const TEST_BILLING: AppContext["billing"] = {
  state: "trial", readOnly: false, planKey: "pro", planName: "Pro",
  endsAt: new Date(Date.now() + 14 * 86_400_000), daysLeft: 14, writableUntil: new Date(Date.now() + 14 * 86_400_000),
};
