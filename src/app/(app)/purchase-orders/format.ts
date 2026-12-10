/** Date-only columns (@db.Date) come back as UTC midnight; format them without a timezone shift. */
const fmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const formatDate = (d: Date | null | undefined) => (d ? fmt.format(d) : "-");
export const isoDate = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : "");
