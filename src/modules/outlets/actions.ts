"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { toActionError, type ActionState } from "@/lib/action";
import { requirePermission } from "@/lib/session";
import { outletSchema } from "./schemas";
import { saveOutlet, setOutletActive } from "./service";

export async function saveOutletAction(formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("settings.manage");
    const input = outletSchema.parse(Object.fromEntries(formData));
    await saveOutlet(ctx, input);
    revalidatePath("/", "layout");
    return { ok: true, message: input.id ? "Outlet diperbarui" : "Outlet ditambahkan" };
  } catch (err) {
    return toActionError(err);
  }
}

const activeSchema = z.object({ id: z.string().min(1), active: z.enum(["true", "false"]) });

export async function setOutletActiveAction(formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("settings.manage");
    const { id, active } = activeSchema.parse(Object.fromEntries(formData));
    await setOutletActive(ctx, id, active === "true");
    revalidatePath("/", "layout");
    return { ok: true, message: active === "true" ? "Outlet diaktifkan" : "Outlet dinonaktifkan" };
  } catch (err) {
    return toActionError(err);
  }
}
