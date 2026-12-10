"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toActionError, type ActionState } from "@/lib/action";
import { requirePermission } from "@/lib/session";
import { opnameSchema, parseLinesForm, stockInSchema, stockOutSchema } from "./schemas";
import { postStockOpname, stockIn, stockOut } from "./service";

function refresh() {
  revalidatePath("/inventory", "layout");
  revalidatePath("/products");
  revalidatePath("/dashboard");
}

export async function stockInAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("inventory.manage");
    const n = await stockIn(ctx, parseLinesForm(stockInSchema, formData));
    refresh();
    return { ok: true, message: `Stok masuk dicatat untuk ${n} produk` };
  } catch (err) {
    return toActionError(err);
  }
}

export async function stockOutAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("inventory.manage");
    const n = await stockOut(ctx, parseLinesForm(stockOutSchema, formData));
    refresh();
    return { ok: true, message: `Stok keluar dicatat untuk ${n} produk` };
  } catch (err) {
    return toActionError(err);
  }
}

export async function stockOpnameAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let id: string;
  try {
    const ctx = await requirePermission("inventory.manage");
    ({ id } = await postStockOpname(ctx, parseLinesForm(opnameSchema, formData)));
    refresh();
  } catch (err) {
    return toActionError(err);
  }
  redirect(`/inventory/opname/${id}`);
}
