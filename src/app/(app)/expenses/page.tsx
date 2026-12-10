import type { Metadata } from "next";
import { ImageIcon, SearchIcon, WalletIcon } from "lucide-react";
import { requireContext, can } from "@/lib/session";
import { businessDateString } from "@/lib/time";
import { formatRupiah } from "@/lib/money";
import { imagesEnabled } from "@/modules/catalog/images";
import { ensureExpenseCategories } from "@/modules/expenses/service";
import { listExpenseCategories, listExpenses } from "@/modules/expenses/queries";
import { PAYMENT_METHODS } from "@/modules/sales/schemas";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { EmptyState } from "@/components/shared/empty-state";
import { selectClass } from "@/components/shared/form-classes";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Pager } from "../inventory/_components/pager";
import { formatDate, isoDate } from "../purchase-orders/format";
import { ExpenseSheet } from "./expense-form";
import { CategoriesSheet } from "./categories-sheet";

export const metadata: Metadata = { title: "Biaya Operasional" };

const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

export default async function ExpensesPage({ searchParams }: PageProps<"/expenses">) {
  const ctx = await requireContext();
  if (!can(ctx, "expense.manage")) return <Forbidden />;
  await ensureExpenseCategories(ctx.tenantId);
  const sp = await searchParams;
  const tz = ctx.outlets.find((o) => o.id === ctx.activeOutletId)?.timezone;
  const today = businessDateString(new Date(), tz);
  const from = isDate(sp.from) ? sp.from : `${today.slice(0, 8)}01`;
  const to = isDate(sp.to) ? sp.to : today;
  const categoryId = typeof sp.category === "string" && sp.category ? sp.category : undefined;
  const q = typeof sp.q === "string" ? sp.q : undefined;
  const page = Number.parseInt(String(sp.page ?? "1"), 10) || 1;
  const [categories, data] = await Promise.all([listExpenseCategories(ctx.tenantId), listExpenses(ctx, { from, to, categoryId, q, page })]);
  const photos = imagesEnabled();
  const outlet = ctx.outlets.find((o) => o.id === ctx.activeOutletId)?.name;

  return (
    <div className="grid gap-6">
      <PageHeader title="Biaya Operasional" description={`Outlet ${outlet}`}
        actions={<>
          <CategoriesSheet categories={categories} />
          <ExpenseSheet trigger="new" categories={categories} photosEnabled={photos}
            initial={{ businessDate: today, categoryId: "", amount: "", method: "CASH", description: "", photoUrl: null }} />
        </>} />
      <form className="flex flex-wrap items-end gap-2" role="search">
        <div className="grid gap-1"><Label htmlFor="f-from" className="text-xs">Dari</Label><Input id="f-from" type="date" name="from" defaultValue={from} className="w-auto" /></div>
        <div className="grid gap-1"><Label htmlFor="f-to" className="text-xs">Sampai</Label><Input id="f-to" type="date" name="to" defaultValue={to} className="w-auto" /></div>
        <select name="category" defaultValue={categoryId ?? ""} className={`${selectClass} sm:w-48`} aria-label="Kategori">
          <option value="">Semua kategori</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <div className="relative min-w-48 flex-1">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input name="q" defaultValue={q} placeholder="Cari keterangan" className="pl-9" aria-label="Cari biaya" />
        </div>
        <Button type="submit" variant="secondary">Terapkan</Button>
      </form>
      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <Card className="py-0">
          <CardContent className="px-0">
            {data.rows.length === 0 ? (
              <EmptyState icon={WalletIcon} className="m-5" title="Belum ada biaya di periode ini" description="Catat sewa, listrik, gaji, dan pengeluaran lain agar laba bersih di laporan akurat." />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-5">Tanggal</TableHead>
                    <TableHead>Keterangan</TableHead>
                    <TableHead>Kategori</TableHead>
                    <TableHead className="text-right">Nominal</TableHead>
                    <TableHead className="pr-5"><span className="sr-only">Aksi</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.rows.map((e) => (
                    <TableRow key={e.id}>
                      <TableCell className="whitespace-nowrap pl-5">{formatDate(e.businessDate)}</TableCell>
                      <TableCell>
                        <div className="font-medium">{e.description}</div>
                        <div className="flex items-center gap-1 text-xs text-muted-foreground">
                          {PAYMENT_METHODS[e.method]} · {e.createdBy.user.name}
                          {e.attachmentUrl && <a href={e.attachmentUrl} target="_blank" rel="noopener" className="inline-flex items-center gap-0.5 text-primary hover:underline"><ImageIcon className="size-3" /> Nota</a>}
                        </div>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{e.category.name}</TableCell>
                      <TableCell className="text-right font-medium tabular-nums">{formatRupiah(e.amount)}</TableCell>
                      <TableCell className="pr-5 text-right">
                        <ExpenseSheet trigger="edit" categories={categories.some((c) => c.id === e.category.id) ? categories : [...categories, e.category]} photosEnabled={photos}
                          initial={{ id: e.id, businessDate: isoDate(e.businessDate), categoryId: e.category.id, amount: e.amount.toFixed(2).replace(/\.00$/, ""), method: e.method, description: e.description, photoUrl: e.attachmentUrl }} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
        <Card className="h-fit">
          <CardHeader><CardTitle>Total periode ini</CardTitle></CardHeader>
          <CardContent className="grid gap-2 text-sm">
            <div className="text-2xl font-semibold tabular-nums">{formatRupiah(data.total)}</div>
            {data.totals.map((t) => (
              <div key={t.id} className="flex justify-between gap-2"><span className="text-muted-foreground">{t.name} ({t.count})</span><span className="tabular-nums">{formatRupiah(t.total)}</span></div>
            ))}
          </CardContent>
        </Card>
      </div>
      <Pager page={data.page} pages={data.pages} params={{ from, to, category: categoryId, q }} />
    </div>
  );
}
