import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireContext, can } from "@/lib/session";
import { getPriceHistory, getProduct, listCategories } from "@/modules/catalog/queries";
import { UNITS } from "@/modules/catalog/schemas";
import { formatRupiah } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ProductForm } from "../product-form";
import { ProductStatusButtons } from "./status-buttons";
import { ProductImage } from "./product-image";
import { imagesEnabled } from "@/modules/catalog/images";

export const metadata: Metadata = { title: "Ubah Produk" };

export default async function EditProductPage({ params }: PageProps<"/products/[id]">) {
  const ctx = await requireContext();
  if (!can(ctx, "product.manage")) return <Forbidden />;
  const { id } = await params;
  const [product, categories, history] = await Promise.all([
    getProduct(ctx.tenantId, ctx.activeOutletId, id),
    listCategories(ctx.tenantId),
    getPriceHistory(ctx.tenantId, id),
  ]);
  if (!product) notFound();
  const canViewCost = can(ctx, "product.cost.view");
  const tz = ctx.outlets.find((o) => o.id === ctx.activeOutletId)?.timezone;
  const price = (v: { toString(): string } | null) => (v == null ? "-" : formatRupiah(v));

  return (
    <div className="grid gap-6">
      <PageHeader title={product.name} description="Ubah data produk, harga, dan varian." actions={<ProductStatusButtons id={product.id} status={product.status} />} />
      <ProductImage productId={product.id} imageUrl={product.imageUrl} enabled={imagesEnabled()} />
      <ProductForm key={product.status} categories={categories} units={UNITS} canViewCost={canViewCost} initial={product} />
      <Card>
        <CardHeader>
          <CardTitle>Riwayat harga</CardTitle>
          <CardDescription>30 perubahan terakhir. Tercatat otomatis setiap kali harga diubah.</CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          {history.length === 0 ? (
            <p className="px-6 text-sm text-muted-foreground">Belum ada perubahan harga.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-6">Waktu</TableHead>
                  <TableHead>Varian</TableHead>
                  <TableHead>Harga jual</TableHead>
                  {canViewCost && <TableHead className="pr-6">Harga beli</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {history.map((h) => (
                  <TableRow key={h.id}>
                    <TableCell className="pl-6 text-muted-foreground">{formatDateTime(h.createdAt, tz)}</TableCell>
                    <TableCell>{h.variant.name ?? h.variant.sku}</TableCell>
                    <TableCell>{price(h.oldSellingPrice)} → {price(h.newSellingPrice)}</TableCell>
                    {canViewCost && <TableCell className="pr-6">{price(h.oldCostPrice)} → {price(h.newCostPrice)}</TableCell>}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
