import { getContext, can } from "@/lib/session";
import { prisma } from "@/lib/db";
import { exportProductsXlsx } from "@/modules/catalog/transfer";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** GET /products/export: all products and variants as .xlsx (PROD-11). */
export async function GET() {
  const ctx = await getContext();
  if (!ctx) return new Response("Sesi berakhir, silakan masuk kembali", { status: 401 });
  if (!can(ctx, "product.view")) return new Response("Anda tidak punya izin melihat produk", { status: 403 });
  const body = await exportProductsXlsx(ctx);
  await prisma.auditLog.create({
    data: { tenantId: ctx.tenantId, actorId: ctx.membershipId, actorUserId: ctx.userId, action: "product.export", entityType: "Product" },
  });
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
  return new Response(new Uint8Array(body), {
    headers: { "Content-Type": XLSX, "Content-Disposition": `attachment; filename="KasiVO-produk-${date}.xlsx"`, "Cache-Control": "private, no-store" },
  });
}
