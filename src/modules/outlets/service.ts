/** Outlet management (multi-outlet, Phase 4). Outlets are never hard-deleted: they are deactivated. */
import { prisma } from "@/lib/db";
import { UserError } from "@/lib/errors";
import type { AppContext } from "@/lib/session";
import { Prisma } from "@/generated/prisma/client";
import { TX_OPTIONS } from "@/modules/tenancy/service";
import type { OutletInput } from "./schemas";
import { assertWithinLimit } from "@/modules/billing/service";

type Tx = Prisma.TransactionClient;

function audit(tx: Tx, ctx: AppContext, action: string, entityId: string, data: { before?: unknown; after?: unknown }) {
  return tx.auditLog.create({
    data: {
      tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action, entityType: "Outlet", entityId,
      before: (data.before ?? undefined) as object | undefined, after: (data.after ?? undefined) as object | undefined,
    },
  });
}

/** Next free OUTn code for the tenant. */
async function nextCode(tx: Tx, tenantId: string) {
  const codes = (await tx.outlet.findMany({ where: { tenantId }, select: { code: true } })).map((o) => o.code);
  for (let n = codes.length + 1; ; n++) if (!codes.includes(`OUT${n}`)) return `OUT${n}`;
}

const pick = (o: { name: string; code: string; taxMode: string; taxRate: Prisma.Decimal; isActive: boolean }) => ({
  name: o.name, code: o.code, taxMode: o.taxMode, taxRate: o.taxRate.toFixed(2), isActive: o.isActive,
});

export async function saveOutlet(ctx: AppContext, input: OutletInput) {
  const data = {
    name: input.name, address: input.address ?? null, phone: input.phone ?? null, timezone: input.timezone,
    taxMode: input.taxMode, taxName: input.taxMode === "NONE" ? null : input.taxName ?? null,
    taxRate: input.taxMode === "NONE" ? "0" : input.taxRate, serviceChargeRate: input.serviceChargeRate,
  };
  try {
    return await prisma.$transaction(async (tx) => {
      if (input.id) {
        const cur = await tx.outlet.findFirst({ where: { id: input.id, tenantId: ctx.tenantId, deletedAt: null } });
        if (!cur) throw new UserError("Outlet tidak ditemukan");
        // The code is printed on receipts and document numbers; changing it would break the numbering history.
        if (input.code && input.code !== cur.code) throw new UserError("Kode outlet tidak bisa diubah karena dipakai di nomor transaksi");
        const o = await tx.outlet.update({ where: { id: cur.id }, data });
        await audit(tx, ctx, "outlet.update", o.id, { before: pick(cur), after: pick(o) });
        return o;
      }
      await assertWithinLimit(tx, ctx.tenantId, "outlets");
      const code = input.code ?? (await nextCode(tx, ctx.tenantId));
      const o = await tx.outlet.create({ data: { tenantId: ctx.tenantId, code, ...data } });
      // Members limited to specific outlets do not see the new outlet until it is granted; the creator gets it.
      const me = await tx.membership.findUniqueOrThrow({ where: { id: ctx.membershipId }, select: { allOutlets: true } });
      if (!me.allOutlets) await tx.membershipOutlet.create({ data: { membershipId: ctx.membershipId, outletId: o.id } });
      await audit(tx, ctx, "outlet.create", o.id, { after: pick(o) });
      return o;
    }, TX_OPTIONS);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw new UserError("Kode outlet sudah dipakai outlet lain");
    throw err;
  }
}

export async function setOutletActive(ctx: AppContext, id: string, active: boolean) {
  return prisma.$transaction(async (tx) => {
    const cur = await tx.outlet.findFirst({ where: { id, tenantId: ctx.tenantId, deletedAt: null } });
    if (!cur) throw new UserError("Outlet tidak ditemukan");
    if (cur.isActive === active) return cur;
    if (active) await assertWithinLimit(tx, ctx.tenantId, "outlets");
    if (!active) {
      const others = await tx.outlet.count({ where: { tenantId: ctx.tenantId, deletedAt: null, isActive: true, id: { not: id } } });
      if (!others) throw new UserError("Minimal harus ada satu outlet aktif");
      const openShift = await tx.cashierShift.count({ where: { outletId: id, status: "OPEN" } });
      if (openShift) throw new UserError("Masih ada shift kasir yang terbuka di outlet ini. Tutup dulu shift-nya.");
      const transfers = await tx.stockTransfer.count({ where: { tenantId: ctx.tenantId, status: "SENT", OR: [{ fromOutletId: id }, { toOutletId: id }] } });
      if (transfers) throw new UserError("Masih ada transfer stok yang belum diterima. Selesaikan atau batalkan dulu.");
    }
    const o = await tx.outlet.update({ where: { id }, data: { isActive: active } });
    await audit(tx, ctx, active ? "outlet.activate" : "outlet.deactivate", id, { before: pick(cur), after: pick(o) });
    return o;
  }, TX_OPTIONS);
}
