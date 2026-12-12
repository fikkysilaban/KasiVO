import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  BarcodeIcon,
  DownloadIcon,
  PackageIcon,
  PlusIcon,
  SearchIcon,
  TagsIcon,
  UploadIcon,
} from "lucide-react";
import { requireContext, can } from "@/lib/session";
import { listCategories, listProducts, type ProductFilter } from "@/modules/catalog/queries";
import { formatRupiah } from "@/lib/money";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { EmptyState } from "@/components/shared/empty-state";
import { selectClass } from "@/components/shared/form-classes";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const metadata: Metadata = { title: "Produk" };

const STATUS_LABEL = { ACTIVE: "Aktif", INACTIVE: "Nonaktif", ARCHIVED: "Arsip" } as const;
const STATUS_VARIANT = { ACTIVE: "success", INACTIVE: "secondary", ARCHIVED: "outline" } as const;

function qty(v: string) {
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 }).format(Number(v));
}

export default async function ProductsPage({ searchParams }: PageProps<"/products">) {
  const ctx = await requireContext();
  if (!can(ctx, "product.view")) return <Forbidden />;
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const status = (["ACTIVE", "INACTIVE", "ARCHIVED", "ALL"] as const).find(
    (s) => s === str("status"),
  );
  const filter: ProductFilter = {
    q: str("q"),
    categoryId: str("category") || undefined,
    status,
    page: Number.parseInt(str("page") ?? "1", 10) || 1,
  };
  const [{ items, total, page, pages }, categories] = await Promise.all([
    listProducts(ctx.tenantId, ctx.activeOutletId, filter),
    listCategories(ctx.tenantId),
  ]);
  const canManage = can(ctx, "product.manage");
  const canCost = can(ctx, "product.cost.view");
  const outletName = ctx.outlets.find((o) => o.id === ctx.activeOutletId)?.name;
  const filtered = Boolean(filter.q || filter.categoryId || status);
  const pageHref = (p: number) => {
    const q = new URLSearchParams(
      Object.entries({ q: filter.q, category: filter.categoryId, status }).filter(([, v]) => v) as [
        string,
        string,
      ][],
    );
    q.set("page", String(p));
    return `?${q}`;
  };
  const priceText = (min: string | null, max: string | null) =>
    !min ? "-" : min === max ? formatRupiah(min) : `${formatRupiah(min)} – ${formatRupiah(max!)}`;

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Produk"
        description={`${total} produk. Stok yang tampil adalah stok outlet ${outletName ?? "aktif"}.`}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href="/products/labels">
                <BarcodeIcon /> Label
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <a href="/products/export" download>
                <DownloadIcon /> Ekspor
              </a>
            </Button>
            {canManage && (
              <>
                <Button variant="outline" asChild>
                  <Link href="/products/import">
                    <UploadIcon /> Impor
                  </Link>
                </Button>
                <Button variant="outline" asChild>
                  <Link href="/products/categories">
                    <TagsIcon /> Kategori
                  </Link>
                </Button>
                <Button asChild>
                  <Link href="/products/new">
                    <PlusIcon /> Tambah produk
                  </Link>
                </Button>
              </>
            )}
          </>
        }
      />

      <form className="flex flex-col gap-2 sm:flex-row" role="search">
        <div className="relative flex-1">
          <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            name="q"
            defaultValue={filter.q}
            placeholder="Cari nama, SKU, atau barcode"
            className="pl-9"
            aria-label="Cari produk"
          />
        </div>
        <select
          name="category"
          defaultValue={filter.categoryId ?? ""}
          className={`${selectClass} sm:w-48`}
          aria-label="Kategori"
        >
          <option value="">Semua kategori</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          name="status"
          defaultValue={status ?? ""}
          className={`${selectClass} sm:w-40`}
          aria-label="Status"
        >
          <option value="">Aktif & nonaktif</option>
          <option value="ACTIVE">Aktif</option>
          <option value="INACTIVE">Nonaktif</option>
          <option value="ARCHIVED">Arsip</option>
          <option value="ALL">Semua</option>
        </select>
        <Button type="submit" variant="secondary">
          Terapkan
        </Button>
      </form>

      <Card className="py-0">
        <CardContent className="px-0">
          {items.length === 0 ? (
            <EmptyState
              icon={PackageIcon}
              className="m-5"
              title={filtered ? "Tidak ada produk yang cocok" : "Belum ada produk"}
              description={
                filtered
                  ? "Coba kata kunci atau filter lain."
                  : "Tambahkan produk pertama Anda agar bisa dijual di kasir."
              }
            >
              {!filtered && canManage && (
                <Button asChild size="sm" className="mt-2">
                  <Link href="/products/new">
                    <PlusIcon /> Tambah produk
                  </Link>
                </Button>
              )}
            </EmptyState>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Produk</TableHead>
                  <TableHead>Kategori</TableHead>
                  <TableHead className="text-right">Harga jual</TableHead>
                  {canCost && <TableHead className="text-right">Harga beli</TableHead>}
                  <TableHead className="text-right">Stok</TableHead>
                  <TableHead className="pr-5">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="pl-5">
                      <div className="flex items-center gap-3">
                        <div className="bg-muted relative size-10 shrink-0 overflow-hidden rounded-md border">
                          {p.imageUrl ? (
                            <Image
                              src={p.imageUrl}
                              alt=""
                              fill
                              sizes="40px"
                              className="object-cover"
                            />
                          ) : (
                            <PackageIcon className="text-muted-foreground m-auto mt-2.5 size-4" />
                          )}
                        </div>
                        <div>
                          {canManage ? (
                            <Link
                              href={`/products/${p.id}`}
                              className="font-medium hover:underline"
                            >
                              {p.name}
                            </Link>
                          ) : (
                            <span className="font-medium">{p.name}</span>
                          )}
                          <div className="text-muted-foreground text-xs">
                            {p.hasVariants ? `${p.variantCount} varian` : p.sku}
                          </div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{p.categoryName ?? "-"}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {priceText(p.minPrice, p.maxPrice)}
                    </TableCell>
                    {canCost && (
                      <TableCell className="text-muted-foreground text-right tabular-nums">
                        {p.minCost ? formatRupiah(p.minCost) : "-"}
                      </TableCell>
                    )}
                    <TableCell className="text-right tabular-nums">
                      {p.stock == null ? (
                        <span className="text-muted-foreground">Tidak dilacak</span>
                      ) : (
                        <span className={p.lowStock ? "text-warning font-medium" : undefined}>
                          {qty(p.stock)} {p.unit}
                        </span>
                      )}
                      {p.lowStock && <div className="text-warning text-xs">Stok menipis</div>}
                    </TableCell>
                    <TableCell className="pr-5">
                      <Badge variant={STATUS_VARIANT[p.status]}>{STATUS_LABEL[p.status]}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-sm">
          <span className="text-muted-foreground">
            Halaman {page} dari {pages}
          </span>
          <Button variant="outline" size="sm" asChild>
            <Link
              href={pageHref(page - 1)}
              aria-disabled={page <= 1}
              className={page <= 1 ? "pointer-events-none opacity-50" : ""}
            >
              Sebelumnya
            </Link>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link
              href={pageHref(page + 1)}
              aria-disabled={page >= pages}
              className={page >= pages ? "pointer-events-none opacity-50" : ""}
            >
              Berikutnya
            </Link>
          </Button>
        </div>
      )}
    </div>
  );
}
