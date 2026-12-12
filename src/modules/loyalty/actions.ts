"use server";
import { revalidatePath } from "next/cache";
import { toActionError, type ActionState } from "@/lib/action";
import { requirePermission } from "@/lib/session";
import { adjustPointsSchema, loyaltySettingsSchema } from "./schemas";
import { adjustPoints, saveLoyaltySettings } from "./service";

export async function saveLoyaltySettingsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("settings.manage");
    await saveLoyaltySettings(ctx, loyaltySettingsSchema.parse(Object.fromEntries(formData)));
    revalidatePath("/", "layout");
    return { ok: true, message: "Pengaturan poin disimpan" };
  } catch (err) {
    return toActionError(err);
  }
}

export async function adjustPointsAction(formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("customer.manage");
    const input = adjustPointsSchema.parse(Object.fromEntries(formData));
    const applied = await adjustPoints(ctx, input);
    revalidatePath("/customers", "layout");
    return { ok: true, message: `Poin ${applied > 0 ? "ditambah" : "dikurangi"} ${Math.abs(applied)}` };
  } catch (err) {
    return toActionError(err);
  }
}
