import "server-only";
import { prisma } from "@/lib/db";
import { maskSecret, open } from "@/lib/secret-box";

export async function getGatewaySettings(tenantId: string) {
  const [row, recent] = await Promise.all([
    prisma.paymentGateway.findUnique({ where: { tenantId } }),
    prisma.gatewayPayment.findMany({
      where: { tenantId }, orderBy: { createdAt: "desc" }, take: 20,
      select: { id: true, referenceId: true, amount: true, status: true, createdAt: true, paidAt: true, saleId: true, outlet: { select: { name: true } } },
    }),
  ]);
  let keyHint: string | null = null;
  try {
    keyHint = row ? maskSecret(open(row.secretKeyEnc)) : null;
  } catch {
    keyHint = "tidak bisa dibaca, sambungkan ulang";
  }
  const sales = await prisma.sale.findMany({ where: { id: { in: recent.flatMap((r) => (r.saleId ? [r.saleId] : [])) } }, select: { id: true, number: true } });
  const saleNo = new Map(sales.map((s) => [s.id, s.number]));
  return {
    gateway: row ? { provider: row.provider, isActive: row.isActive, isLive: row.isLive, webhookKey: row.webhookKey, keyHint, updatedAt: row.updatedAt } : null,
    recent: recent.map((r) => ({ ...r, amount: r.amount.toFixed(2), saleNumber: r.saleId ? saleNo.get(r.saleId) ?? null : null })),
  };
}
