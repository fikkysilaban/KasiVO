import { type NextRequest } from "next/server";
import { getContext, can } from "@/lib/session";
import { prisma } from "@/lib/db";
import { buildReport } from "@/modules/reports/build";
import { parseReportParams } from "@/modules/reports/params";
import { toPdf, toXlsx } from "@/modules/reports/export";

/** GET /reports/export?tab=&from=&to=&outlet=&g=&format=xlsx|pdf (REP-08). */
export async function GET(req: NextRequest) {
  const ctx = await getContext();
  if (!ctx) return new Response("Sesi berakhir, silakan masuk kembali", { status: 401 });
  if (!can(ctx, "report.view") || !can(ctx, "report.export")) return new Response("Anda tidak punya izin ekspor laporan", { status: 403 });
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const format = sp.format === "pdf" ? "pdf" : "xlsx";
  const p = parseReportParams(ctx, sp);
  const doc = await buildReport(ctx, p.tab, p.range, p.g, p.meta);
  const body = format === "pdf" ? await toPdf(doc, ctx.tenantName) : await toXlsx(doc, ctx.tenantName);
  await prisma.auditLog.create({
    data: { tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action: "report.export", entityType: "Report", entityId: p.tab, after: { format, from: p.range.from, to: p.range.to, outlets: p.range.outletIds.length } },
  });
  const name = `KasiVO-${p.tab}-${p.range.from}_${p.range.to}.${format}`;
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
