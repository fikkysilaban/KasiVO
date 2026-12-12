/** Multi-outlet (Phase 4): outlet management, stock transfers, per-outlet report. */
import { TEST_BILLING } from "./billing-fixture";
import "dotenv/config";
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import type { AppContext } from "@/lib/session";
import { SYSTEM_ROLES } from "@/lib/permissions";
import { registerBusiness } from "@/modules/tenancy/service";
import { createProduct } from "@/modules/catalog/service";
import { productSchema } from "@/modules/catalog/schemas";
import { stockIn } from "@/modules/inventory/service";
import { stockInSchema } from "@/modules/inventory/schemas";
import { outletSchema } from "@/modules/outlets/schemas";
import { saveOutlet, setOutletActive } from "@/modules/outlets/service";
import { listOutlets } from "@/modules/outlets/queries";
import { receiveTransferSchema, transferSchema } from "@/modules/transfers/schemas";
import { cancelTransfer, createTransfer, receiveTransfer } from "@/modules/transfers/service";
import { listTransfers } from "@/modules/transfers/queries";
import { buildReport } from "@/modules/reports/build";

const tag = randomBytes(4).toString("hex");
let owner: AppContext;
let tenantId: string;
let pusatId: string;
let cabangId: string;
let gula: string;

const at = (outletId: string): AppContext => ({ ...owner, activeOutletId: outletId });
const level = async (outletId: string) => (await prisma.stockLevel.findUnique({ where: { outletId_variantId: { outletId, variantId: gula } } }))?.quantity.toString() ?? "0";
const outletInput = (o: Record<string, string>) => outletSchema.parse({ timezone: "Asia/Jakarta", taxMode: "NONE", taxRate: "0", serviceChargeRate: "0", ...o });

beforeAll(async () => {
  const r = await registerBusiness({ businessName: "Toko Cabang", outletName: "Pusat", ownerName: "Pemilik", email: `mo-${tag}@test.kasivo.local`, password: "rahasia-123" });
  tenantId = r.tenantId;
  const outlet = await prisma.outlet.findFirstOrThrow({ where: { tenantId } });
  pusatId = outlet.id;
  owner = {
    userId: r.userId, userName: "Pemilik", email: "", membershipId: r.membershipId, tenantId, tenantName: "Toko Cabang", isDemo: false,
    roleKey: "owner", roleName: "Pemilik", permissions: new Set<string>(SYSTEM_ROLES.owner.permissions),
    outlets: [{ id: outlet.id, name: outlet.name, code: outlet.code, timezone: outlet.timezone }], activeOutletId: outlet.id, billing: TEST_BILLING,
  };
  const id = (await createProduct(owner, productSchema.parse({ name: "Gula Pasir", unit: "kg", status: "ACTIVE", trackStock: "on", variants: [{ values: [], sellingPrice: "15000", costPrice: "10000" }] })))!;
  gula = (await prisma.productVariant.findFirstOrThrow({ where: { productId: id } })).id;
  await stockIn(owner, stockInSchema.parse({ lines: [{ variantId: gula, quantity: "20" }] }));
});

afterAll(async () => {
  await prisma.stockTransfer.deleteMany({ where: { tenantId } });
  await prisma.stockMovement.deleteMany({ where: { tenantId } });
  await prisma.stockLevel.deleteMany({ where: { tenantId } });
  await prisma.product.deleteMany({ where: { tenantId } });
  await prisma.documentSequence.deleteMany({ where: { tenantId } });
  await prisma.auditLog.deleteMany({ where: { tenantId } });
  await prisma.membership.deleteMany({ where: { tenantId } });
  await prisma.role.deleteMany({ where: { tenantId } });
  await prisma.outlet.deleteMany({ where: { tenantId } });
  await prisma.tenant.delete({ where: { id: tenantId } });
  await prisma.user.deleteMany({ where: { email: { endsWith: `-${tag}@test.kasivo.local` } } });
  await prisma.$disconnect();
});

describe("outlets", () => {
  it("adds an outlet with an automatic code and protects codes", async () => {
    const c = await saveOutlet(owner, outletInput({ name: "Cabang Depok", address: "Jl. Margonda 1" }));
    cabangId = c.id;
    expect(c.code).toBe("OUT2");
    owner.outlets.push({ id: c.id, name: c.name, code: c.code, timezone: c.timezone });
    await expect(saveOutlet(owner, outletInput({ name: "Kembar", code: "out2" }))).rejects.toThrow("sudah dipakai");
    await expect(saveOutlet(owner, outletInput({ id: c.id, name: "Cabang Depok", code: "DPK" }))).rejects.toThrow("tidak bisa diubah");
    const edited = await saveOutlet(owner, outletInput({ id: c.id, name: "Cabang Depok", taxMode: "EXCLUSIVE", taxName: "PB1", taxRate: "10" }));
    expect(edited.taxRate.toFixed(2)).toBe("10.00");
    const rows = await listOutlets(owner);
    expect(rows.map((o) => [o.code, o.memberCount])).toEqual([["OUT1", 1], ["OUT2", 1]]);
  });

  it("refuses to deactivate the last active outlet", async () => {
    await setOutletActive(owner, cabangId, false);
    await expect(setOutletActive(owner, pusatId, false)).rejects.toThrow("Minimal harus ada satu outlet aktif");
    await setOutletActive(owner, cabangId, true);
    expect(await prisma.auditLog.count({ where: { tenantId, action: { startsWith: "outlet." } } })).toBe(4);
  });
});

describe("stock transfers", () => {
  it("moves stock on send and receive, records shortfall, and is idempotent", async () => {
    const key = randomUUID();
    const input = transferSchema.parse({ toOutletId: cabangId, key, note: "Kurir toko", lines: [{ variantId: gula, quantity: "8" }] });
    const t = await createTransfer(at(pusatId), input);
    expect(t.number).toMatch(/^TRF\/OUT1\/\d{8}\/0001$/);
    expect(await createTransfer(at(pusatId), input)).toMatchObject({ id: t.id });
    expect([await level(pusatId), await level(cabangId)]).toEqual(["12", "0"]);
    await expect(createTransfer(at(pusatId), transferSchema.parse({ toOutletId: pusatId, key: randomUUID(), lines: [{ variantId: gula, quantity: "1" }] }))).rejects.toThrow("tidak boleh sama");
    await expect(createTransfer(at(pusatId), transferSchema.parse({ toOutletId: cabangId, key: randomUUID(), lines: [{ variantId: gula, quantity: "50" }] }))).rejects.toThrow("tidak cukup");
    // Deactivating an outlet with a transfer in transit is blocked.
    await expect(setOutletActive(owner, cabangId, false)).rejects.toThrow("transfer stok");

    const item = await prisma.stockTransferItem.findFirstOrThrow({ where: { transferId: t.id } });
    await expect(receiveTransfer(at(cabangId), receiveTransferSchema.parse({ transferId: t.id, lines: [{ itemId: item.id, quantity: "9" }] }))).rejects.toThrow("melebihi");
    await receiveTransfer(at(cabangId), receiveTransferSchema.parse({ transferId: t.id, note: "1 kg sobek", lines: [{ itemId: item.id, quantity: "7" }] }));
    expect([await level(pusatId), await level(cabangId)]).toEqual(["12", "7"]);
    await expect(cancelTransfer(at(pusatId), t.id)).rejects.toThrow("sudah diterima");
    const got = await prisma.stockTransferItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(got.quantityReceived?.toString()).toBe("7");
    expect((await listTransfers(at(cabangId), { direction: "in" })).total).toBe(1);
  });

  it("cancels a transfer in transit and returns the stock", async () => {
    const t = await createTransfer(at(pusatId), transferSchema.parse({ toOutletId: cabangId, key: randomUUID(), lines: [{ variantId: gula, quantity: "2" }] }));
    expect(await level(pusatId)).toBe("10");
    expect((await listTransfers(at(cabangId), {})).incoming).toBe(1);
    const limited = { ...owner, outlets: owner.outlets.filter((o) => o.id === cabangId), activeOutletId: cabangId };
    await expect(cancelTransfer(limited, t.id)).rejects.toThrow("outlet pengirim");
    await cancelTransfer(at(pusatId), t.id);
    expect([await level(pusatId), await level(cabangId)]).toEqual(["12", "7"]);
    const moves = await prisma.stockMovement.findMany({ where: { tenantId, referenceId: t.id }, orderBy: { createdAt: "asc" } });
    expect(moves.map((m) => [m.type, m.quantityDelta.toString()])).toEqual([["TRANSFER_OUT", "-2"], ["TRANSFER_IN", "2"]]);
  });
});

describe("per-outlet report", () => {
  it("lists every outlet", async () => {
    const doc = await buildReport(owner, "outlets", { from: "2026-12-01", to: "2026-12-31", outletIds: [pusatId] }, "day", { period: "Des", outletLabel: "Pusat" });
    expect(doc.outletLabel).toBe("Semua outlet");
    expect(doc.tables[0].rows.map((r) => r.outlet)).toEqual(["Pusat", "Cabang Depok"]);
    expect(doc.tables[0].total?.transactions).toBe(0);
  });
});
