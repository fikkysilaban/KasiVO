import type { Metadata } from "next";
import Link from "next/link";
import { FileSpreadsheetIcon, FileTextIcon } from "lucide-react";
import { requireContext, can } from "@/lib/session";
import { formatRupiah } from "@/lib/money";
import { cn } from "@/lib/utils";
import { buildReport, REPORT_TABS, type Column, type Row } from "@/modules/reports/build";
import { parseReportParams, presets } from "@/modules/reports/params";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { selectClass } from "@/components/shared/form-classes";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "Laporan" };

const qty = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 });
function cell(c: Column, v: Row[string]) {
  if (v == null || v === "") return "-";
  if (c.type === "money") return Number(v) === 0 ? formatRupiah(0) : formatRupiah(v);
  if (c.type === "number") return qty.format(Number(v));
  if (c.type === "percent") return `${String(v).replace(".", ",")}%`;
  return String(v);
}
const STRONG = new Set(["Penjualan bersih", "Pendapatan", "Laba kotor", "Laba bersih"]);

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const ctx = await requireContext();
  if (!can(ctx, "report.view")) return <Forbidden />;
  const sp = await searchParams;
  const p = parseReportParams(ctx, sp);
  const doc = await buildReport(ctx, p.tab, p.range, p.g, p.meta);
  const q = (over: Record<string, string>) => new URLSearchParams({ tab: p.tab, from: p.range.from, to: p.range.to, outlet: p.outlet, g: p.g, ...over }).toString();
  const canExport = can(ctx, "report.export");

  return (
    <div className="grid min-w-0 gap-6">
      <PageHeader title="Laporan" description={`${p.meta.outletLabel} · ${doc.period}`}
        actions={canExport && (
          <>
            <Button variant="outline" asChild><a href={`/reports/export?${q({ format: "xlsx" })}`}><FileSpreadsheetIcon /> Excel</a></Button>
            <Button variant="outline" asChild><a href={`/reports/export?${q({ format: "pdf" })}`}><FileTextIcon /> PDF</a></Button>
          </>
        )} />
      <nav aria-label="Jenis laporan" className="-mx-1 flex gap-1 overflow-x-auto border-b px-1">
        {Object.entries(REPORT_TABS).map(([k, label]) => (
          <Link key={k} href={`/reports?${q({ tab: k })}`} aria-current={p.tab === k ? "page" : undefined}
            className={cn("-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm", p.tab === k ? "border-primary font-medium text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>
            {label}
          </Link>
        ))}
      </nav>
      {p.tab !== "stock" && (
        <div className="grid gap-3">
          <div className="flex flex-wrap gap-1.5">
            {presets(p.today).map((pr) => (
              <Button key={pr.key} size="sm" variant={pr.from === p.range.from && pr.to === p.range.to ? "default" : "outline"} asChild>
                <Link href={`/reports?${q({ from: pr.from, to: pr.to, g: "" })}`}>{pr.label}</Link>
              </Button>
            ))}
          </div>
          <form className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="tab" value={p.tab} />
            <div className="grid gap-1"><Label htmlFor="r-from" className="text-xs">Dari</Label><Input id="r-from" type="date" name="from" defaultValue={p.range.from} className="w-auto" /></div>
            <div className="grid gap-1"><Label htmlFor="r-to" className="text-xs">Sampai</Label><Input id="r-to" type="date" name="to" defaultValue={p.range.to} className="w-auto" /></div>
            {p.tab === "summary" && (
              <div className="grid gap-1">
                <Label htmlFor="r-g" className="text-xs">Kelompokkan</Label>
                <select id="r-g" name="g" defaultValue={p.g} className={`${selectClass} sm:w-36`}>
                  <option value="day">Harian</option><option value="week">Mingguan</option><option value="month">Bulanan</option>
                </select>
              </div>
            )}
            {ctx.outlets.length > 1 && (
              <div className="grid gap-1">
                <Label htmlFor="r-outlet" className="text-xs">Outlet</Label>
                <select id="r-outlet" name="outlet" defaultValue={p.outlet} className={`${selectClass} sm:w-44`}>
                  {ctx.outlets.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  <option value="all">Semua outlet</option>
                </select>
              </div>
            )}
            {ctx.outlets.length <= 1 && <input type="hidden" name="outlet" value={p.outlet} />}
            <Button type="submit" variant="secondary">Tampilkan</Button>
          </form>
        </div>
      )}
      {doc.kpis.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {doc.kpis.map((k) => (
            <Card key={k.label} className="gap-1">
              <CardHeader><CardTitle className="text-sm font-medium text-muted-foreground">{k.label}</CardTitle></CardHeader>
              <CardContent>
                <div className={cn("text-2xl font-semibold tabular-nums", k.type === "money" && Number(k.value) < 0 && "text-destructive")}>{k.type === "money" ? formatRupiah(k.value) : k.value}</div>
                {k.hint && <div className="text-xs text-muted-foreground">{k.hint}</div>}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      <div className={cn("grid gap-6", p.tab === "summary" && "2xl:grid-cols-[420px_minmax(0,1fr)]")}>
        {doc.tables.map((t) => (
          <Card key={t.title} className="h-fit min-w-0 py-0">
            <CardHeader className="pt-5"><CardTitle>{t.title}</CardTitle></CardHeader>
            <CardContent className="px-0">
              {t.rows.length === 0 ? <p className="px-6 pb-6 text-sm text-muted-foreground">Belum ada data di periode ini.</p> : (
                <Table>
                  <TableHeader>
                    <TableRow>{t.columns.map((c, i) => <TableHead key={c.key} className={cn(i === 0 && "pl-6", i === t.columns.length - 1 && "pr-6", c.type !== "text" && "text-right")}>{c.label}</TableHead>)}</TableRow>
                  </TableHeader>
                  <TableBody>
                    {t.rows.map((r, ri) => (
                      <TableRow key={ri} className={cn(t.title === "Laba rugi" && STRONG.has(String(r.label)) && "bg-muted/40 font-semibold")}>
                        {t.columns.map((c, i) => (
                          <TableCell key={c.key} className={cn(i === 0 && "pl-6", i === t.columns.length - 1 && "pr-6", c.type !== "text" && "text-right tabular-nums",
                            c.type === "money" && Number(r[c.key] ?? 0) < 0 && "text-destructive", r.status === "Menipis" && c.key === "quantity" && "font-medium text-warning")}>
                            {cell(c, r[c.key])}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                  {t.total && (
                    <TableFooter>
                      <TableRow>
                        {t.columns.map((c, i) => <TableCell key={c.key} className={cn("font-semibold", i === 0 && "pl-6", i === t.columns.length - 1 && "pr-6", c.type !== "text" && "text-right tabular-nums")}>{t.total![c.key] != null ? cell(c, t.total![c.key]) : ""}</TableCell>)}
                      </TableRow>
                    </TableFooter>
                  )}
                </Table>
              )}
              {t.note && <p className="px-6 py-4 text-xs text-muted-foreground">{t.note}</p>}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
