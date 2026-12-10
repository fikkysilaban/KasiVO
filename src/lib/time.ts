/**
 * Time helpers (NFR-07). Timestamps are stored in UTC; reports group by
 * `businessDate`, the calendar date in the outlet's timezone (default WIB).
 */
export const DEFAULT_TIMEZONE = "Asia/Jakarta";

/** Calendar date (YYYY-MM-DD) of an instant in a timezone. */
export function businessDateString(instant: Date, timeZone = DEFAULT_TIMEZONE): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
  return parts; // en-CA formats as YYYY-MM-DD
}

/** Date object for a Prisma @db.Date column (UTC midnight of the business date). */
export function businessDate(instant: Date, timeZone = DEFAULT_TIMEZONE): Date {
  return new Date(`${businessDateString(instant, timeZone)}T00:00:00.000Z`);
}

/** Compact date for document numbers: 20261210 */
export function compactDate(instant: Date, timeZone = DEFAULT_TIMEZONE): string {
  return businessDateString(instant, timeZone).replaceAll("-", "");
}

const TZ_LABEL: Record<string, string> = {
  "Asia/Jakarta": "WIB",
  "Asia/Pontianak": "WIB",
  "Asia/Makassar": "WITA",
  "Asia/Jayapura": "WIT",
};

/** UI format: "10 Des 2026, 17.10 WIB" */
export function formatDateTime(instant: Date, timeZone = DEFAULT_TIMEZONE): string {
  const s = new Intl.DateTimeFormat("id-ID", {
    timeZone,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(instant);
  return `${s} ${TZ_LABEL[timeZone] ?? timeZone}`;
}
