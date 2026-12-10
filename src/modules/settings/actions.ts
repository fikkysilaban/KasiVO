"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { toActionError, type ActionState } from "@/lib/action";
import { OUTLET_COOKIE, requireContext, requirePermission } from "@/lib/session";
import { storeSettingsSchema } from "./schemas";
import { updateStoreSettings } from "./service";

export async function updateStoreSettingsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("settings.manage");
    await updateStoreSettings(ctx, storeSettingsSchema.parse(Object.fromEntries(formData)));
    revalidatePath("/", "layout");
    return { ok: true, message: "Pengaturan toko disimpan" };
  } catch (err) {
    return toActionError(err);
  }
}

/** Outlet switcher: only outlets the member may access are accepted. */
export async function switchOutletAction(outletId: string) {
  const ctx = await requireContext();
  if (!ctx.outlets.some((o) => o.id === outletId)) return;
  (await cookies()).set(OUTLET_COOKIE, outletId, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365 });
  revalidatePath("/", "layout");
}
