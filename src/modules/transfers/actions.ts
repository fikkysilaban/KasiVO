"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { toActionError, type ActionState } from "@/lib/action";
import { requirePermission } from "@/lib/session";
import { parseLinesForm } from "@/modules/inventory/schemas";
import { receiveTransferSchema, transferSchema } from "./schemas";
import { cancelTransfer, createTransfer, receiveTransfer } from "./service";

export async function createTransferAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let id: string;
  try {
    const ctx = await requirePermission("inventory.manage");
    id = (await createTransfer(ctx, parseLinesForm(transferSchema, formData))).id;
    revalidatePath("/transfers", "layout");
    revalidatePath("/inventory", "layout");
  } catch (err) {
    return toActionError(err);
  }
  redirect(`/transfers/${id}?sent=1`);
}

export async function receiveTransferAction(formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("inventory.manage");
    await receiveTransfer(ctx, parseLinesForm(receiveTransferSchema, formData));
    revalidatePath("/transfers", "layout");
    revalidatePath("/inventory", "layout");
    return { ok: true, message: "Barang diterima dan stok outlet bertambah" };
  } catch (err) {
    return toActionError(err);
  }
}

export async function cancelTransferAction(formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("inventory.manage");
    const { id } = z.object({ id: z.string().min(1) }).parse(Object.fromEntries(formData));
    await cancelTransfer(ctx, id);
    revalidatePath("/transfers", "layout");
    revalidatePath("/inventory", "layout");
    return { ok: true, message: "Transfer dibatalkan, stok kembali ke outlet asal" };
  } catch (err) {
    return toActionError(err);
  }
}
