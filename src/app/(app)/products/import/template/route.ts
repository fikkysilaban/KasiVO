import { getContext } from "@/lib/session";
import { importTemplateXlsx } from "@/modules/catalog/transfer";

/** GET /products/import/template: blank import template with examples and a help sheet. */
export async function GET() {
  const ctx = await getContext();
  if (!ctx) return new Response("Sesi berakhir, silakan masuk kembali", { status: 401 });
  const body = await importTemplateXlsx();
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="KasiVO-templat-impor-produk.xlsx"',
      "Cache-Control": "private, no-store",
    },
  });
}
