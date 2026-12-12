import { prisma } from "@/lib/db";
import { UserError } from "@/lib/errors";
import type { AppContext } from "@/lib/session";
import type { StoreSettingsInput } from "./schemas";
import { TX_OPTIONS } from "@/modules/tenancy/service";

export async function getStoreSettings(ctx: AppContext) {
  const [tenant, outlet] = await Promise.all([
    prisma.tenant.findUniqueOrThrow({
      where: { id: ctx.tenantId },
      select: { name: true, legalName: true, npwp: true, phone: true, settings: { select: { receiptHeader: true, receiptFooter: true, maxCashierDiscountPct: true, cashRoundingUnit: true, loyaltyEnabled: true, loyaltyEarnPer: true, loyaltyPointValue: true, loyaltyMinRedeem: true } } },
    }),
    prisma.outlet.findFirstOrThrow({
      where: { id: ctx.activeOutletId, tenantId: ctx.tenantId },
      select: { id: true, code: true, name: true, address: true, phone: true, timezone: true, taxMode: true, taxName: true, taxRate: true, serviceChargeRate: true },
    }),
  ]);
  return { tenant, outlet };
}

/** BIZ-05 (basic): business profile, active outlet, tax and receipt text. Audited with before/after. */
export async function updateStoreSettings(ctx: AppContext, input: StoreSettingsInput) {
  return prisma.$transaction(async (tx) => {
    const before = await tx.outlet.findFirst({ where: { id: ctx.activeOutletId, tenantId: ctx.tenantId } });
    if (!before) throw new UserError("Outlet tidak ditemukan");
    const beforeTenant = await tx.tenant.findUniqueOrThrow({ where: { id: ctx.tenantId }, include: { settings: true } });

    await tx.tenant.update({
      where: { id: ctx.tenantId },
      data: { name: input.businessName, legalName: input.legalName ?? null, npwp: input.npwp ?? null, phone: input.phone ?? null },
    });
    await tx.tenantSetting.upsert({
      where: { tenantId: ctx.tenantId },
      create: {
        tenantId: ctx.tenantId, receiptHeader: input.receiptHeader ?? null, receiptFooter: input.receiptFooter ?? null,
        maxCashierDiscountPct: input.maxCashierDiscountPct, cashRoundingUnit: input.cashRoundingUnit,
      },
      update: {
        receiptHeader: input.receiptHeader ?? null, receiptFooter: input.receiptFooter ?? null,
        maxCashierDiscountPct: input.maxCashierDiscountPct, cashRoundingUnit: input.cashRoundingUnit,
      },
    });
    const isTax = input.taxMode !== "NONE";
    await tx.outlet.update({
      where: { id: before.id },
      data: {
        name: input.outletName,
        address: input.outletAddress ?? null,
        phone: input.outletPhone ?? null,
        timezone: input.timezone,
        taxMode: input.taxMode,
        taxName: isTax ? input.taxName : null,
        taxRate: isTax ? input.taxRate : "0",
        serviceChargeRate: input.serviceChargeRate,
      },
    });
    await tx.auditLog.create({
      data: {
        tenantId: ctx.tenantId,
        actorId: ctx.membershipId,
        actorUserId: ctx.userId,
        action: "settings.store.update",
        entityType: "Outlet",
        entityId: before.id,
        before: {
          businessName: beforeTenant.name, outletName: before.name, timezone: before.timezone,
          taxMode: before.taxMode, taxName: before.taxName, taxRate: before.taxRate.toString(),
          serviceChargeRate: before.serviceChargeRate.toString(),
          maxCashierDiscountPct: beforeTenant.settings?.maxCashierDiscountPct.toString(), cashRoundingUnit: beforeTenant.settings?.cashRoundingUnit.toString(),
        },
        after: {
          businessName: input.businessName, outletName: input.outletName, timezone: input.timezone,
          taxMode: input.taxMode, taxName: isTax ? input.taxName : null, taxRate: isTax ? input.taxRate : "0.00",
          serviceChargeRate: input.serviceChargeRate,
          maxCashierDiscountPct: input.maxCashierDiscountPct, cashRoundingUnit: input.cashRoundingUnit,
        },
      },
    });
  }, TX_OPTIONS);
}
