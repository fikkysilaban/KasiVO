"use server";
import { revalidatePath } from "next/cache";
import { toActionError, type ActionState } from "@/lib/action";
import { requirePermission } from "@/lib/session";
import { checkoutSchema, refundSchema, voidSchema } from "./schemas";
import { checkout } from "./service";
import { refundSale, voidSale } from "./after-sale";

export type CheckoutResult =
  | { ok: true; saleId: string; number: string; receiptToken: string | null; total: string; change: string; due: string; pointsEarned: number; pointsRedeemed: number }
  | { ok: false; message: string };

export async function checkoutAction(payload: unknown): Promise<CheckoutResult> {
  try {
    const ctx = await requirePermission("pos.sale.create");
    const sale = await checkout(ctx, checkoutSchema.parse(payload));
    revalidatePath("/pos");
    revalidatePath("/dashboard");
    revalidatePath("/inventory", "layout");
    revalidatePath("/receivables");
    return { ok: true, saleId: sale.id, number: sale.number, receiptToken: sale.receiptToken, total: sale.total.toFixed(2), change: sale.changeAmount.toFixed(2), due: sale.total.minus(sale.amountPaid).plus(sale.changeAmount).toFixed(2), pointsEarned: sale.pointsEarned, pointsRedeemed: sale.pointsRedeemed };
  } catch (err) {
    const e = toActionError(err);
    const first = e?.fieldErrors ? Object.values(e.fieldErrors).flat().find(Boolean) : undefined;
    return { ok: false, message: first ?? e?.message ?? "Terjadi kesalahan" };
  }
}


export async function voidSaleAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("sale.void");
    const input = voidSchema.parse(Object.fromEntries(formData));
    await voidSale(ctx, input);
    revalidatePath(`/transactions/${input.saleId}`);
    revalidatePath("/transactions");
    revalidatePath("/dashboard");
    return { ok: true, message: "Transaksi dibatalkan dan stok dikembalikan" };
  } catch (err) {
    return toActionError(err);
  }
}

export async function refundSaleAction(payload: unknown): Promise<ActionState> {
  try {
    const ctx = await requirePermission("sale.refund");
    const input = refundSchema.parse(payload);
    const r = await refundSale(ctx, input);
    revalidatePath(`/transactions/${input.saleId}`);
    revalidatePath("/transactions");
    revalidatePath("/dashboard");
    return { ok: true, message: `Refund ${r.number} berhasil` };
  } catch (err) {
    return toActionError(err);
  }
}
