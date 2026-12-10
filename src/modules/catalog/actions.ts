"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { toActionError, type ActionState } from "@/lib/action";
import { requirePermission } from "@/lib/session";
import { categorySchema, parseProductForm } from "./schemas";
import { createProduct, deleteCategory, saveCategory, setProductStatus, updateProduct } from "./service";
import { removeProductImage, uploadProductImage } from "./images";

export async function saveProductAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let id: string | undefined;
  try {
    const ctx = await requirePermission("product.manage");
    const input = parseProductForm(formData);
    const existingId = String(formData.get("id") ?? "");
    if (existingId) {
      await updateProduct(ctx, existingId, input);
      id = existingId;
    } else {
      id = await createProduct(ctx, input);
    }
    revalidatePath("/products");
  } catch (err) {
    return toActionError(err);
  }
  redirect(`/products?saved=${id}`);
}

const statusSchema = z.object({ id: z.string().min(1), status: z.enum(["ACTIVE", "INACTIVE", "ARCHIVED"]) });

export async function setProductStatusAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("product.manage");
    const { id, status } = statusSchema.parse(Object.fromEntries(formData));
    await setProductStatus(ctx, id, status);
    revalidatePath("/products");
    return { ok: true, message: status === "ACTIVE" ? "Produk diaktifkan" : status === "INACTIVE" ? "Produk dinonaktifkan" : "Produk diarsipkan" };
  } catch (err) {
    return toActionError(err);
  }
}

export async function saveCategoryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("product.manage");
    const input = categorySchema.parse({ id: formData.get("id") || undefined, name: formData.get("name") });
    await saveCategory(ctx, input);
    revalidatePath("/products", "layout");
    return { ok: true, message: input.id ? "Kategori diperbarui" : "Kategori ditambahkan" };
  } catch (err) {
    return toActionError(err);
  }
}

export async function deleteCategoryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("product.manage");
    await deleteCategory(ctx, z.string().min(1).parse(formData.get("id")));
    revalidatePath("/products", "layout");
    return { ok: true, message: "Kategori dihapus" };
  } catch (err) {
    return toActionError(err);
  }
}

export async function uploadProductImageAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("product.manage");
    const id = z.string().min(1).parse(formData.get("productId"));
    await uploadProductImage(ctx, id, formData.get("image") as File);
    revalidatePath(`/products/${id}`);
    revalidatePath("/products");
    revalidatePath("/pos");
    return { ok: true, message: "Gambar produk disimpan" };
  } catch (err) {
    return toActionError(err);
  }
}

export async function removeProductImageAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("product.manage");
    const id = z.string().min(1).parse(formData.get("productId"));
    await removeProductImage(ctx, id);
    revalidatePath(`/products/${id}`);
    revalidatePath("/products");
    revalidatePath("/pos");
    return { ok: true, message: "Gambar produk dihapus" };
  } catch (err) {
    return toActionError(err);
  }
}

export type ImportActionState = { ok: boolean; message?: string; created?: number; updated?: number; errors?: { row: number; message: string }[] };

export async function importProductsAction(formData: FormData): Promise<ImportActionState> {
  try {
    const ctx = await requirePermission("product.manage");
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) return { ok: false, message: "Pilih file .xlsx atau .csv terlebih dahulu" };
    const { importProducts } = await import("./transfer");
    const r = await importProducts(ctx, file);
    if (r.errors.length) return { ok: false, message: "Tidak ada produk yang diimpor. Perbaiki baris berikut lalu unggah ulang.", errors: r.errors };
    revalidatePath("/products");
    return { ok: true, message: `Impor selesai: ${r.created} produk baru, ${r.updated} produk diperbarui`, created: r.created, updated: r.updated };
  } catch (err) {
    const e = toActionError(err);
    return { ok: false, message: e?.message };
  }
}
