import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { UserError } from "@/lib/errors";
import type { AppContext } from "@/lib/session";
import { Prisma } from "@/generated/prisma/client";
import { TX_OPTIONS } from "@/modules/tenancy/service";
import type { ProductInput } from "./schemas";
import { assertWithinLimit } from "@/modules/billing/service";

type Tx = Prisma.TransactionClient;

function audit(tx: Tx, ctx: AppContext, action: string, entityType: string, entityId: string, before?: unknown, after?: unknown) {
  return tx.auditLog.create({
    data: {
      tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action, entityType, entityId,
      before: before as object | undefined, after: after as object | undefined,
    },
  });
}

/** Turns unique-constraint violations into readable messages. */
export function mapUniqueError(err: unknown): never {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
    const target = JSON.stringify(err.meta ?? {});
    if (target.includes("sku")) throw new UserError("SKU sudah dipakai produk lain");
    if (target.includes("barcode")) throw new UserError("Barcode sudah dipakai produk lain");
    if (target.includes("name")) throw new UserError("Nama sudah dipakai");
  }
  throw err;
}

// ───────────── Categories ─────────────

export async function saveCategory(ctx: AppContext, input: { id?: string; name: string }) {
  try {
    return await prisma.$transaction(async (tx) => {
      // Postgres treats NULL parentId as distinct, so check top-level duplicates here.
      const dup = await tx.category.findFirst({
        where: { tenantId: ctx.tenantId, deletedAt: null, parentId: null, name: { equals: input.name, mode: "insensitive" }, NOT: input.id ? { id: input.id } : undefined },
        select: { id: true },
      });
      if (dup) throw new UserError("Nama kategori sudah dipakai");
      if (input.id) {
        const cur = await tx.category.findFirst({ where: { id: input.id, tenantId: ctx.tenantId, deletedAt: null } });
        if (!cur) throw new UserError("Kategori tidak ditemukan");
        await tx.category.update({ where: { id: cur.id }, data: { name: input.name } });
        await audit(tx, ctx, "category.update", "Category", cur.id, { name: cur.name }, { name: input.name });
        return cur.id;
      }
      const c = await tx.category.create({ data: { tenantId: ctx.tenantId, name: input.name } });
      await audit(tx, ctx, "category.create", "Category", c.id, undefined, { name: input.name });
      return c.id;
    }, TX_OPTIONS);
  } catch (err) {
    mapUniqueError(err);
  }
}

export async function deleteCategory(ctx: AppContext, id: string) {
  return prisma.$transaction(async (tx) => {
    const cur = await tx.category.findFirst({ where: { id, tenantId: ctx.tenantId, deletedAt: null } });
    if (!cur) throw new UserError("Kategori tidak ditemukan");
    // Products keep working without a category.
    await tx.product.updateMany({ where: { tenantId: ctx.tenantId, categoryId: id }, data: { categoryId: null } });
    await tx.category.delete({ where: { id } });
    await audit(tx, ctx, "category.delete", "Category", id, { name: cur.name });
  }, TX_OPTIONS);
}

// ───────────── Products ─────────────

function skuPrefix(name: string) {
  const letters = name.toUpperCase().normalize("NFKD").replace(/[^A-Z0-9]/g, "");
  return (letters.slice(0, 3) || "PRD").padEnd(3, "X");
}

async function uniqueSku(tx: Tx, tenantId: string, name: string, taken: Set<string>) {
  for (let i = 0; i < 10; i++) {
    const sku = `${skuPrefix(name)}-${randomBytes(3).toString("hex").toUpperCase().slice(0, 5)}`;
    if (taken.has(sku)) continue;
    const exists = await tx.productVariant.findFirst({ where: { tenantId, sku }, select: { id: true } });
    if (!exists) {
      taken.add(sku);
      return sku;
    }
  }
  throw new UserError("Gagal membuat SKU otomatis, isi SKU secara manual");
}

async function assertCategory(tx: Tx, ctx: AppContext, categoryId?: string) {
  if (!categoryId) return null;
  const c = await tx.category.findFirst({ where: { id: categoryId, tenantId: ctx.tenantId, deletedAt: null }, select: { id: true } });
  if (!c) throw new UserError("Kategori tidak ditemukan");
  return c.id;
}

/** Creates options/values; returns a lookup "optionIndex|value" → optionValueId. */
async function createOptions(tx: Tx, productId: string, options: ProductInput["options"]) {
  const lookup = new Map<string, string>();
  for (const [i, opt] of options.entries()) {
    const o = await tx.productOption.create({
      data: { productId, name: opt.name, sortOrder: i, values: { create: opt.values.map((value, j) => ({ value, sortOrder: j })) } },
      include: { values: true },
    });
    for (const v of o.values) lookup.set(`${i}|${v.value}`, v.id);
  }
  return lookup;
}

function variantName(values: string[]) {
  return values.length ? values.join(" / ") : null;
}

/** PROD-01..12: creates a product with its default variant or variant grid in one transaction. */
export async function createProduct(ctx: AppContext, input: ProductInput) {
  if (!ctx.permissions.has("product.cost.view")) input = { ...input, variants: input.variants.map((v) => ({ ...v, costPrice: "0.00" })) };
  try {
    return await prisma.$transaction(async (tx) => {
      if (input.status !== "ARCHIVED") await assertWithinLimit(tx, ctx.tenantId, "products");
      const categoryId = await assertCategory(tx, ctx, input.categoryId);
      const product = await tx.product.create({
        data: {
          tenantId: ctx.tenantId, categoryId, name: input.name, description: input.description ?? null, unit: input.unit,
          status: input.status, hasVariants: input.hasVariants, trackStock: input.trackStock,
          allowNegativeStock: input.allowNegativeStock, taxable: input.taxable,
        },
      });
      const lookup = input.hasVariants ? await createOptions(tx, product.id, input.options) : new Map<string, string>();
      const taken = new Set<string>();
      for (const [i, v] of input.variants.entries()) {
        const sku = v.sku?.toUpperCase() ?? (await uniqueSku(tx, ctx.tenantId, input.name, taken));
        const variant = await tx.productVariant.create({
          data: {
            tenantId: ctx.tenantId, productId: product.id, name: input.hasVariants ? variantName(v.values) : null,
            sku, barcode: v.barcode ?? null, costPrice: v.costPrice, sellingPrice: v.sellingPrice,
            isDefault: i === 0, isActive: v.isActive,
            optionValues: input.hasVariants ? { create: v.values.map((val, oi) => ({ optionValueId: lookup.get(`${oi}|${val}`)! })) } : undefined,
          },
        });
        if (input.trackStock)
          await tx.stockLevel.create({
            data: { tenantId: ctx.tenantId, outletId: ctx.activeOutletId, variantId: variant.id, quantity: 0, reorderPoint: input.reorderPoint },
          });
      }
      await audit(tx, ctx, "product.create", "Product", product.id, undefined, {
        name: input.name, variants: input.variants.map((v) => ({ values: v.values, sellingPrice: v.sellingPrice, costPrice: v.costPrice })),
      });
      return product.id;
    }, TX_OPTIONS);
  } catch (err) {
    mapUniqueError(err);
  }
}

/**
 * Updates a product. Existing variants are matched by id; new combinations are added;
 * variants missing from the input are deactivated (never deleted: sales history references them).
 * Price changes are written to PriceHistory and the audit log.
 */
export async function updateProduct(ctx: AppContext, productId: string, input: ProductInput) {
  try {
    return await prisma.$transaction(async (tx) => {
      const cur = await tx.product.findFirst({
        where: { id: productId, tenantId: ctx.tenantId, deletedAt: null },
        include: { variants: { where: { deletedAt: null } }, options: { include: { values: true }, orderBy: { sortOrder: "asc" } } },
      });
      if (!cur) throw new UserError("Produk tidak ditemukan");
      if (cur.hasVariants !== input.hasVariants) throw new UserError("Mode varian tidak dapat diubah setelah produk dibuat");
      const categoryId = await assertCategory(tx, ctx, input.categoryId);

      await tx.product.update({
        where: { id: cur.id },
        data: {
          categoryId, name: input.name, description: input.description ?? null, unit: input.unit, status: input.status,
          trackStock: input.trackStock, allowNegativeStock: input.allowNegativeStock, taxable: input.taxable,
        },
      });

      // Options: add new values (and new options) so new combinations can be created.
      const lookup = new Map<string, string>();
      if (input.hasVariants) {
        for (const [i, opt] of input.options.entries()) {
          let option = cur.options[i];
          if (!option) {
            option = await tx.productOption.create({ data: { productId: cur.id, name: opt.name, sortOrder: i }, include: { values: true } });
          } else if (option.name !== opt.name) {
            await tx.productOption.update({ where: { id: option.id }, data: { name: opt.name } });
          }
          for (const [j, value] of opt.values.entries()) {
            let ov = option.values.find((x) => x.value === value);
            if (!ov) ov = await tx.productOptionValue.create({ data: { optionId: option.id, value, sortOrder: j } });
            lookup.set(`${i}|${value}`, ov.id);
          }
        }
      }

      const taken = new Set<string>();
      const keep = new Set<string>();
      const priceChanges: unknown[] = [];
      for (const v of input.variants) {
        const existing = v.id ? cur.variants.find((x) => x.id === v.id) : undefined;
        if (v.id && !existing) throw new UserError("Varian tidak ditemukan");
        // Users who cannot see cost prices cannot change them either.
        if (!ctx.permissions.has("product.cost.view")) v.costPrice = existing ? existing.costPrice.toFixed(2) : "0.00";
        if (existing) {
          keep.add(existing.id);
          const costChanged = !existing.costPrice.equals(v.costPrice);
          const sellChanged = !existing.sellingPrice.equals(v.sellingPrice);
          await tx.productVariant.update({
            where: { id: existing.id },
            data: {
              sku: v.sku?.toUpperCase() ?? existing.sku, barcode: v.barcode ?? null,
              costPrice: v.costPrice, sellingPrice: v.sellingPrice, isActive: v.isActive,
            },
          });
          if (costChanged || sellChanged) {
            await tx.priceHistory.create({
              data: {
                tenantId: ctx.tenantId, variantId: existing.id, changedById: ctx.membershipId,
                oldCostPrice: existing.costPrice, newCostPrice: v.costPrice,
                oldSellingPrice: existing.sellingPrice, newSellingPrice: v.sellingPrice,
              },
            });
            priceChanges.push({ variantId: existing.id, sku: existing.sku, from: { cost: existing.costPrice.toFixed(2), sell: existing.sellingPrice.toFixed(2) }, to: { cost: v.costPrice, sell: v.sellingPrice } });
          }
        } else {
          const created = await tx.productVariant.create({
            data: {
              tenantId: ctx.tenantId, productId: cur.id, name: input.hasVariants ? variantName(v.values) : null,
              sku: v.sku?.toUpperCase() ?? (await uniqueSku(tx, ctx.tenantId, input.name, taken)),
              barcode: v.barcode ?? null, costPrice: v.costPrice, sellingPrice: v.sellingPrice, isActive: v.isActive,
              optionValues: input.hasVariants ? { create: v.values.map((val, oi) => ({ optionValueId: lookup.get(`${oi}|${val}`)! })) } : undefined,
            },
          });
          keep.add(created.id);
        }
      }
      const removed = cur.variants.filter((x) => !keep.has(x.id) && x.isActive);
      if (removed.length) await tx.productVariant.updateMany({ where: { id: { in: removed.map((r) => r.id) } }, data: { isActive: false } });

      // Reorder point for the active outlet.
      if (input.trackStock) {
        for (const id of keep)
          await tx.stockLevel.upsert({
            where: { outletId_variantId: { outletId: ctx.activeOutletId, variantId: id } },
            create: { tenantId: ctx.tenantId, outletId: ctx.activeOutletId, variantId: id, quantity: 0, reorderPoint: input.reorderPoint },
            update: { reorderPoint: input.reorderPoint },
          });
      }

      await audit(tx, ctx, priceChanges.length ? "product.price.update" : "product.update", "Product", cur.id,
        { name: cur.name, status: cur.status }, { name: input.name, status: input.status, priceChanges, deactivatedVariants: removed.map((r) => r.sku) });
    }, TX_OPTIONS);
  } catch (err) {
    mapUniqueError(err);
  }
}

export async function setProductStatus(ctx: AppContext, productId: string, status: "ACTIVE" | "INACTIVE" | "ARCHIVED") {
  return prisma.$transaction(async (tx) => {
    const cur = await tx.product.findFirst({ where: { id: productId, tenantId: ctx.tenantId, deletedAt: null } });
    if (!cur) throw new UserError("Produk tidak ditemukan");
    if (cur.status === "ARCHIVED" && status !== "ARCHIVED") await assertWithinLimit(tx, ctx.tenantId, "products");
    await tx.product.update({ where: { id: cur.id }, data: { status } });
    await audit(tx, ctx, "product.status.update", "Product", cur.id, { status: cur.status }, { status });
  }, TX_OPTIONS);
}
