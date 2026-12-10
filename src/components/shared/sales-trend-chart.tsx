import { formatRupiah } from "@/lib/money";

type Point = { date: string; total: string; transactions: number };
const DAYS = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

/** Lightweight SVG bar chart (no chart library needed for Phase 1). */
export function SalesTrendChart({ data }: { data: Point[] }) {
  const max = Math.max(...data.map((d) => Number(d.total)), 0);
  const W = 640, H = 220, padL = 8, padB = 28, barGap = 12;
  const bw = (W - padL * 2 - barGap * (data.length - 1)) / data.length;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-56 w-full" role="img" aria-label="Grafik penjualan harian">
      <line x1={padL} x2={W - padL} y1={H - padB} y2={H - padB} stroke="var(--border)" />
      {data.map((d, i) => {
        const v = Number(d.total);
        const h = max > 0 ? ((H - padB - 16) * v) / max : 0;
        const x = padL + i * (bw + barGap);
        const day = DAYS[new Date(`${d.date}T00:00:00Z`).getUTCDay()];
        return (
          <g key={d.date}>
            <title>{`${d.date}: ${formatRupiah(d.total)} · ${d.transactions} transaksi`}</title>
            <rect x={x} y={H - padB - Math.max(h, v > 0 ? 2 : 0)} width={bw} height={Math.max(h, v > 0 ? 2 : 0)} rx={4} fill="var(--primary)" opacity={i === data.length - 1 ? 1 : 0.55} />
            <text x={x + bw / 2} y={H - 8} textAnchor="middle" fontSize="12" fill="var(--muted-foreground)">
              {day} {Number(d.date.slice(8))}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
