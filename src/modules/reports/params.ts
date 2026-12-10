import "server-only";
import type { AppContext } from "@/lib/session";
import { businessDateString } from "@/lib/time";
import { REPORT_TABS, type ReportTab } from "./build";
import { reportOutlets, type Granularity } from "./queries";

const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const fmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const formatDay = (d: string) => fmt.format(new Date(`${d}T00:00:00Z`));

export function presets(today: string) {
  const y = Number(today.slice(0, 4));
  const firstThis = `${today.slice(0, 8)}01`;
  const lastPrevEnd = addDays(firstThis, -1);
  return [
    { key: "today", label: "Hari ini", from: today, to: today },
    { key: "7d", label: "7 hari", from: addDays(today, -6), to: today },
    { key: "30d", label: "30 hari", from: addDays(today, -29), to: today },
    { key: "month", label: "Bulan ini", from: firstThis, to: today },
    { key: "prev", label: "Bulan lalu", from: `${lastPrevEnd.slice(0, 8)}01`, to: lastPrevEnd },
    { key: "year", label: `Tahun ${y}`, from: `${y}-01-01`, to: today },
  ];
}

export function parseReportParams(ctx: AppContext, sp: Record<string, string | string[] | undefined>) {
  const tz = ctx.outlets.find((o) => o.id === ctx.activeOutletId)?.timezone;
  const today = businessDateString(new Date(), tz);
  let from = isDate(sp.from) ? sp.from : `${today.slice(0, 8)}01`;
  let to = isDate(sp.to) ? sp.to : today;
  if (from > to) [from, to] = [to, from];
  // At most about two years per report keeps queries and exports fast.
  if (Date.parse(to) - Date.parse(from) > 731 * 86_400_000) from = addDays(to, -731);
  const tab = (Object.keys(REPORT_TABS) as ReportTab[]).find((t) => t === sp.tab) ?? "summary";
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
  const g: Granularity = sp.g === "day" || sp.g === "week" || sp.g === "month" ? sp.g : days > 62 ? "month" : days > 31 ? "week" : "day";
  const outlet = typeof sp.outlet === "string" ? sp.outlet : undefined;
  const outletIds = reportOutlets(ctx, outlet);
  const outletLabel = outlet === "all" ? "Semua outlet" : ctx.outlets.find((o) => o.id === outletIds[0])?.name ?? "";
  const generated = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: tz }).format(new Date());
  return {
    tab, g, today, outlet: outlet === "all" ? "all" : outletIds[0],
    range: { from, to, outletIds },
    meta: { period: `${formatDay(from)} – ${formatDay(to)} · dibuat ${generated}`, outletLabel },
  };
}
