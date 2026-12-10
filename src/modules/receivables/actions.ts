"use server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/session";
import { toActionError } from "@/lib/action";
import { salePaymentSchema } from "@/modules/sales/schemas";
import { recordSalePayment } from "./service";

export type SalePaymentResult = { ok: true; amount: string; remaining?: string } | { ok: false; message: string };

export async function recordSalePaymentAction(payload: unknown): Promise<SalePaymentResult> {
  try {
    const ctx = await requirePermission("receivable.manage");
    const r = await recordSalePayment(ctx, salePaymentSchema.parse(payload));
    revalidatePath("/receivables");
    revalidatePath("/transactions");
    revalidatePath("/customers");
    return { ok: true, amount: r.amount, remaining: "remaining" in r ? r.remaining : undefined };
  } catch (err) {
    const e = toActionError(err);
    const first = e?.fieldErrors ? Object.values(e.fieldErrors).flat().find(Boolean) : undefined;
    return { ok: false, message: first ?? e?.message ?? "Terjadi kesalahan" };
  }
}
