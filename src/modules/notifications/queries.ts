/** In-app notifications (SYS-04): computed live from data, so they clear themselves when resolved. */
import "server-only";
import { prisma } from "@/lib/db";
import type { AppContext } from "@/lib/session";
import { businessDate } from "@/lib/time";

export type Notice = { key: string; tone: "warning" | "destructive" | "info"; title: string; detail: string; href: string };

export async function getNotifications(ctx: AppContext): Promise<Notice[]> {
  const outlet = ctx.outlets.find((o) => o.id === ctx.activeOutletId);
  if (!outlet) return [];
  const out: Notice[] = [];
  const tasks: Promise<void>[] = [];

  if (ctx.permissions.has("inventory.view")) {
    tasks.push((async () => {
      const [row] = await prisma.$queryRaw<{ low: bigint; out: bigint; names: string[] | null }[]>`
        SELECT count(*) FILTER (WHERE s.quantity > 0) AS low, count(*) FILTER (WHERE s.quantity <= 0) AS out,
               (array_agg(p.name || coalesce(' (' || v.name || ')', '') ORDER BY s.quantity ASC))[1:3] AS names
        FROM "StockLevel" s JOIN "ProductVariant" v ON v.id = s."variantId" JOIN "Product" p ON p.id = v."productId"
        WHERE s."outletId" = ${outlet.id} AND s."reorderPoint" > 0 AND s.quantity <= s."reorderPoint"
          AND v."isActive" AND v."deletedAt" IS NULL AND p."trackStock" AND p."deletedAt" IS NULL AND p.status <> 'ARCHIVED'`;
      const low = Number(row?.low ?? 0), none = Number(row?.out ?? 0);
      if (none) out.push({ key: "stock-out", tone: "destructive", title: `${none} produk stok habis`, detail: (row.names ?? []).join(", "), href: "/inventory?filter=out" });
      if (low) out.push({ key: "stock-low", tone: "warning", title: `${low} produk stok menipis`, detail: "Di bawah batas minimum. Buat PO atau catat stok masuk.", href: "/inventory?filter=low" });
    })());
  }
  if (ctx.permissions.has("inventory.manage")) {
    tasks.push((async () => {
      const n = await prisma.stockTransfer.count({ where: { tenantId: ctx.tenantId, toOutletId: outlet.id, status: "SENT" } });
      if (n) out.push({ key: "transfer-in", tone: "info", title: `${n} transfer stok menunggu diterima`, detail: "Cocokkan barang yang datang lalu terima transfernya.", href: "/transfers?direction=in&status=SENT" });
    })());
  }
  if (ctx.permissions.has("receivable.manage")) {
    tasks.push((async () => {
      const [row] = await prisma.$queryRaw<{ n: bigint }[]>`
        SELECT count(*) AS n FROM "Sale" WHERE "tenantId" = ${ctx.tenantId} AND "outletId" = ${outlet.id}
          AND "paymentStatus" <> 'PAID' AND status IN ('COMPLETED','PARTIALLY_REFUNDED') AND "completedAt" < now() - interval '30 days'`;
      const n = Number(row?.n ?? 0);
      if (n) out.push({ key: "receivable-old", tone: "warning", title: `${n} piutang lebih dari 30 hari`, detail: "Ingatkan pelanggan untuk melunasi.", href: "/receivables?age=30" });
    })());
  }
  if (ctx.permissions.has("purchase.manage")) {
    tasks.push((async () => {
      const n = await prisma.purchaseOrder.count({
        where: { tenantId: ctx.tenantId, outletId: outlet.id, status: { in: ["ORDERED", "PARTIALLY_RECEIVED"] }, expectedAt: { lt: businessDate(new Date(), outlet.timezone) } },
      });
      if (n) out.push({ key: "po-late", tone: "info", title: `${n} PO melewati perkiraan tiba`, detail: "Cek ke pemasok atau catat penerimaan barang.", href: "/purchase-orders?status=ORDERED" });
    })());
  }
  if (ctx.roleKey === "owner" || ctx.roleKey === "admin") {
    tasks.push((async () => {
      const u = await prisma.user.findUnique({ where: { id: ctx.userId }, select: { twoFactorEnabled: true } });
      if (!u?.twoFactorEnabled) out.push({ key: "2fa-off", tone: "info", title: "Amankan akun dengan verifikasi 2 langkah", detail: "Disarankan untuk Pemilik dan Admin.", href: "/profile" });
    })());
  }
  await Promise.all(tasks);
  const order = { destructive: 0, warning: 1, info: 2 };
  return out.sort((a, b) => order[a.tone] - order[b.tone]);
}
