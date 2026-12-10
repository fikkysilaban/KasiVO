"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { toActionError, type ActionState } from "@/lib/action";
import { requirePermission } from "@/lib/session";
import { parseLinesForm } from "@/modules/inventory/schemas";
import { purchaseOrderSchema, receiveSchema, supplierSchema } from "./schemas";
import { changePurchaseOrderStatus, deleteSupplier, receivePurchaseOrder, savePurchaseOrder, saveSupplier } from "./service";

export async function saveSupplierAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let id: string;
  try {
    const ctx = await requirePermission("supplier.manage");
    id = (await saveSupplier(ctx, supplierSchema.parse(Object.fromEntries(formData)))).id;
    revalidatePath("/suppliers", "layout");
  } catch (err) {
    return toActionError(err);
  }
  redirect(`/suppliers/${id}?saved=1`);
}

export async function deleteSupplierAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("supplier.manage");
    await deleteSupplier(ctx, z.string().min(1).parse(formData.get("id")));
    revalidatePath("/suppliers", "layout");
  } catch (err) {
    return toActionError(err);
  }
  redirect("/suppliers");
}

export async function savePurchaseOrderAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let id: string;
  try {
    const ctx = await requirePermission("purchase.manage");
    id = (await savePurchaseOrder(ctx, parseLinesForm(purchaseOrderSchema, formData))).id;
    revalidatePath("/purchase-orders", "layout");
  } catch (err) {
    return toActionError(err);
  }
  redirect(`/purchase-orders/${id}`);
}

const STATUS_MESSAGES = { order: "PO ditandai sudah dipesan", cancel: "PO dibatalkan", close: "PO diselesaikan" } as const;

export async function changePurchaseOrderStatusAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("purchase.manage");
    const { id, action } = z.object({ id: z.string().min(1), action: z.enum(["order", "cancel", "close"]) }).parse(Object.fromEntries(formData));
    await changePurchaseOrderStatus(ctx, id, action);
    revalidatePath("/purchase-orders", "layout");
    return { ok: true, message: STATUS_MESSAGES[action] };
  } catch (err) {
    return toActionError(err);
  }
}

export async function receivePurchaseOrderAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("purchase.manage");
    const r = await receivePurchaseOrder(ctx, parseLinesForm(receiveSchema, formData));
    revalidatePath("/purchase-orders", "layout");
    revalidatePath("/inventory", "layout");
    revalidatePath("/products", "layout");
    return { ok: true, message: r.status === "RECEIVED" ? "Barang diterima. PO selesai." : "Penerimaan sebagian dicatat" };
  } catch (err) {
    return toActionError(err);
  }
}
