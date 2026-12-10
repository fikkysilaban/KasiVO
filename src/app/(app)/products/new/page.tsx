import type { Metadata } from "next";
import { requireContext, can } from "@/lib/session";
import { listCategories } from "@/modules/catalog/queries";
import { UNITS } from "@/modules/catalog/schemas";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { ProductForm } from "../product-form";

export const metadata: Metadata = { title: "Tambah Produk" };

export default async function NewProductPage() {
  const ctx = await requireContext();
  if (!can(ctx, "product.manage")) return <Forbidden />;
  const categories = await listCategories(ctx.tenantId);
  return (
    <div className="grid gap-6">
      <PageHeader title="Tambah Produk" description="Produk aktif langsung muncul di layar kasir." />
      <ProductForm
        categories={categories}
        units={UNITS}
        canViewCost={can(ctx, "product.cost.view")}
        initial={{
          name: "", categoryId: "", description: "", unit: "pcs", status: "ACTIVE", trackStock: true, allowNegativeStock: false,
          taxable: true, hasVariants: false, reorderPoint: "0", options: [],
          variants: [{ values: [], sku: "", barcode: "", costPrice: "", sellingPrice: "", isActive: true }],
        }}
      />
    </div>
  );
}
