import "server-only";
import { prisma } from "@/lib/db";

const RECEIPT_SELECT = {
  id: true, number: true, status: true, completedAt: true, createdAt: true, subtotal: true, discountAmount: true, taxMode: true, taxName: true,
  taxRate: true, taxAmount: true, serviceCharge: true, roundingAmount: true, total: true, amountPaid: true, changeAmount: true, note: true,
  voidReason: true, receiptToken: true, paymentStatus: true, pointsEarned: true, pointsRedeemed: true, pointsDiscount: true,
  tenant: { select: { name: true, settings: { select: { receiptHeader: true, receiptFooter: true } } } },
  outlet: { select: { name: true, address: true, phone: true, timezone: true, serviceChargeRate: true } },
  cashier: { select: { user: { select: { name: true } } } },
  customer: { select: { name: true, points: true } },
  items: { orderBy: { id: "asc" }, select: { id: true, productName: true, variantName: true, quantity: true, unitPrice: true, discountAmount: true, lineTotal: true, note: true, quantityRefunded: true } },
  payments: { where: { status: "SUCCEEDED" }, orderBy: { paidAt: "asc" }, select: { id: true, method: true, amount: true, tendered: true, reference: true, idempotencyKey: true } },
} as const;

/** Public receipt by its unguessable token (/r/[token]); shows nothing else about the business. */
export function getReceiptByToken(token: string) {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) return null;
  return prisma.sale.findUnique({ where: { receiptToken: token }, select: RECEIPT_SELECT });
}

export function getReceiptForTenant(tenantId: string, saleId: string) {
  return prisma.sale.findFirst({ where: { id: saleId, tenantId }, select: RECEIPT_SELECT });
}

export type ReceiptData = NonNullable<Awaited<ReturnType<typeof getReceiptForTenant>>>;
