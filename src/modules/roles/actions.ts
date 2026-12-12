"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { toActionError, type ActionState } from "@/lib/action";
import { requirePermission } from "@/lib/session";
import { roleSchema } from "./schemas";
import { deleteRole, saveRole } from "./service";

export async function saveRoleAction(formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("employee.manage");
    const input = roleSchema.parse({ id: formData.get("id") ?? undefined, name: formData.get("name"), permissions: formData.getAll("permissions") });
    await saveRole(ctx, input);
    revalidatePath("/settings", "layout");
    return { ok: true, message: input.id ? "Peran diperbarui" : "Peran dibuat" };
  } catch (err) {
    return toActionError(err);
  }
}

export async function deleteRoleAction(formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("employee.manage");
    const { id } = z.object({ id: z.string().min(1) }).parse(Object.fromEntries(formData));
    await deleteRole(ctx, id);
    revalidatePath("/settings", "layout");
    return { ok: true, message: "Peran dihapus" };
  } catch (err) {
    return toActionError(err);
  }
}
