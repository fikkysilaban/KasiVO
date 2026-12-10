import type { Metadata } from "next";
import { requireContext, can } from "@/lib/session";
import { listVariantOptions } from "@/modules/inventory/queries";
import { stockInAction } from "@/modules/inventory/actions";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { InventoryTabs } from "../_components/inventory-tabs";
import { StockMoveForm } from "../_components/stock-move-form";

export const metadata: Metadata = { title: "Stok Masuk" };

export default async function StockInPage() {
  const ctx = await requireContext();
  if (!can(ctx, "inventory.manage")) return <Forbidden />;
  const options = await listVariantOptions(ctx.tenantId, ctx.activeOutletId);
  const canCost = can(ctx, "product.cost.view");
  const outlet = ctx.outlets.find((o) => o.id === ctx.activeOutletId)?.name;
  return (
    <div className="grid gap-6">
      <PageHeader title="Inventori" description={`Outlet ${outlet}`} />
      <InventoryTabs canManage />
      <StockMoveForm mode="in" options={canCost ? options : options.map((o) => ({ ...o, costPrice: "0" }))} canViewCost={canCost} action={stockInAction} />
    </div>
  );
}
