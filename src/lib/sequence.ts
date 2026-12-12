import type { Prisma, SequenceType } from "@/generated/prisma/client";
import { businessDate, compactDate } from "@/lib/time";

const PREFIX: Record<SequenceType, string> = { SALE: "INV", REFUND: "RFD", PURCHASE_ORDER: "PO", STOCK_ADJUSTMENT: "ADJ", STOCK_TRANSFER: "TRF" };

/**
 * Next document number for an outlet and business day, e.g. "ADJ/OUT1/20261210/0003".
 * The upsert increments atomically inside the caller's transaction (row lock on the sequence row),
 * so two cashiers never get the same number.
 */
export async function nextDocumentNumber(
  tx: Prisma.TransactionClient,
  p: { tenantId: string; outletId: string; outletCode: string; type: SequenceType; timezone: string; now?: Date },
) {
  const now = p.now ?? new Date();
  const day = businessDate(now, p.timezone);
  const seq = await tx.documentSequence.upsert({
    where: { outletId_type_businessDate: { outletId: p.outletId, type: p.type, businessDate: day } },
    create: { tenantId: p.tenantId, outletId: p.outletId, type: p.type, businessDate: day, lastValue: 1 },
    update: { lastValue: { increment: 1 } },
  });
  return { number: `${PREFIX[p.type]}/${p.outletCode}/${compactDate(now, p.timezone)}/${String(seq.lastValue).padStart(4, "0")}`, businessDate: day };
}
