"use server";
import { revalidatePath } from "next/cache";
import { toActionError, type ActionState } from "@/lib/action";
import { requireContext, requirePermission } from "@/lib/session";
import { prisma } from "@/lib/db";
import { createMemberSchema, formToObject, memberPinSchema, memberProfileSchema, ownPinSchema, resetPasswordSchema, updateMemberSchema } from "./schemas";
import { createMember, resetMemberPassword, setMemberActive, setMemberPin, setOwnPin, updateMember, updateMemberProfile } from "./service";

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

export async function updateMemberProfileAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("employee.manage");
    await updateMemberProfile(ctx, memberProfileSchema.parse(formToObject(formData)));
    revalidatePath(PATH);
    return { ok: true, message: "Profil karyawan disimpan" };
  } catch (err) {
    return toActionError(err);
  }
}

export async function setMemberPinAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("employee.manage");
    const input = memberPinSchema.parse(formToObject(formData));
    await setMemberPin(ctx, input);
    revalidatePath(PATH);
    return { ok: true, message: input.pin ? "PIN disimpan" : "PIN dihapus" };
  } catch (err) {
    return toActionError(err);
  }
}

export async function setOwnPinAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requireContext();
    await setOwnPin(ctx, ownPinSchema.parse(formToObject(formData)));
    revalidatePath("/profile");
    return { ok: true, message: "PIN Anda disimpan" };
  } catch (err) {
    return toActionError(err);
  }
}

/** Audit entry after the browser turned 2FA on or off through Better Auth; the state is read from the database, not trusted from the client. */
export async function recordTwoFactorAction(): Promise<void> {
  const ctx = await requireContext();
  const u = await prisma.user.findUnique({ where: { id: ctx.userId }, select: { twoFactorEnabled: true } });
  await prisma.auditLog.create({
    data: { tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action: u?.twoFactorEnabled ? "user.2fa.enable" : "user.2fa.disable", entityType: "User", entityId: ctx.userId },
  });
  revalidatePath("/", "layout");
}
