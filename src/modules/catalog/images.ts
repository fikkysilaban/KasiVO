/** Product images (PROD-06): JPEG/PNG/WebP up to 2 MB, stored in Vercel Blob. */
import { randomBytes } from "node:crypto";
import { del, put } from "@vercel/blob";
import { prisma } from "@/lib/db";
import { UserError } from "@/lib/errors";
import type { AppContext } from "@/lib/session";
import { sniffImageType } from "./image-type";

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

export const imagesEnabled = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

async function findProduct(ctx: AppContext, productId: string) {
  const p = await prisma.product.findFirst({ where: { id: productId, tenantId: ctx.tenantId, deletedAt: null }, select: { id: true, imageUrl: true } });
  if (!p) throw new UserError("Produk tidak ditemukan");
  return p;
}

async function deleteBlob(url: string | null) {
  if (!url) return;
  try {
    await del(url);
  } catch (err) {
    // The product no longer points to it; an orphaned file is harmless.
    console.error("[blob-delete]", err instanceof Error ? err.message : err);
  }
}

export async function uploadProductImage(ctx: AppContext, productId: string, file: File) {
  if (!imagesEnabled()) throw new UserError("Penyimpanan gambar belum diaktifkan untuk aplikasi ini");
  if (!(file instanceof File) || file.size === 0) throw new UserError("Pilih file gambar");
  if (file.size > MAX_IMAGE_BYTES) throw new UserError("Ukuran gambar maksimal 2 MB");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImageType(bytes);
  if (!type) throw new UserError("Format gambar harus JPG, PNG, atau WebP");
  const product = await findProduct(ctx, productId);

  const blob = await put(`tenants/${ctx.tenantId}/products/${product.id}-${randomBytes(6).toString("hex")}.${type.ext}`, Buffer.from(bytes), {
    access: "public", contentType: type.mime, addRandomSuffix: false,
  });
  await prisma.$transaction([
    prisma.product.update({ where: { id: product.id }, data: { imageUrl: blob.url } }),
    prisma.auditLog.create({
      data: { tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action: "product.image.update", entityType: "Product", entityId: product.id, before: { imageUrl: product.imageUrl }, after: { imageUrl: blob.url } },
    }),
  ]);
  await deleteBlob(product.imageUrl);
  return blob.url;
}

export async function removeProductImage(ctx: AppContext, productId: string) {
  const product = await findProduct(ctx, productId);
  if (!product.imageUrl) return;
  await prisma.$transaction([
    prisma.product.update({ where: { id: product.id }, data: { imageUrl: null } }),
    prisma.auditLog.create({
      data: { tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action: "product.image.update", entityType: "Product", entityId: product.id, before: { imageUrl: product.imageUrl }, after: { imageUrl: null } },
    }),
  ]);
  await deleteBlob(product.imageUrl);
}
