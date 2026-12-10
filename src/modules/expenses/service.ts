/** Operating expenses (BIZ-04) with an optional receipt photo in Vercel Blob. */
import "server-only";
import { randomBytes } from "node:crypto";
import { del, put } from "@vercel/blob";
import { prisma } from "@/lib/db";
import { UserError } from "@/lib/errors";
import type { AppContext } from "@/lib/session";
import { TX_OPTIONS } from "@/modules/tenancy/service";
import { imagesEnabled, MAX_IMAGE_BYTES } from "@/modules/catalog/images";
import { sniffImageType } from "@/modules/catalog/image-type";
import { DEFAULT_EXPENSE_CATEGORIES, type ExpenseInput } from "./schemas";

/** First visit seeds the usual UMKM categories; the business can add or remove its own. */
export async function ensureExpenseCategories(tenantId: string) {
  const n = await prisma.expenseCategory.count({ where: { tenantId } });
  if (n === 0) await prisma.expenseCategory.createMany({ data: DEFAULT_EXPENSE_CATEGORIES.map((name) => ({ tenantId, name })), skipDuplicates: true });
}

export async function addExpenseCategory(ctx: AppContext, name: string) {
  const existing = await prisma.expenseCategory.findUnique({ where: { tenantId_name: { tenantId: ctx.tenantId, name } } });
  if (existing && !existing.deletedAt) throw new UserError("Kategori dengan nama ini sudah ada");
  const c = existing
    ? await prisma.expenseCategory.update({ where: { id: existing.id }, data: { deletedAt: null } })
    : await prisma.expenseCategory.create({ data: { tenantId: ctx.tenantId, name } });
  await prisma.auditLog.create({ data: { tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action: "expense.category.create", entityType: "ExpenseCategory", entityId: c.id, after: { name } } });
  return c;
}

export async function deleteExpenseCategory(ctx: AppContext, id: string) {
  const c = await prisma.expenseCategory.findFirst({ where: { id, tenantId: ctx.tenantId, deletedAt: null } });
  if (!c) throw new UserError("Kategori tidak ditemukan");
  // Past expenses keep their category; it just stops being offered.
  await prisma.$transaction([
    prisma.expenseCategory.update({ where: { id }, data: { deletedAt: new Date() } }),
    prisma.auditLog.create({ data: { tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action: "expense.category.delete", entityType: "ExpenseCategory", entityId: id, before: { name: c.name } } }),
  ]);
}

async function storePhoto(ctx: AppContext, file: File) {
  if (!imagesEnabled()) throw new UserError("Penyimpanan foto belum diaktifkan untuk aplikasi ini");
  if (file.size > MAX_IMAGE_BYTES) throw new UserError("Ukuran foto maksimal 2 MB");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImageType(bytes);
  if (!type) throw new UserError("Foto nota harus JPG, PNG, atau WebP");
  // Unguessable path: the Blob store is public, so the URL itself is the only key.
  const blob = await put(`tenants/${ctx.tenantId}/expenses/${randomBytes(16).toString("hex")}.${type.ext}`, Buffer.from(bytes), {
    access: "public", contentType: type.mime, addRandomSuffix: false,
  });
  return blob.url;
}

async function deletePhoto(url: string | null | undefined) {
  if (!url) return;
  try {
    await del(url);
  } catch (err) {
    console.error("[blob-delete]", err instanceof Error ? err.message : err);
  }
}

export async function saveExpense(ctx: AppContext, input: ExpenseInput, photo: File | null) {
  const category = await prisma.expenseCategory.findFirst({ where: { id: input.categoryId, tenantId: ctx.tenantId }, select: { id: true, deletedAt: true } });
  if (!category) throw new UserError("Kategori tidak ditemukan");
  const current = input.id ? await prisma.expense.findFirst({ where: { id: input.id, tenantId: ctx.tenantId, deletedAt: null } }) : null;
  if (input.id && (!current || (current.outletId && !ctx.outlets.some((o) => o.id === current.outletId)))) throw new UserError("Biaya tidak ditemukan");
  if (!current && category.deletedAt) throw new UserError("Kategori ini sudah dihapus");

  const newUrl = photo && photo.size > 0 ? await storePhoto(ctx, photo) : null;
  const attachmentUrl = newUrl ?? (input.removePhoto ? null : current?.attachmentUrl ?? null);
  const data = {
    businessDate: new Date(`${input.businessDate}T00:00:00.000Z`), categoryId: category.id, amount: input.amount,
    method: input.method, description: input.description, attachmentUrl,
  };
  try {
    const saved = await prisma.$transaction(async (tx) => {
      const e = current
        ? await tx.expense.update({ where: { id: current.id }, data })
        : await tx.expense.create({ data: { ...data, tenantId: ctx.tenantId, outletId: ctx.activeOutletId, createdById: ctx.membershipId } });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action: current ? "expense.update" : "expense.create", entityType: "Expense", entityId: e.id,
          before: current ? { amount: current.amount.toFixed(2), description: current.description, businessDate: current.businessDate.toISOString().slice(0, 10) } : undefined,
          after: { amount: input.amount, description: input.description, businessDate: input.businessDate, photo: Boolean(attachmentUrl) },
        },
      });
      return e;
    }, TX_OPTIONS);
    if (current?.attachmentUrl && current.attachmentUrl !== attachmentUrl) await deletePhoto(current.attachmentUrl);
    return saved;
  } catch (err) {
    await deletePhoto(newUrl);
    throw err;
  }
}

/** Soft delete; the photo is kept so the audit trail still has the evidence. */
export async function deleteExpense(ctx: AppContext, id: string) {
  const e = await prisma.expense.findFirst({ where: { id, tenantId: ctx.tenantId, deletedAt: null } });
  if (!e || (e.outletId && !ctx.outlets.some((o) => o.id === e.outletId))) throw new UserError("Biaya tidak ditemukan");
  await prisma.$transaction([
    prisma.expense.update({ where: { id }, data: { deletedAt: new Date() } }),
    prisma.auditLog.create({
      data: { tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action: "expense.delete", entityType: "Expense", entityId: id, before: { amount: e.amount.toFixed(2), description: e.description, attachmentUrl: e.attachmentUrl } },
    }),
  ]);
}

