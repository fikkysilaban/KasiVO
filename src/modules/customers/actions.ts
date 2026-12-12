"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { toActionError, type ActionState } from "@/lib/action";
import { requirePermission } from "@/lib/session";
import { customerSchema } from "./schemas";
import { deleteCustomer, saveCustomer } from "./service";
import { searchCustomers } from "./queries";

export async function saveCustomerAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let id: string | undefined;
  try {
    const ctx = await requirePermission("customer.manage");
    const input = customerSchema.parse(Object.fromEntries(formData));
    id = (await saveCustomer(ctx, input))?.id;
    revalidatePath("/customers", "layout");
  } catch (err) {
    return toActionError(err);
  }
  redirect(`/customers/${id}`);
}

export async function deleteCustomerAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("customer.manage");
    await deleteCustomer(ctx, z.string().min(1).parse(formData.get("id")));
    revalidatePath("/customers", "layout");
  } catch (err) {
    return toActionError(err);
  }
  redirect("/customers");
}

export type PosCustomer = { id: string; name: string; phone: string | null; points: number };

/** POS: search customers by name or phone. */
export async function searchCustomersAction(q: string): Promise<PosCustomer[]> {
  const ctx = await requirePermission("customer.view");
  return searchCustomers(ctx.tenantId, z.string().max(80).parse(q));
}

/** POS: quick-create a customer from the cart (name + phone). */
export async function quickCreateCustomerAction(input: { name: string; phone?: string }): Promise<{ ok: true; customer: PosCustomer } | { ok: false; message: string }> {
  try {
    const ctx = await requirePermission("customer.manage");
    const c = await saveCustomer(ctx, customerSchema.parse(input));
    revalidatePath("/customers");
    return { ok: true, customer: c! };
  } catch (err) {
    const e = toActionError(err);
    const first = e?.fieldErrors ? Object.values(e.fieldErrors).flat().find(Boolean) : undefined;
    return { ok: false, message: first ?? e?.message ?? "Terjadi kesalahan" };
  }
}
