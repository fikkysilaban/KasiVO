/** Operating expenses: BIZ-04. */
import { TEST_BILLING } from "./billing-fixture";
import "dotenv/config";
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import type { AppContext } from "@/lib/session";
import { SYSTEM_ROLES } from "@/lib/permissions";
import { registerBusiness } from "@/modules/tenancy/service";
import { expenseSchema } from "@/modules/expenses/schemas";
import { addExpenseCategory, deleteExpense, deleteExpenseCategory, ensureExpenseCategories, saveExpense } from "@/modules/expenses/service";
import { listExpenseCategories, listExpenses } from "@/modules/expenses/queries";

const tag = randomBytes(4).toString("hex");
let owner: AppContext;
let tenantId: string;

beforeAll(async () => {
  const r = await registerBusiness({ businessName: "Toko Biaya", outletName: "Pusat", ownerName: "Pemilik", email: `exp-${tag}@test.kasivo.local`, password: "rahasia-123" });
  tenantId = r.tenantId;
  const outlet = await prisma.outlet.findFirstOrThrow({ where: { tenantId } });
  owner = {
    userId: r.userId, userName: "Pemilik", email: "", membershipId: r.membershipId, tenantId, tenantName: "Toko Biaya", isDemo: false,
    roleKey: "owner", roleName: "Pemilik", permissions: new Set<string>(SYSTEM_ROLES.owner.permissions),
    outlets: [{ id: outlet.id, name: outlet.name, code: outlet.code, timezone: outlet.timezone }], activeOutletId: outlet.id, billing: TEST_BILLING,
  };
});

afterAll(async () => {
  await prisma.expense.deleteMany({ where: { tenantId } });
  await prisma.expenseCategory.deleteMany({ where: { tenantId } });
  await prisma.auditLog.deleteMany({ where: { tenantId } });
  await prisma.membership.deleteMany({ where: { tenantId } });
  await prisma.role.deleteMany({ where: { tenantId } });
  await prisma.outlet.deleteMany({ where: { tenantId } });
  await prisma.tenant.delete({ where: { id: tenantId } });
  await prisma.user.deleteMany({ where: { email: { endsWith: `-${tag}@test.kasivo.local` } } });
  await prisma.$disconnect();
});

describe("expenses", () => {
  it("seeds default categories once and manages custom ones", async () => {
    await ensureExpenseCategories(tenantId);
    await ensureExpenseCategories(tenantId);
    expect((await listExpenseCategories(tenantId)).length).toBe(8);
    const c = await addExpenseCategory(owner, "Internet");
    await expect(addExpenseCategory(owner, "Internet")).rejects.toThrow("sudah ada");
    await deleteExpenseCategory(owner, c.id);
    expect((await listExpenseCategories(tenantId)).map((x) => x.name)).not.toContain("Internet");
    await addExpenseCategory(owner, "Internet"); // restores
    expect((await listExpenseCategories(tenantId)).map((x) => x.name)).toContain("Internet");
  });

  it("records, edits, filters and totals expenses", async () => {
    const cats = await listExpenseCategories(tenantId);
    const listrik = cats.find((c) => c.name === "Listrik & air")!;
    const sewa = cats.find((c) => c.name === "Sewa tempat")!;
    const a = await saveExpense(owner, expenseSchema.parse({ businessDate: "2026-12-05", categoryId: listrik.id, amount: "350.000", description: "Token listrik" }), null);
    await saveExpense(owner, expenseSchema.parse({ businessDate: "2026-12-01", categoryId: sewa.id, amount: "2500000", method: "BANK_TRANSFER", description: "Sewa Desember" }), null);
    await saveExpense(owner, expenseSchema.parse({ businessDate: "2026-11-30", categoryId: sewa.id, amount: "2500000", description: "Sewa November" }), null);
    await saveExpense(owner, expenseSchema.parse({ id: a.id, businessDate: "2026-12-05", categoryId: listrik.id, amount: "400000", description: "Token listrik + air" }), null);

    const dec = await listExpenses(owner, { from: "2026-12-01", to: "2026-12-31" });
    expect(dec.total).toBe("2900000.00");
    expect(dec.totals.map((t) => [t.name, t.total])).toEqual([["Sewa tempat", "2500000"], ["Listrik & air", "400000"]]);
    expect((await listExpenses(owner, { from: "2026-12-01", to: "2026-12-31", categoryId: listrik.id })).count).toBe(1);

    await deleteExpense(owner, a.id);
    expect((await listExpenses(owner, { from: "2026-12-01", to: "2026-12-31" })).total).toBe("2500000.00");
    expect(await prisma.auditLog.count({ where: { tenantId, action: { startsWith: "expense." } } })).toBeGreaterThanOrEqual(6);
  });

  it("rejects bad input and photos when storage is off", async () => {
    const [cat] = await listExpenseCategories(tenantId);
    expect(expenseSchema.safeParse({ businessDate: "2026-12-01", categoryId: cat.id, amount: "0", description: "Nol" }).success).toBe(false);
    const prev = { a: process.env.BLOB_READ_WRITE_TOKEN, b: process.env.BLOB_STORE_ID };
    delete process.env.BLOB_READ_WRITE_TOKEN; delete process.env.BLOB_STORE_ID;
    const photo = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], "nota.jpg", { type: "image/jpeg" });
    await expect(saveExpense(owner, expenseSchema.parse({ businessDate: "2026-12-02", categoryId: cat.id, amount: "1000", description: "Parkir" }), photo)).rejects.toThrow("belum diaktifkan");
    if (prev.a) process.env.BLOB_READ_WRITE_TOKEN = prev.a;
    if (prev.b) process.env.BLOB_STORE_ID = prev.b;
  });
});
