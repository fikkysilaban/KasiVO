/**
 * Product import/export (PROD-11). Import accepts .xlsx or .csv (comma or semicolon) with the template's
 * columns. Every row is validated before anything is written: one bad row imports nothing.
 * Rows whose SKU already exists update prices and barcode; other rows create simple products.
 */
import "server-only";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/db";
import { UserError } from "@/lib/errors";
import type { AppContext } from "@/lib/session";
import { money } from "@/lib/money";
import { TX_OPTIONS } from "@/modules/tenancy/service";
import { applyStockMovement } from "@/modules/inventory/service";
import { quantityString, rupiahString } from "@/lib/zod-helpers";
import { productSchema, UNITS } from "./schemas";
import { createProduct } from "./service";
import { assertWithinLimit } from "@/modules/billing/service";

export const IMPORT_COLUMNS = [
  { key: "name", label: "Nama produk", hint: "Wajib" },
  { key: "sku", label: "SKU", hint: "Kosongkan untuk dibuat otomatis. Jika SKU sudah ada, harga diperbarui." },
  { key: "barcode", label: "Barcode", hint: "Opsional" },
  { key: "category", label: "Kategori", hint: "Dibuat otomatis jika belum ada" },
  { key: "unit", label: "Satuan", hint: UNITS.join(", ") },
  { key: "sellingPrice", label: "Harga jual", hint: "Wajib, angka" },
  { key: "costPrice", label: "Harga beli", hint: "Opsional, angka" },
  { key: "trackStock", label: "Lacak stok", hint: "Ya / Tidak (default Ya)" },
  { key: "initialStock", label: "Stok awal", hint: "Opsional, hanya untuk produk baru" },
  { key: "reorderPoint", label: "Batas minimum", hint: "Opsional" },
] as const;
type Key = (typeof IMPORT_COLUMNS)[number]["key"];
export const MAX_IMPORT_ROWS = 1000;
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
const HEADER = new Map<string, Key>(IMPORT_COLUMNS.flatMap((c) => [[norm(c.label), c.key], [norm(c.key), c.key]] as [string, Key][]));
HEADER.set("nama", "name");
HEADER.set("hargabeli", "costPrice");
HEADER.set("hargamodal", "costPrice");
HEADER.set("stok", "initialStock");

// ───────────── Export ─────────────

export async function exportProductsXlsx(ctx: AppContext) {
  const canCost = ctx.permissions.has("product.cost.view");
  const variants = await prisma.productVariant.findMany({
    where: { tenantId: ctx.tenantId, deletedAt: null, product: { deletedAt: null } },
    orderBy: [{ product: { name: "asc" } }, { createdAt: "asc" }],
    take: 20_000,
    select: {
      name: true, sku: true, barcode: true, sellingPrice: true, costPrice: true, isActive: true,
      product: { select: { name: true, unit: true, trackStock: true, status: true, category: { select: { name: true } } } },
      stockLevels: { where: { outletId: ctx.activeOutletId }, select: { quantity: true, reorderPoint: true } },
    },
  });
  const wb = new ExcelJS.Workbook();
  wb.creator = "KasiVO";
  const ws = wb.addWorksheet("Produk");
  ws.columns = [
    { header: "Nama produk", key: "name", width: 34 }, { header: "Varian", key: "variant", width: 18 }, { header: "SKU", key: "sku", width: 16 },
    { header: "Barcode", key: "barcode", width: 16 }, { header: "Kategori", key: "category", width: 18 }, { header: "Satuan", key: "unit", width: 9 },
    { header: "Harga jual", key: "sellingPrice", width: 14 }, ...(canCost ? [{ header: "Harga beli", key: "costPrice", width: 14 }] : []),
    { header: "Lacak stok", key: "trackStock", width: 11 }, { header: "Stok", key: "stock", width: 10 }, { header: "Batas minimum", key: "reorder", width: 14 },
    { header: "Status", key: "status", width: 12 },
  ];
  ws.getRow(1).font = { bold: true };
  for (const v of variants) {
    const sl = v.stockLevels[0];
    ws.addRow({
      name: v.product.name, variant: v.name ?? "", sku: v.sku, barcode: v.barcode ?? "", category: v.product.category?.name ?? "", unit: v.product.unit,
      sellingPrice: Number(v.sellingPrice), costPrice: Number(v.costPrice), trackStock: v.product.trackStock ? "Ya" : "Tidak",
      stock: v.product.trackStock ? Number(sl?.quantity ?? 0) : null, reorder: v.product.trackStock ? Number(sl?.reorderPoint ?? 0) : null,
      status: !v.isActive || v.product.status !== "ACTIVE" ? "Nonaktif" : "Aktif",
    });
  }
  for (const k of ["sellingPrice", "costPrice"]) if (ws.getColumn(k)) ws.getColumn(k).numFmt = '"Rp" #,##0';
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function importTemplateXlsx() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Produk");
  ws.columns = IMPORT_COLUMNS.map((c) => ({ header: c.label, key: c.key, width: Math.max(14, c.label.length + 4) }));
  ws.getRow(1).font = { bold: true };
  ws.addRow({ name: "Kopi Susu Gula Aren", sku: "", barcode: "", category: "Minuman", unit: "cup", sellingPrice: 18000, costPrice: 7000, trackStock: "Tidak", initialStock: "", reorderPoint: "" });
  ws.addRow({ name: "Gula Pasir 1kg", sku: "GULA-1KG", barcode: "8991234567890", category: "Sembako", unit: "pcs", sellingPrice: 17500, costPrice: 15000, trackStock: "Ya", initialStock: 24, reorderPoint: 5 });
  const help = wb.addWorksheet("Petunjuk");
  help.columns = [{ header: "Kolom", key: "label", width: 18 }, { header: "Keterangan", key: "hint", width: 80 }];
  help.getRow(1).font = { bold: true };
  for (const c of IMPORT_COLUMNS) help.addRow({ label: c.label, hint: c.hint });
  help.addRow({});
  help.addRow({ label: "Catatan", hint: "Hapus baris contoh sebelum mengimpor. Produk dengan varian dibuat lewat formulir produk." });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

// ───────────── Import ─────────────

function parseCsv(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const delim = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

async function readRows(file: File): Promise<string[][]> {
  if (file.size > MAX_IMPORT_BYTES) throw new UserError("Ukuran file maksimal 2 MB");
  const buf = Buffer.from(await file.arrayBuffer());
  const isZip = buf[0] === 0x50 && buf[1] === 0x4b;
  if (!isZip) return parseCsv(buf.toString("utf8").replace(/^﻿/, ""));
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
  } catch {
    throw new UserError("File Excel tidak bisa dibaca. Simpan sebagai .xlsx atau .csv lalu coba lagi.");
  }
  const ws = wb.worksheets[0];
  if (!ws) return [];
  const rows: string[][] = [];
  ws.eachRow({ includeEmpty: false }, (r) => {
    const vals: string[] = [];
    for (let c = 1; c <= Math.max(ws.columnCount, IMPORT_COLUMNS.length); c++) {
      const v = r.getCell(c).value;
      const s = v == null ? "" : typeof v === "object" && "result" in v ? String(v.result ?? "") : typeof v === "object" && "text" in v ? String(v.text) : String(v);
      vals.push(s);
    }
    rows.push(vals);
  });
  return rows;
}

export type ImportResult = { created: number; updated: number; errors: { row: number; message: string }[] };

const yes = (v: string) => !/^(tidak|no|n|false|0)$/i.test(v.trim());

export async function importProducts(ctx: AppContext, file: File): Promise<ImportResult> {
  const canCost = ctx.permissions.has("product.cost.view");
  const raw = (await readRows(file)).filter((r) => r.some((c) => c.trim() !== ""));
  if (raw.length < 2) throw new UserError("File kosong. Isi minimal satu baris produk di bawah judul kolom.");
  const header = raw[0].map((h) => HEADER.get(norm(h)));
  if (!header.includes("name") || !header.includes("sellingPrice")) throw new UserError("Kolom \"Nama produk\" dan \"Harga jual\" wajib ada. Gunakan templat dari KasiVO.");
  const body = raw.slice(1);
  if (body.length > MAX_IMPORT_ROWS) throw new UserError(`Maksimal ${MAX_IMPORT_ROWS} baris per impor`);

  const existing = await prisma.productVariant.findMany({ where: { tenantId: ctx.tenantId, deletedAt: null }, select: { id: true, sku: true, barcode: true, costPrice: true, sellingPrice: true } });
  const bySku = new Map(existing.map((v) => [v.sku.toUpperCase(), v]));
  const barcodeOwner = new Map(existing.filter((v) => v.barcode).map((v) => [v.barcode!, v.sku.toUpperCase()]));
  const errors: ImportResult["errors"] = [];
  const seenSku = new Set<string>(), seenBarcode = new Set<string>();
  type Parsed = { rowNo: number; name: string; sku?: string; barcode?: string; category?: string; unit: (typeof UNITS)[number]; sellingPrice: string; costPrice?: string; trackStock: boolean; initialStock?: string; reorderPoint: string };
  const parsed: Parsed[] = [];

  body.forEach((cells, i) => {
    const rowNo = i + 2;
    const get = (k: Key) => (cells[header.indexOf(k)] ?? "").trim();
    const fail = (message: string) => errors.push({ row: rowNo, message });
    const name = get("name");
    if (name.length < 2) return fail("Nama produk minimal 2 karakter");
    const price = rupiahString("Harga jual").safeParse(get("sellingPrice"));
    if (!price.success) return fail(`Harga jual "${get("sellingPrice")}" tidak valid`);
    const costRaw = header.includes("costPrice") ? get("costPrice") : "";
    const cost = costRaw ? rupiahString("Harga beli").safeParse(costRaw) : null;
    if (cost && !cost.success) return fail(`Harga beli "${costRaw}" tidak valid`);
    const unitRaw = (get("unit") || "pcs").toLowerCase();
    const unit = UNITS.find((u) => u === unitRaw);
    if (!unit) return fail(`Satuan "${unitRaw}" tidak dikenal. Pilihan: ${UNITS.join(", ")}`);
    const sku = get("sku").toUpperCase() || undefined;
    const barcode = get("barcode") || undefined;
    if (sku && !/^[A-Z0-9\-_.]+$/.test(sku)) return fail("SKU hanya boleh huruf, angka, - _ .");
    if (barcode && !/^[A-Za-z0-9\-_.]+$/.test(barcode)) return fail("Barcode hanya boleh huruf, angka, - _ .");
    if (sku && seenSku.has(sku)) return fail(`SKU ${sku} muncul lebih dari sekali di file`);
    if (barcode && seenBarcode.has(barcode)) return fail(`Barcode ${barcode} muncul lebih dari sekali di file`);
    if (barcode && barcodeOwner.has(barcode) && barcodeOwner.get(barcode) !== sku) return fail(`Barcode ${barcode} sudah dipakai produk lain`);
    const stockRaw = get("initialStock");
    const stock = stockRaw ? quantityString("Stok awal", { allowZero: true }).safeParse(stockRaw) : null;
    if (stock && !stock.success) return fail(`Stok awal "${stockRaw}" tidak valid`);
    const reorderRaw = get("reorderPoint");
    const reorder = reorderRaw ? quantityString("Batas minimum", { allowZero: true }).safeParse(reorderRaw) : null;
    if (reorder && !reorder.success) return fail(`Batas minimum "${reorderRaw}" tidak valid`);
    if (sku) seenSku.add(sku);
    if (barcode) seenBarcode.add(barcode);
    parsed.push({
      rowNo, name, sku, barcode, category: get("category") || undefined, unit, sellingPrice: price.data,
      costPrice: canCost && cost?.success ? cost.data : undefined, trackStock: header.includes("trackStock") ? yes(get("trackStock") || "ya") : true,
      initialStock: stock?.success ? stock.data : undefined, reorderPoint: reorder?.success ? reorder.data : "0.000",
    });
  });
  if (errors.length) return { created: 0, updated: 0, errors: errors.slice(0, 100) };

  // Plan limit: check the whole file up front so an import never stops halfway.
  const newCount = parsed.filter((p) => !(p.sku && bySku.has(p.sku))).length;
  if (newCount) await prisma.$transaction((tx) => assertWithinLimit(tx, ctx.tenantId, "products", newCount));

  // Categories: reuse by name (case-insensitive), create the missing ones.
  const cats = await prisma.category.findMany({ where: { tenantId: ctx.tenantId, deletedAt: null }, select: { id: true, name: true } });
  const catId = new Map(cats.map((c) => [c.name.toLowerCase(), c.id]));
  for (const name of new Set(parsed.map((p) => p.category).filter((c): c is string => Boolean(c)))) {
    if (!catId.has(name.toLowerCase())) {
      const c = await prisma.category.create({ data: { tenantId: ctx.tenantId, name: name.slice(0, 80) } });
      catId.set(name.toLowerCase(), c.id);
    }
  }

  const updates = parsed.filter((p) => p.sku && bySku.has(p.sku));
  const creates = parsed.filter((p) => !(p.sku && bySku.has(p.sku)));

  await prisma.$transaction(async (tx) => {
    for (const p of updates) {
      const v = bySku.get(p.sku!)!;
      const data = { sellingPrice: p.sellingPrice, ...(p.costPrice ? { costPrice: p.costPrice } : {}), ...(p.barcode ? { barcode: p.barcode } : {}) };
      await tx.productVariant.update({ where: { id: v.id }, data });
      const priceChanged = !money(v.sellingPrice).equals(p.sellingPrice) || (p.costPrice && !money(v.costPrice).equals(p.costPrice));
      if (priceChanged)
        await tx.priceHistory.create({
          data: {
            tenantId: ctx.tenantId, variantId: v.id, changedById: ctx.membershipId,
            oldSellingPrice: v.sellingPrice, newSellingPrice: p.sellingPrice, oldCostPrice: v.costPrice, newCostPrice: p.costPrice ?? v.costPrice,
          },
        });
    }
  }, TX_OPTIONS);

  let created = 0;
  for (const p of creates) {
    const id = await createProduct(ctx, productSchema.parse({
      name: p.name, categoryId: p.category ? catId.get(p.category.toLowerCase()) : undefined, unit: p.unit, status: "ACTIVE",
      trackStock: p.trackStock, taxable: true, reorderPoint: p.reorderPoint,
      variants: [{ values: [], sku: p.sku, barcode: p.barcode, sellingPrice: p.sellingPrice, costPrice: p.costPrice ?? "0" }],
    }));
    created++;
    if (id && p.trackStock && p.initialStock && Number(p.initialStock) > 0) {
      const v = await prisma.productVariant.findFirstOrThrow({ where: { productId: id }, select: { id: true, costPrice: true } });
      await prisma.$transaction((tx) => applyStockMovement(tx, {
        tenantId: ctx.tenantId, outletId: ctx.activeOutletId, variantId: v.id, delta: p.initialStock!, type: "INITIAL",
        unitCost: v.costPrice.toFixed(2), note: "Stok awal dari impor", createdById: ctx.membershipId,
      }), TX_OPTIONS);
    }
  }
  await prisma.auditLog.create({
    data: { tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action: "product.import", entityType: "Product", after: { created, updated: updates.length, file: file.name } },
  });
  return { created, updated: updates.length, errors: [] };
}
