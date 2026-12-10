"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { toActionError, type ActionState } from "@/lib/action";
import { requirePermission } from "@/lib/session";
import { expenseCategorySchema, expenseSchema } from "./schemas";
import { addExpenseCategory, deleteExpense, deleteExpenseCategory, saveExpense } from "./service";

export async function saveExpenseAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("expense.manage");
    const raw = Object.fromEntries([...formData.entries()].filter(([, v]) => typeof v === "string"));
    const input = expenseSchema.parse(raw);
    const photo = formData.get("photo");
    await saveExpense(ctx, input, photo instanceof File ? photo : null);
    revalidatePath("/expenses", "layout");
    revalidatePath("/dashboard");
    return { ok: true, message: input.id ? "Biaya diperbarui" : "Biaya dicatat" };
  } catch (err) {
    return toActionError(err);
  }
}

export async function deleteExpenseAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("expense.manage");
    await deleteExpense(ctx, z.string().min(1).parse(formData.get("id")));
    revalidatePath("/expenses", "layout");
    return { ok: true, message: "Biaya dihapus" };
  } catch (err) {
    return toActionError(err);
  }
}

export async function addExpenseCategoryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("expense.manage");
    await addExpenseCategory(ctx, expenseCategorySchema.parse(Object.fromEntries(formData)).name);
    revalidatePath("/expenses", "layout");
    return { ok: true, message: "Kategori ditambahkan" };
  } catch (err) {
    return toActionError(err);
  }
}

export async function deleteExpenseCategoryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("expense.manage");
    await deleteExpenseCategory(ctx, z.string().min(1).parse(formData.get("id")));
    revalidatePath("/expenses", "layout");
    return { ok: true, message: "Kategori dihapus" };
  } catch (err) {
    return toActionError(err);
  }
}
