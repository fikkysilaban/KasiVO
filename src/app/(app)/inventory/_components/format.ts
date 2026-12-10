const nf = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 });
/** Quantity for display: "1.250", "2,5" (Indonesian separators). */
export const qty = (v: string | number) => nf.format(Number(v));
export const signedQty = (v: string) => (Number(v) > 0 ? `+${qty(v)}` : qty(v));
