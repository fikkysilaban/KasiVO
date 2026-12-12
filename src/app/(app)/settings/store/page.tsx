import type { Metadata } from "next";
import { requireContext, can } from "@/lib/session";
import { getStoreSettings } from "@/modules/settings/service";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { StoreSettingsForm } from "./store-settings-form";
import { LoyaltyForm } from "./loyalty-form";

export const metadata: Metadata = { title: "Pengaturan Toko" };

export default async function StoreSettingsPage() {
  const ctx = await requireContext();
  if (!can(ctx, "settings.view")) return <Forbidden />;
  const { tenant, outlet } = await getStoreSettings(ctx);
  return (
    <div className="grid gap-6">
      <PageHeader title="Pengaturan Toko" description={`Profil usaha dan pengaturan outlet ${outlet.name} (${outlet.code}).`} />
      <StoreSettingsForm
        canEdit={can(ctx, "settings.manage")}
        defaults={{
          businessName: tenant.name,
          legalName: tenant.legalName ?? "",
          npwp: tenant.npwp ?? "",
          phone: tenant.phone ?? "",
          outletName: outlet.name,
          outletAddress: outlet.address ?? "",
          outletPhone: outlet.phone ?? "",
          timezone: outlet.timezone,
          taxMode: outlet.taxMode,
          taxName: outlet.taxName ?? "PPN",
          taxRate: outlet.taxRate.toString(),
          serviceChargeRate: outlet.serviceChargeRate.toString(),
          maxCashierDiscountPct: Number(tenant.settings?.maxCashierDiscountPct ?? 10).toString(),
          cashRoundingUnit: Number(tenant.settings?.cashRoundingUnit ?? 0).toString(),
          receiptHeader: tenant.settings?.receiptHeader ?? "",
          receiptFooter: tenant.settings?.receiptFooter ?? "",
        }}
      />
      <LoyaltyForm
        canEdit={can(ctx, "settings.manage")}
        defaults={{
          loyaltyEnabled: Boolean(tenant.settings?.loyaltyEnabled),
          loyaltyEarnPer: Number(tenant.settings?.loyaltyEarnPer ?? 10000).toString(),
          loyaltyPointValue: Number(tenant.settings?.loyaltyPointValue ?? 100).toString(),
          loyaltyMinRedeem: String(tenant.settings?.loyaltyMinRedeem ?? 10),
        }}
      />
    </div>
  );
}
