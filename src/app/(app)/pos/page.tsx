import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { requireContext, can } from "@/lib/session";
import { getPosCatalog } from "@/modules/sales/queries";
import { findOpenShift } from "@/modules/shifts/service";
import { Forbidden } from "@/components/shared/forbidden";
import { OpenShiftCard } from "./open-shift-card";
import { PosScreen } from "./pos-screen";

export const metadata: Metadata = { title: "Kasir" };

export default async function PosPage() {
  const ctx = await requireContext();
  if (!can(ctx, "pos.sale.create")) return <Forbidden />;
  const shift = await findOpenShift(prisma, ctx);
  const outletName = ctx.outlets.find((o) => o.id === ctx.activeOutletId)?.name ?? "";
  if (!shift) return <OpenShiftCard outletName={outletName} cashierName={ctx.userName} />;
  const catalog = await getPosCatalog(ctx.tenantId, ctx.activeOutletId);
  return (
    <PosScreen
      key={ctx.activeOutletId}
      catalog={catalog}
      outletId={ctx.activeOutletId}
      canDiscount={can(ctx, "pos.discount.apply")}
      unlimitedDiscount={can(ctx, "pos.discount.unlimited")}
      canPickCustomer={can(ctx, "customer.view")}
      canCreateCustomer={can(ctx, "customer.manage")}
      canPayLater={can(ctx, "pos.sale.paylater") && can(ctx, "customer.view")}
    />
  );
}
