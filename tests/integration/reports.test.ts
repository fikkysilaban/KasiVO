/** Reports: profit and loss, per product, payment methods, stock value. */
import { TEST_BILLING } from "./billing-fixture";
import "dotenv/config";
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import type { AppContext } from "@/lib/session";
import { SYSTEM_ROLES } from "@/lib/permissions";
import { businessDateString } from "@/lib/time";
import { registerBusiness } from "@/modules/tenancy/service";
import { createProduct } from "@/modules/catalog/service";
import { productSchema } from "@/modules/catalog/schemas";
import { stockIn } from "@/modules/inventory/service";
import { stockInSchema } from "@/modules/inventory/schemas";
import { checkout } from "@/modules/sales/service";
import { checkoutSchema, refundSchema } from "@/modules/sales/schemas";
import { refundSale } from "@/modules/sales/after-sale";
import { openShift } from "@/modules/shifts/service";
import { ensureExpenseCategories, saveExpense } from "@/modules/expenses/service";
import { expenseSchema } from "@/modules/expenses/schemas";
import { paymentMethods, salesByProduct, salesSummary, salesTrend, stockReport } from "@/modules/reports/queries";
import { buildReport } from "@/modules/reports/build";
import { toPdf, toXlsx } from "@/modules/reports/export";

const tag = randomBytes(4).toString("hex");
let owner: AppContext;
let tenantId: string;
let kopi: string; // 20.000, cost 8.000
let roti: string; // 10.000, cost 4.000
let today: string;

beforeAll(async () => {
  const r = await registerBusiness({ businessName: "Kafe Laporan", outletName: "Pusat", ownerName: "Pemilik", email: `rep-${tag}@test.kasivo.local`, password: "rahasia-123" });
  tenantId = r.tenantId;
  const outlet = await prisma.outlet.update({ where: { id: (await prisma.outlet.findFirstOrThrow({ where: { tenantId } })).id }, data: { taxMode: "EXCLUSIVE", taxName: "PB1", taxRate: 10 } });
  owner = {
    userId: r.userId, userName: "Pemilik", email: "", membershipId: r.membershipId, tenantId, tenantName: "Kafe Laporan", isDemo: false,
    roleKey: "owner", roleName: "Pemilik", permissions: new Set<string>(SYSTEM_ROLES.owner.permissions),
    outlets: [{ id: outlet.id, name: outlet.name, code: outlet.code, timezone: outlet.timezone }], activeOutletId: outlet.id, billing: TEST_BILLING,
  };
  today = businessDateString(new Date(), outlet.timezone);
  const mk = async (name: string, price: string, cost: string) => {
    const id = (await createProduct(owner, productSchema.parse({ name, unit: "pcs", status: "ACTIVE", taxable: "on", trackStock: "on", variants: [{ values: [], sellingPrice: price, costPrice: cost }] })))!;
    return (await prisma.productVariant.findFirstOrThrow({ where: { productId: id } })).id;
  };
  kopi = await mk("Kopi", "20000", "8000");
  roti = await mk("Roti", "10000", "4000");
  await stockIn(owner, stockInSchema.parse({ lines: [{ variantId: kopi, quantity: "10" }, { variantId: roti, quantity: "10" }] }));
  await openShift(owner, "0");
  // Sale 1: 2 kopi + 1 roti = 50.000 + PB1 5.000 = 55.000 cash
  const s1 = await checkout(owner, checkoutSchema.parse({ idempotencyKey: randomUUID(), items: [{ variantId: kopi, quantity: "2" }, { variantId: roti, quantity: "1" }], payments: [{ method: "CASH", tendered: "100000" }] }));
  // Sale 2: 1 kopi = 20.000 + 2.000 = 22.000 QRIS
  await checkout(owner, checkoutSchema.parse({ idempotencyKey: randomUUID(), items: [{ variantId: kopi, quantity: "1" }], payments: [{ method: "QRIS", amount: "22000" }] }));
  // Refund the roti from sale 1: 10.000 + 10% = 11.000
  const item = await prisma.saleItem.findFirstOrThrow({ where: { saleId: s1.id, variantId: roti } });
  await refundSale(owner, refundSchema.parse({ saleId: s1.id, idempotencyKey: randomUUID(), reason: "Roti basi", method: "CASH", restock: false, items: [{ saleItemId: item.id, quantity: "1" }] }));
  await ensureExpenseCategories(tenantId);
  const cat = await prisma.expenseCategory.findFirstOrThrow({ where: { tenantId } });
  await saveExpense(owner, expenseSchema.parse({ businessDate: today, categoryId: cat.id, amount: "15000", description: "Gas" }), null);
});

afterAll(async () => {
  await prisma.refund.deleteMany({ where: { tenantId } });
  await prisma.sale.deleteMany({ where: { tenantId } });
  await prisma.cashierShift.deleteMany({ where: { tenantId } });
  await prisma.expense.deleteMany({ where: { tenantId } });
  await prisma.expenseCategory.deleteMany({ where: { tenantId } });
  await prisma.priceHistory.deleteMany({ where: { tenantId } });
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

const range = () => ({ from: today, to: today, outletIds: [owner.activeOutletId] });

describe("reports", () => {
  it("computes profit and loss", async () => {
    const s = await salesSummary(owner, range());
    expect(s.transactions).toBe(2);
    expect(s.total).toBe("77000.00");
    expect(s.refunds).toBe("11000.00");
    expect(s.netSales).toBe("66000.00");
    expect(s.tax).toBe("6000.00"); // 7.000 − 1.000 refunded
    expect(s.revenue).toBe("60000.00");
    expect(s.cogs).toBe("24000.00"); // 3 kopi × 8.000
    expect(s.grossProfit).toBe("36000.00");
    expect(s.expenses).toBe("15000.00");
    expect(s.netProfit).toBe("21000.00");
    const trend = await salesTrend(owner, range(), "day");
    expect(trend).toHaveLength(1);
    expect(trend[0]).toMatchObject({ transactions: 2, netSales: "66000.00", grossProfit: "36000.00", netProfit: "21000.00" });
  });

  it("breaks down by product and payment method", async () => {
    const p = await salesByProduct(owner, range());
    expect(p.map((x) => [x.name, x.quantity, x.revenue, x.cogs])).toEqual([["Kopi", "3", "60000.00", "24000.00"], ["Roti", "0", "0.00", "0.00"]]);
    const m = await paymentMethods(owner, range());
    expect(m.map((x) => [x.method, x.received, x.refunded, x.net])).toEqual([["CASH", "55000.00", "11000.00", "44000.00"], ["QRIS", "22000.00", "0.00", "22000.00"]]);
  });

  it("values stock at cost", async () => {
    const st = await stockReport(owner, [owner.activeOutletId]);
    expect(st.costValue).toBe("92000.00"); // 7 kopi × 8.000 + 9 roti × 4.000
  });

  it("exports Excel and PDF", async () => {
    const doc = await buildReport(owner, "summary", range(), "day", { period: "hari ini", outletLabel: "Pusat" });
    const xlsx = await toXlsx(doc, "Kafe Laporan");
    expect(xlsx.subarray(0, 2).toString()).toBe("PK");
    const pdf = await toPdf(doc, "Kafe Laporan");
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  });
});
