import type { Metadata } from "next";
import { requireContext, can } from "@/lib/session";
import { listVariantOptions } from "@/modules/inventory/queries";
import { stockOutAction } from "@/modules/inventory/actions";
import { STOCK_OUT_REASONS } from "@/modules/inventory/schemas";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { InventoryTabs } from "../_components/inventory-tabs";
import { StockMoveForm } from "../_components/stock-move-form";

export const metadata: Metadata = { title: "Stok Keluar" };

export default async function StockOutPage() {
  const ctx = await requireContext();
  if (!can(ctx, "inventory.manage")) return <Forbidden />;
  const options = (await listVariantOptions(ctx.tenantId, ctx.activeOutletId)).map((o) => ({ ...o, costPrice: "0" }));
  const outlet = ctx.outlets.find((o) => o.id === ctx.activeOutletId)?.name;
  return (
    <div className="grid gap-6">
      <PageHeader title="Inventori" description={`Outlet ${outlet}`} />
      <InventoryTabs canManage />
      <StockMoveForm mode="out" options={options} canViewCost={false} reasons={STOCK_OUT_REASONS} action={stockOutAction} />
    </div>
  );
}
