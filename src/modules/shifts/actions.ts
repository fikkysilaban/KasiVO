"use server";
import { revalidatePath } from "next/cache";
import { toActionError, type ActionState } from "@/lib/action";
import { requirePermission } from "@/lib/session";
import { closeShiftSchema, openShiftSchema } from "./schemas";
import { closeShift, openShift } from "./service";

export async function openShiftAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("pos.sale.create");
    await openShift(ctx, openShiftSchema.parse(Object.fromEntries(formData)).openingCash);
    revalidatePath("/pos");
    revalidatePath("/shifts");
    return { ok: true, message: "Shift dibuka. Selamat bekerja!" };
  } catch (err) {
    return toActionError(err);
  }
}

export async function closeShiftAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("pos.sale.create");
    await closeShift(ctx, closeShiftSchema.parse(Object.fromEntries(formData)));
    revalidatePath("/pos");
    revalidatePath("/shifts", "layout");
    return { ok: true, message: "Shift ditutup" };
  } catch (err) {
    return toActionError(err);
  }
}
