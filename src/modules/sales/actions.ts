"use server";
import { revalidatePath } from "next/cache";
import { toActionError } from "@/lib/action";
import { requirePermission } from "@/lib/session";
import { checkoutSchema } from "./schemas";
import { checkout } from "./service";

export type CheckoutResult =
  | { ok: true; saleId: string; number: string; receiptToken: string | null; total: string; change: string }
  | { ok: false; message: string };

export async function checkoutAction(payload: unknown): Promise<CheckoutResult> {
  try {
    const ctx = await requirePermission("pos.sale.create");
    const sale = await checkout(ctx, checkoutSchema.parse(payload));
    revalidatePath("/pos");
    revalidatePath("/dashboard");
    revalidatePath("/inventory", "layout");
    return { ok: true, saleId: sale.id, number: sale.number, receiptToken: sale.receiptToken, total: sale.total.toFixed(2), change: sale.changeAmount.toFixed(2) };
  } catch (err) {
    const e = toActionError(err);
    const first = e?.fieldErrors ? Object.values(e.fieldErrors).flat().find(Boolean) : undefined;
    return { ok: false, message: first ?? e?.message ?? "Terjadi kesalahan" };
  }
}
