import type { Metadata } from "next";
import { Suspense } from "react";
import { requireContext, can } from "@/lib/session";
import { formatRupiah } from "@/lib/money";
import { barcodeSvg } from "@/modules/labels/barcode";
import { labelsToPrint } from "@/modules/labels/queries";
import { PrintButton } from "./print-button";

export const metadata: Metadata = { title: "Label Barcode", robots: { index: false, follow: false } };

const LAYOUTS = {
  "thermal-50x30": { page: "50mm 30mm", w: "50mm", h: "30mm", sheet: false },
  "thermal-38x25": { page: "38mm 25mm", w: "38mm", h: "25mm", sheet: false },
  "a4-3x8": { page: "A4", w: "70mm", h: "37mm", sheet: true },
} as const;

async function PrintLabels({ searchParams }: PageProps<"/print/labels">) {
  const ctx = await requireContext();
  if (!can(ctx, "product.view")) return <p className="p-6">Anda tidak punya izin.</p>;
  const sp = await searchParams;
  const layout = LAYOUTS[(String(sp.layout ?? "") in LAYOUTS ? sp.layout : "thermal-50x30") as keyof typeof LAYOUTS];
  const showPrice = sp.price !== "0";
  const items = String(sp.items ?? "").split(",").slice(0, 200).map((s) => {
    const [id, n] = s.split("*");
    return { id: id ?? "", copies: Math.max(1, Math.min(500, Number.parseInt(n ?? "1", 10) || 1)) };
  }).filter((i) => /^[a-z0-9]{10,40}$/i.test(i.id));
  const labels = await labelsToPrint(ctx.tenantId, items);

  return (
    <div className="bg-white text-black">
      <style>{`
        @page { size: ${layout.page}; margin: ${layout.sheet ? "10mm 0 0 0" : "0"}; }
        @media print { .no-print { display: none !important; } body { background: white; } }
        .labels { display: ${layout.sheet ? "grid" : "block"}; grid-template-columns: repeat(3, ${layout.w}); }
        .label { width: ${layout.w}; height: ${layout.h}; box-sizing: border-box; padding: 1.5mm 2mm; overflow: hidden;
          display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.5mm;
          ${layout.sheet ? "" : "page-break-after: always; break-after: page;"} }
        .label svg { width: 100%; height: auto; max-height: 60%; }
        @media screen { .label { outline: 1px dashed #ccc; margin: 2px; } .labels { padding: 8px; } }
      `}</style>
      <div className="no-print flex items-center gap-3 border-b p-3 text-sm">
        <PrintButton />
        <span>{labels.length} label · atur printer ke ukuran kertas yang sama dan skala 100%.</span>
      </div>
      <div className="labels">
        {labels.map((l) => (
          <div key={l.key} className="label">
            <div className="w-full truncate text-center text-[8pt] font-semibold leading-tight">{l.name}</div>
            <div className="w-full" dangerouslySetInnerHTML={{ __html: barcodeSvg(l.code) }} />
            {showPrice && <div className="text-[10pt] font-bold leading-none">{formatRupiah(l.price)}</div>}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Page(props: PageProps<"/print/labels">) {
  return (
    <Suspense>
      <PrintLabels {...props} />
    </Suspense>
  );
}
