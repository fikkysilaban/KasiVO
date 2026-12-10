"use server";
import { revalidatePath } from "next/cache";
import { toActionError, type ActionState } from "@/lib/action";
import { requirePermission } from "@/lib/session";
import { createMemberSchema, formToObject, resetPasswordSchema, updateMemberSchema } from "./schemas";
import { createMember, resetMemberPassword, setMemberActive, updateMember } from "./service";

const PATH = "/settings/users";

export async function createMemberAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("employee.manage");
    await createMember(ctx, createMemberSchema.parse(formToObject(formData)));
    revalidatePath(PATH);
    return { ok: true, message: "Pengguna berhasil ditambahkan" };
  } catch (err) {
    return toActionError(err);
  }
}

export async function updateMemberAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("employee.manage");
    await updateMember(ctx, updateMemberSchema.parse(formToObject(formData)));
    revalidatePath(PATH);
    return { ok: true, message: "Hak akses diperbarui" };
  } catch (err) {
    return toActionError(err);
  }
}

export async function setMemberActiveAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("employee.manage");
    const id = String(formData.get("membershipId") ?? "");
    const active = formData.get("active") === "true";
    await setMemberActive(ctx, id, active);
    revalidatePath(PATH);
    return { ok: true, message: active ? "Pengguna diaktifkan" : "Pengguna dinonaktifkan" };
  } catch (err) {
    return toActionError(err);
  }
}

export async function resetPasswordAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("employee.manage");
    await resetMemberPassword(ctx, resetPasswordSchema.parse(formToObject(formData)));
    return { ok: true, message: "Kata sandi diatur ulang, sesi pengguna diakhiri" };
  } catch (err) {
    return toActionError(err);
  }
}
