import "server-only";
import { prisma } from "@/lib/db";
import type { AppContext } from "@/lib/session";
import { computeAccess } from "./access";
import { countUsage } from "./service";
import { getBillingProvider } from "./provider";

export async function getBillingOverview(ctx: AppContext) {
  const [sub, usage, invoices] = await Promise.all([
    prisma.subscription.findUnique({ where: { tenantId: ctx.tenantId } }),
    countUsage(prisma, ctx.tenantId),
    prisma.billingInvoice.findMany({ where: { tenantId: ctx.tenantId }, orderBy: { createdAt: "desc" }, take: 24 }),
  ]);
  const provider = getBillingProvider();
  return {
    subscription: sub,
    access: computeAccess(sub),
    usage,
    invoices: invoices.map((i) => ({ ...i, amount: i.amount.toFixed(2) })),
    provider: provider ? { key: provider.key, label: provider.label } : null,
  };
}
