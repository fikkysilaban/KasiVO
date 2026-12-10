import type { Metadata } from "next";
import { requireContext, can } from "@/lib/session";
import { listCategories } from "@/modules/catalog/queries";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { CategoriesManager } from "./categories-manager";

export const metadata: Metadata = { title: "Kategori Produk" };

export default async function CategoriesPage() {
  const ctx = await requireContext();
  if (!can(ctx, "product.manage")) return <Forbidden />;
  const categories = await listCategories(ctx.tenantId);
  return (
    <div className="grid gap-6">
      <PageHeader title="Kategori Produk" description="Kelompokkan produk agar mudah dicari di kasir dan laporan." />
      <CategoriesManager categories={categories} />
    </div>
  );
}
