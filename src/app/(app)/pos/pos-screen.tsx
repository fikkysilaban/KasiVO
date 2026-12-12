"use client";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  CheckCircle2Icon, Loader2Icon, MinusIcon, PauseIcon, PlayIcon, PlusIcon, PrinterIcon, ScanBarcodeIcon, ShoppingCartIcon, Trash2Icon, WifiOffIcon, XIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { selectClass } from "@/components/shared/form-fields";
import { calculateSale, type CalcResult } from "@/modules/sales/calc";
import { checkoutAction, type CheckoutResult } from "@/modules/sales/actions";
import { PAYMENT_METHODS } from "@/modules/sales/schemas";
import type { PosCatalog } from "@/modules/sales/queries";
import type { PosCustomer } from "@/modules/customers/actions";
import { CustomerPicker } from "./customer-picker";
import { QrisPanel } from "./qris-panel";
import { formatRupiah, money } from "@/lib/money";
import { cn } from "@/lib/utils";

type Product = PosCatalog["products"][number];
type Variant = Product["variants"][number];
type Discount = { type: "PERCENT" | "FIXED"; value: string } | null;
type Line = {
  variantId: string; productName: string; variantName: string | null; sku: string; unit: string; price: string;
  quantity: string; discount: Discount; note: string; taxable: boolean; trackStock: boolean; allowNegative: boolean; stock: string;
};
type Method = keyof typeof PAYMENT_METHODS;
type PaymentRow = { method: Method; amount: string; reference: string; gatewayPaymentId?: string };
type HeldCart = { id: string; at: string; lines: Line[]; discount: Discount; note: string; customer?: PosCustomer | null };

const qtyFmt = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 });
/** Parses Indonesian-style numbers typed by the cashier ("50.000", "1,5"); NaN when invalid. */
function parseNum(v: string, kind: "money" | "qty" = "money") {
  const s = v.replace(/rp/gi, "").replace(/\s/g, "");
  if (!s) return Number.NaN;
  const normalized = kind === "money" && (/^\d+(\.\d{3})+(,\d{1,2})?$/.test(s) || s.includes(",")) ? s.replace(/\./g, "").replace(",", ".") : s.replace(",", ".");
  return /^\d+(\.\d+)?$/.test(normalized) ? Number(normalized) : Number.NaN;
}
const newKey = () => crypto.randomUUID();

function useOnline() {
  return useSyncExternalStore(
    (cb) => { window.addEventListener("online", cb); window.addEventListener("offline", cb); return () => { window.removeEventListener("online", cb); window.removeEventListener("offline", cb); }; },
    () => navigator.onLine,
    () => true,
  );
}

export function PosScreen({
  catalog, outletId, canDiscount, unlimitedDiscount, canPickCustomer, canCreateCustomer, canPayLater,
}: { catalog: PosCatalog; outletId: string; canDiscount: boolean; unlimitedDiscount: boolean; canPickCustomer: boolean; canCreateCustomer: boolean; canPayLater: boolean }) {
  const { settings, categories, products } = catalog;
  const online = useOnline();
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [orderDiscount, setOrderDiscount] = useState<Discount>(null);
  const [note, setNote] = useState("");
  const [customer, setCustomer] = useState<PosCustomer | null>(null);
  const [payLater, setPayLater] = useState(false);
  const [approvalPin, setApprovalPin] = useState("");
  // Typed points belong to one customer; picking another customer clears them.
  const [redeemFor, setRedeemFor] = useState<{ customerId: string | null; value: string }>({ customerId: null, value: "" });
  const [editing, setEditing] = useState<string | null>(null);
  const [variantPick, setVariantPick] = useState<Product | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [payments, setPayments] = useState<PaymentRow[]>([{ method: "CASH", amount: "", reference: "" }]);
  const [idemKey, setIdemKey] = useState(newKey);
  const [result, setResult] = useState<Extract<CheckoutResult, { ok: true }> | null>(null);
  const [pending, startTransition] = useTransition();
  const [held, setHeld] = useState<HeldCart[]>([]);
  const heldKey = `kasivo:held:${outletId}`;

  useEffect(() => {
    try {
      const raw = localStorage.getItem(heldKey);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from browser storage after mount
      if (raw) setHeld(JSON.parse(raw));
    } catch {}
  }, [heldKey]);
  const saveHeld = (h: HeldCart[]) => { setHeld(h); localStorage.setItem(heldKey, JSON.stringify(h)); };

  const variantIndex = useMemo(() => {
    const m = new Map<string, { product: Product; variant: Variant }>();
    for (const p of products) for (const v of p.variants) {
      m.set(v.sku.toLowerCase(), { product: p, variant: v });
      if (v.barcode) m.set(v.barcode, { product: p, variant: v });
    }
    return m;
  }, [products]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => (!category || p.categoryId === category) && (!q || p.name.toLowerCase().includes(q) || p.variants.some((v) => v.sku.toLowerCase().includes(q) || v.barcode === query.trim())));
  }, [products, query, category]);

  const addVariant = useCallback((p: Product, v: Variant) => {
    setResult(null);
    setLines((ls) => {
      const i = ls.findIndex((l) => l.variantId === v.id);
      if (i >= 0) return ls.map((l, j) => (j === i ? { ...l, quantity: String(parseNum(l.quantity, "qty") + 1) } : l));
      return [...ls, {
        variantId: v.id, productName: p.name, variantName: v.name, sku: v.sku, unit: p.unit, price: v.price, quantity: "1", discount: null, note: "",
        taxable: p.taxable, trackStock: p.trackStock, allowNegative: p.allowNegativeStock, stock: v.stock,
      }];
    });
  }, []);

  const addProduct = (p: Product) => (p.variants.length === 1 ? addVariant(p, p.variants[0]) : setVariantPick(p));

  const onSearchEnter = () => {
    const code = query.trim();
    if (!code) return;
    const hit = variantIndex.get(code) ?? variantIndex.get(code.toLowerCase());
    if (hit) { addVariant(hit.product, hit.variant); setQuery(""); return; }
    if (shown.length === 1) { addProduct(shown[0]); setQuery(""); return; }
    toast.error(`Produk "${code}" tidak ditemukan`);
  };

  // Loyalty points (Phase 4): redeemed as a discount, only with a customer who has enough points.
  const loyalty = settings.loyalty;
  const redeem = redeemFor.customerId === (customer?.id ?? null) ? redeemFor.value : "";
  const setRedeem = (value: string) => setRedeemFor({ customerId: customer?.id ?? null, value });
  const canRedeem = loyalty != null && customer != null && customer.points >= loyalty.minRedeem;
  const redeemTyped = canRedeem ? Math.min(Number.parseInt(redeem || "0", 10) || 0, customer!.points) : 0;
  const redeemPoints = canRedeem && redeemTyped >= loyalty!.minRedeem ? redeemTyped : 0;


  // Totals for display. The server recomputes everything from database prices.
  const cashOnly = payments.every((p) => p.method === "CASH");
  const calc: CalcResult | null = useMemo(() => {
    if (!lines.length) return null;
    try {
      return calculateSale(
        lines.map((l) => ({ quantity: parseNum(l.quantity, "qty") || 0, unitPrice: l.price, taxable: l.taxable, discount: l.discount && { type: l.discount.type, value: parseNum(l.discount.value) || 0 } })),
        orderDiscount && { type: orderDiscount.type, value: parseNum(orderDiscount.value) || 0 },
        settings,
        { cashOnly, pointsDiscount: redeemPoints > 0 && loyalty ? redeemPoints * Number(loyalty.pointValue) : undefined },
      );
    } catch {
      return null;
    }
  }, [lines, orderDiscount, settings, cashOnly, redeemPoints, loyalty]);
  const invalidQty = lines.some((l) => !(parseNum(l.quantity, "qty") > 0));
  const overDiscount = !unlimitedDiscount && calc != null && calc.discountPercent.greaterThan(settings.maxDiscountPct);
  const stockShort = lines.filter((l) => l.trackStock && !l.allowNegative && parseNum(l.quantity, "qty") > Number(l.stock));

  // Payment math (display only)
  const total = calc?.total ?? money(0);
  const nonCash = payments.filter((p) => p.method !== "CASH").reduce((a, p) => a.plus(parseNum(p.amount) || 0), money(0));
  const cashRow = payments.find((p) => p.method === "CASH");
  const tendered = cashRow ? money(parseNum(cashRow.amount) || 0) : money(0);
  const remaining = total.minus(nonCash);
  const change = cashRow ? tendered.minus(remaining) : money(0);
  // Dynamic QRIS (store gateway): a QRIS line counts only once the gateway confirmed it.
  const dynamicQris = settings.qrisDynamic != null;
  const qrisUnpaid = dynamicQris && payments.some((p) => p.method === "QRIS" && !p.gatewayPaymentId);
  const payReady = calc != null && !qrisUnpaid && !nonCash.greaterThan(total) && (cashRow ? !change.isNegative() : remaining.isZero());
  // Pay later: whatever is not paid now becomes the customer's receivable.
  const laterPaid = nonCash.plus(cashRow ? money(Math.min(tendered.toNumber(), Math.max(0, remaining.toNumber()))) : 0);
  const laterDue = total.minus(laterPaid);
  const laterReady = calc != null && customer != null && !qrisUnpaid && !nonCash.greaterThan(total);

  const remainingNum = Math.max(0, remaining.toNumber());
  const quickCash = useMemo(() => {
    const opts = new Set<number>([remainingNum]);
    for (const step of [5000, 10000, 20000, 50000, 100000]) opts.add(Math.ceil(remainingNum / step) * step);
    return [...opts].filter((v) => v > 0).sort((a, b) => a - b).slice(0, 5);
  }, [remainingNum]);

  function resetSale() {
    setLines([]); setOrderDiscount(null); setNote(""); setEditing(null); setCustomer(null); setApprovalPin(""); setRedeemFor({ customerId: null, value: "" });
    setPayments([{ method: "CASH", amount: "", reference: "" }]);
    setIdemKey(newKey());
  }

  function pay() {
    if (!calc) return;
    const payload = {
      idempotencyKey: idemKey,
      items: lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity, discount: l.discount, note: l.note || undefined })),
      discount: orderDiscount,
      note: note || undefined,
      customerId: customer?.id ?? null,
      payLater,
      redeemPoints,
      ...(overDiscount ? { approvalPin } : {}),
      payments: payments.filter((p) => !(payLater && p.method === "CASH" && !(parseNum(p.amount) > 0))).map((p) => (p.method === "CASH" ? { method: p.method, tendered: p.amount || remaining.toFixed(2) } : { method: p.method, amount: p.amount, reference: p.reference || undefined, gatewayPaymentId: p.gatewayPaymentId })),
    };
    startTransition(async () => {
      try {
        const r = await checkoutAction(payload);
        if (!r.ok) { toast.error(r.message); return; }
        setResult(r);
        setPayOpen(false);
        resetSale();
        searchRef.current?.focus();
      } catch {
        // Network error: keep the same idempotency key so a retry cannot charge twice.
        toast.error("Koneksi terputus. Periksa internet lalu tekan Bayar lagi; transaksi tidak akan tercatat dua kali.");
      }
    });
  }

  function openPay() {
    setPayments([{ method: "CASH", amount: "", reference: "" }]);
    setPayLater(false);
    setPayOpen(true);
  }

  const lineLabel = (l: Line) => (l.variantName ? `${l.productName} (${l.variantName})` : l.productName);

  return (
    <div className="-mx-4 -my-6 grid min-h-[calc(100dvh-3.5rem)] sm:-mx-6 lg:-mx-8 lg:grid-cols-[1fr_400px]">
      {/* Catalog */}
      <section className="flex min-w-0 flex-col gap-3 p-4 sm:p-6" aria-label="Daftar produk">
        {!online && (
          <div role="alert" className="flex items-center gap-2 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            <WifiOffIcon className="size-4" /> Tidak ada koneksi internet. Pembayaran dinonaktifkan sampai koneksi kembali.
          </div>
        )}
        <div className="relative">
          <ScanBarcodeIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={searchRef}
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onSearchEnter(); } }}
            placeholder="Cari produk atau scan barcode"
            aria-label="Cari produk atau scan barcode"
            className="h-11 pl-9 text-base"
          />
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Kategori">
          {[{ id: null, name: "Semua" }, ...categories].map((c) => (
            <button key={c.id ?? "all"} role="tab" aria-selected={category === c.id} onClick={() => setCategory(c.id)}
              className={cn("whitespace-nowrap rounded-full border px-3 py-1 text-sm", category === c.id ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-accent")}>
              {c.name}
            </button>
          ))}
        </div>
        {products.length === 0 ? (
          <div className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
            Belum ada produk aktif. <Link href="/products/new" className="text-primary underline">Tambah produk</Link> terlebih dahulu.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {shown.map((p) => {
              const prices = p.variants.map((v) => Number(v.price));
              const min = Math.min(...prices);
              const stock = p.variants.reduce((a, v) => a + Number(v.stock), 0);
              const out = p.trackStock && !p.allowNegativeStock && p.variants.every((v) => Number(v.stock) <= 0);
              return (
                <button key={p.id} onClick={() => addProduct(p)} disabled={out}
                  className="flex min-h-24 flex-col justify-between overflow-hidden rounded-lg border bg-card p-3 text-left shadow-xs transition hover:border-primary hover:shadow-sm disabled:cursor-not-allowed disabled:opacity-50">
                  {p.imageUrl && (
                    <span className="relative -mx-3 -mt-3 mb-2 block aspect-[4/3]">
                      <Image src={p.imageUrl} alt="" fill sizes="(min-width: 1280px) 200px, 45vw" className="object-cover" />
                    </span>
                  )}
                  <span className="line-clamp-2 text-sm font-medium">{p.name}</span>
                  <span className="mt-2 flex items-end justify-between gap-2">
                    <span className="text-sm font-semibold text-primary">{p.variants.length > 1 ? `mulai ${formatRupiah(min)}` : formatRupiah(min)}</span>
                    {p.trackStock && <span className={cn("text-xs", out ? "text-destructive" : "text-muted-foreground")}>{out ? "Habis" : `${qtyFmt.format(stock)}`}</span>}
                  </span>
                </button>
              );
            })}
            {shown.length === 0 && <p className="col-span-full py-8 text-center text-sm text-muted-foreground">Tidak ada produk yang cocok.</p>}
          </div>
        )}
      </section>

      {/* Cart */}
      <aside className="flex flex-col border-t bg-card lg:sticky lg:top-14 lg:h-[calc(100dvh-3.5rem)] lg:border-l lg:border-t-0" aria-label="Keranjang">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h2 className="flex items-center gap-2 font-semibold"><ShoppingCartIcon className="size-4" /> Keranjang</h2>
          <div className="flex items-center gap-1">
            {held.length > 0 && (
              <select aria-label="Lanjutkan transaksi ditahan" className={cn(selectClass, "h-8 w-auto text-xs")} value=""
                onChange={(e) => {
                  const h = held.find((x) => x.id === e.target.value);
                  if (!h) return;
                  if (lines.length) { toast.error("Kosongkan atau tahan keranjang saat ini dulu"); return; }
                  setLines(h.lines); setOrderDiscount(h.discount); setNote(h.note); setCustomer(h.customer ?? null); setIdemKey(newKey());
                  saveHeld(held.filter((x) => x.id !== h.id));
                }}>
                <option value="">Ditahan ({held.length})</option>
                {held.map((h) => <option key={h.id} value={h.id}>{h.at} · {h.lines.length} item</option>)}
              </select>
            )}
            <Button variant="ghost" size="sm" disabled={!lines.length} onClick={() => {
              saveHeld([...held, { id: newKey(), at: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }), lines, discount: orderDiscount, note, customer }]);
              resetSale();
              toast.success("Transaksi ditahan");
            }}><PauseIcon /> Tahan</Button>
            <Button variant="ghost" size="sm" disabled={!lines.length} onClick={resetSale} aria-label="Kosongkan keranjang"><Trash2Icon /></Button>
            <Button variant="ghost" size="sm" asChild><Link href="/shifts">Shift</Link></Button>
          </div>
        </div>

        {canPickCustomer && <CustomerPicker value={customer} onChange={setCustomer} canCreate={canCreateCustomer} />}

        {result && (
          <div className="m-4 grid gap-3 rounded-lg border border-success/30 bg-success/10 p-4" role="status">
            <div className="flex items-center gap-2 font-semibold text-success"><CheckCircle2Icon className="size-5" /> Transaksi berhasil</div>
            <div className="text-sm">{result.number}</div>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div>Total<div className="text-lg font-semibold">{formatRupiah(result.total)}</div></div>
              <div>Kembalian<div className="text-lg font-semibold">{formatRupiah(result.change)}</div></div>
              {Number(result.due) > 0 && <div className="col-span-2 text-warning">Sisa tagihan (piutang)<div className="text-lg font-semibold">{formatRupiah(result.due)}</div></div>}
              {(result.pointsEarned > 0 || result.pointsRedeemed > 0) && (
                <div className="col-span-2 text-xs text-muted-foreground">
                  {result.pointsRedeemed > 0 && `Tukar ${result.pointsRedeemed} poin. `}{result.pointsEarned > 0 && `Pelanggan dapat ${result.pointsEarned} poin.`}
                </div>
              )}
            </div>
            <div className="flex gap-2">
              {result.receiptToken && (
                <Button size="sm" variant="outline" onClick={() => window.open(`/r/${result.receiptToken}?print=1`, "_blank", "noopener")}><PrinterIcon /> Cetak struk</Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => setResult(null)}><XIcon /> Tutup</Button>
            </div>
          </div>
        )}

        <ul className="flex-1 divide-y overflow-auto">
          {lines.length === 0 && !result && <li className="p-8 text-center text-sm text-muted-foreground">Pilih produk atau scan barcode untuk mulai.</li>}
          {lines.map((l, i) => {
            const lc = calc?.lines[i];
            const short = stockShort.includes(l);
            return (
              <li key={l.variantId} className="px-4 py-2">
                <div className="flex items-start gap-2">
                  <button className="min-w-0 flex-1 text-left" onClick={() => setEditing(editing === l.variantId ? null : l.variantId)} aria-expanded={editing === l.variantId}>
                    <div className="truncate text-sm font-medium">{lineLabel(l)}</div>
                    <div className="text-xs text-muted-foreground">
                      {formatRupiah(l.price)}{l.discount && lc ? ` · diskon ${formatRupiah(lc.discountAmount)}` : ""}{l.note ? ` · ${l.note}` : ""}
                    </div>
                    {short && <div className="text-xs text-destructive">Stok tersedia {qtyFmt.format(Number(l.stock))} {l.unit}</div>}
                  </button>
                  <div className="flex items-center gap-1">
                    <Button size="icon" variant="outline" className="size-7" aria-label={`Kurangi ${lineLabel(l)}`}
                      onClick={() => setLines((ls) => { const q = parseNum(l.quantity, "qty") - 1; return q > 0 ? ls.map((x) => (x === l ? { ...x, quantity: String(q) } : x)) : ls.filter((x) => x !== l); })}>
                      <MinusIcon />
                    </Button>
                    <Input aria-label={`Jumlah ${lineLabel(l)}`} inputMode="decimal" className="h-7 w-12 px-1 text-center" value={l.quantity}
                      onChange={(e) => setLines((ls) => ls.map((x) => (x === l ? { ...x, quantity: e.target.value } : x)))} />
                    <Button size="icon" variant="outline" className="size-7" aria-label={`Tambah ${lineLabel(l)}`}
                      onClick={() => setLines((ls) => ls.map((x) => (x === l ? { ...x, quantity: String((parseNum(l.quantity, "qty") || 0) + 1) } : x)))}>
                      <PlusIcon />
                    </Button>
                  </div>
                  <div className="w-24 text-right text-sm font-medium tabular-nums">{lc ? formatRupiah(lc.lineTotal) : "-"}</div>
                </div>
                {editing === l.variantId && (
                  <div className="mt-2 grid gap-2 rounded-md bg-muted/50 p-2">
                    {canDiscount && (
                      <DiscountField label="Diskon baris" value={l.discount} onChange={(d) => setLines((ls) => ls.map((x) => (x === l ? { ...x, discount: d } : x)))} />
                    )}
                    <div className="grid gap-1">
                      <Label htmlFor={`note-${l.variantId}`} className="text-xs">Catatan</Label>
                      <Input id={`note-${l.variantId}`} className="h-8" maxLength={200} value={l.note} placeholder="Contoh: less sugar"
                        onChange={(e) => setLines((ls) => ls.map((x) => (x === l ? { ...x, note: e.target.value } : x)))} />
                    </div>
                    <Button size="sm" variant="ghost" className="justify-self-start text-destructive" onClick={() => setLines((ls) => ls.filter((x) => x !== l))}><Trash2Icon /> Hapus</Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        {lines.length > 0 && (
          <div className="grid gap-2 border-t p-4 text-sm">
            {canDiscount && <DiscountField label="Diskon transaksi" value={orderDiscount} onChange={setOrderDiscount} />}
            {calc && (
              <dl className="grid gap-1">
                <Row label="Subtotal" value={formatRupiah(calc.subtotal)} />
                {calc.orderDiscountAmount.greaterThan(0) && <Row label="Diskon" value={`- ${formatRupiah(calc.orderDiscountAmount)}`} />}
                {calc.pointsDiscount.greaterThan(0) && <Row label={`Tukar ${redeemPoints} poin`} value={`- ${formatRupiah(calc.pointsDiscount)}`} />}
                {calc.serviceCharge.greaterThan(0) && <Row label={`Biaya layanan ${settings.serviceChargeRate}%`} value={formatRupiah(calc.serviceCharge)} />}
                {settings.taxMode !== "NONE" && calc.taxAmount.greaterThan(0) && (
                  <Row label={`${settings.taxName ?? "Pajak"} ${Number(settings.taxRate)}%${settings.taxMode === "INCLUSIVE" ? " (termasuk)" : ""}`} value={formatRupiah(calc.taxAmount)} />
                )}
                {!calc.roundingAmount.isZero() && <Row label="Pembulatan" value={formatRupiah(calc.roundingAmount)} />}
                <div className="mt-1 flex items-center justify-between text-base font-semibold"><dt>Total</dt><dd className="tabular-nums">{formatRupiah(calc.total)}</dd></div>
              </dl>
            )}
            {overDiscount && (
              <div className="grid gap-1.5 rounded-md border border-warning/40 bg-warning/10 p-2">
                <Label htmlFor="pos-approval-pin" className="text-xs">Diskon melebihi batas {settings.maxDiscountPct}%. Minta supervisor memasukkan PIN:</Label>
                <Input id="pos-approval-pin" type="password" inputMode="numeric" autoComplete="off" maxLength={6} className="h-9 tracking-[0.4em]"
                  value={approvalPin} onChange={(e) => setApprovalPin(e.target.value.replace(/\D/g, "").slice(0, 6))} />
              </div>
            )}
            <Button size="lg" className="h-12 text-base" disabled={!calc || invalidQty || (overDiscount && approvalPin.length !== 6) || stockShort.length > 0 || !online} onClick={openPay}>
              Bayar {calc && formatRupiah(calc.total)}
            </Button>
          </div>
        )}
      </aside>

      {/* Variant chooser */}
      <Sheet open={variantPick != null} onOpenChange={(o) => !o && setVariantPick(null)}>
        <SheetContent side="right" className="w-full sm:max-w-sm">
          <SheetHeader>
            <SheetTitle>{variantPick?.name}</SheetTitle>
            <SheetDescription>Pilih varian</SheetDescription>
          </SheetHeader>
          <div className="grid gap-2 px-4">
            {variantPick?.variants.map((v) => {
              const out = variantPick.trackStock && !variantPick.allowNegativeStock && Number(v.stock) <= 0;
              return (
                <button key={v.id} disabled={out} onClick={() => { addVariant(variantPick, v); setVariantPick(null); searchRef.current?.focus(); }}
                  className="flex items-center justify-between rounded-md border p-3 text-left hover:border-primary disabled:opacity-50">
                  <span>
                    <span className="font-medium">{v.name}</span>
                    {variantPick.trackStock && <span className="ml-2 text-xs text-muted-foreground">{out ? "Habis" : `Stok ${qtyFmt.format(Number(v.stock))}`}</span>}
                  </span>
                  <span className="font-semibold text-primary">{formatRupiah(v.price)}</span>
                </button>
              );
            })}
          </div>
        </SheetContent>
      </Sheet>

      {/* Payment */}
      <Sheet open={payOpen} onOpenChange={(o) => !pending && setPayOpen(o)}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Pembayaran</SheetTitle>
            <SheetDescription>Total {formatRupiah(total)}</SheetDescription>
          </SheetHeader>
          <div className="grid gap-4 px-4 pb-6">
            {canRedeem && (
              <div className="grid gap-2 rounded-lg border border-dashed p-3">
                <Label htmlFor="redeem-points">Tukar poin {customer!.name}</Label>
                <div className="flex items-center gap-2">
                  <Input id="redeem-points" inputMode="numeric" className="h-9 w-32" placeholder="0" value={redeem}
                    onChange={(e) => { setRedeem(e.target.value.replace(/\D/g, "").slice(0, 8)); setPayments([{ method: "CASH", amount: "", reference: "" }]); }} />
                  <Button type="button" variant="outline" size="sm" onClick={() => {
                    const maxByTotal = Math.floor((calc ? calc.total.plus(calc.pointsDiscount).toNumber() : 0) / Number(loyalty!.pointValue));
                    setRedeem(String(Math.min(customer!.points, maxByTotal)));
                    setPayments([{ method: "CASH", amount: "", reference: "" }]);
                  }}>Pakai maksimal</Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Saldo {customer!.points} poin · 1 poin = {formatRupiah(loyalty!.pointValue)} · minimal {loyalty!.minRedeem} poin
                  {redeemTyped > 0 && redeemTyped < loyalty!.minRedeem ? ". Belum mencapai minimal." : ""}
                  {calc && calc.pointsDiscount.greaterThan(0) ? ` · potongan ${formatRupiah(calc.pointsDiscount)}` : ""}
                </p>
              </div>
            )}
            {canPayLater && (
              <div className="grid gap-1 rounded-lg border border-dashed p-3">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input type="checkbox" className="size-4" checked={payLater} disabled={!customer} onChange={(e) => setPayLater(e.target.checked)} />
                  Bayar nanti (kasbon)
                </label>
                <p className="text-xs text-muted-foreground">
                  {customer ? `Sisa yang belum dibayar dicatat sebagai piutang ${customer.name}. Isi uang muka jika ada.` : "Pilih pelanggan di keranjang untuk memakai bayar nanti."}
                </p>
              </div>
            )}
            {payments.map((p, idx) => (
              <div key={idx} className="grid gap-3 rounded-lg border p-3">
                <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={`Metode pembayaran ${idx + 1}`}>
                  {(Object.keys(PAYMENT_METHODS) as Method[]).map((m) => {
                    const takenCash = m === "CASH" && payments.some((x, j) => j !== idx && x.method === "CASH");
                    return (
                      <button key={m} role="radio" aria-checked={p.method === m} disabled={takenCash}
                        onClick={() => setPayments((ps) => ps.map((x, j) => (j === idx ? { method: m, amount: m === "CASH" ? "" : x.amount || (ps.length === 1 ? total.toFixed(0) : ""), reference: "" } : x)))}
                        className={cn("rounded-md border px-2.5 py-1.5 text-sm disabled:opacity-40", p.method === m ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent")}>
                        {PAYMENT_METHODS[m]}
                      </button>
                    );
                  })}
                </div>
                {p.method === "CASH" ? (
                  <div className="grid gap-2">
                    <Label htmlFor={`pay-${idx}`}>{payLater ? "Uang muka tunai (opsional)" : "Uang diterima"}</Label>
                    <Input id={`pay-${idx}`} inputMode="numeric" className="h-11 text-lg" placeholder={payLater ? "0" : remaining.toFixed(0)} value={p.amount} autoFocus
                      onChange={(e) => setPayments((ps) => ps.map((x, j) => (j === idx ? { ...x, amount: e.target.value } : x)))} />
                    <div className="flex flex-wrap gap-1.5">
                      {quickCash.map((v, i) => (
                        <Button key={v} type="button" size="sm" variant="outline" onClick={() => setPayments((ps) => ps.map((x, j) => (j === idx ? { ...x, amount: String(v) } : x)))}>
                          {i === 0 && v === remainingNum ? "Uang pas" : formatRupiah(v)}
                        </Button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <div className={cn("grid gap-1", dynamicQris && p.method === "QRIS" && "col-span-2")}>
                      <Label htmlFor={`pay-${idx}`}>Nominal</Label>
                      <Input id={`pay-${idx}`} inputMode="numeric" value={p.amount} disabled={Boolean(p.gatewayPaymentId)}
                        onChange={(e) => setPayments((ps) => ps.map((x, j) => (j === idx ? { ...x, amount: e.target.value } : x)))} />
                    </div>
                    {dynamicQris && p.method === "QRIS" ? (
                      <QrisPanel
                        amount={parseNum(p.amount) || 0}
                        paidId={p.gatewayPaymentId}
                        test={!settings.qrisDynamic!.live}
                        onPaid={(id, amount) => setPayments((ps) => ps.map((x, j) => (j === idx ? { ...x, amount: String(Number(amount)), gatewayPaymentId: id } : x)))}
                        onReset={() => setPayments((ps) => ps.map((x, j) => (j === idx ? { ...x, gatewayPaymentId: undefined } : x)))}
                      />
                    ) : (
                      <>
                        <div className="grid gap-1">
                          <Label htmlFor={`ref-${idx}`}>No. referensi</Label>
                          <Input id={`ref-${idx}`} placeholder="Opsional" maxLength={100} value={p.reference} onChange={(e) => setPayments((ps) => ps.map((x, j) => (j === idx ? { ...x, reference: e.target.value } : x)))} />
                        </div>
                        {p.method === "QRIS" || p.method === "EWALLET" ? (
                          <p className="col-span-2 text-xs text-muted-foreground">Pastikan pembayaran sudah masuk di aplikasi QRIS/e-wallet Anda sebelum menyimpan.</p>
                        ) : null}
                      </>
                    )}
                  </div>
                )}
                {payments.length > 1 && (
                  <Button size="sm" variant="ghost" className="justify-self-start" onClick={() => setPayments((ps) => ps.filter((_, j) => j !== idx))}><XIcon /> Hapus metode ini</Button>
                )}
              </div>
            ))}
            {payments.length < 4 && (
              <Button variant="outline" size="sm" className="justify-self-start"
                onClick={() => setPayments((ps) => [...ps, { method: ps.some((x) => x.method === "CASH") ? "QRIS" : "CASH", amount: "", reference: "" }])}>
                <PlusIcon /> Bayar dengan metode lain (split)
              </Button>
            )}
            {payLater ? (
              <dl className="grid gap-1 rounded-lg bg-muted/50 p-3 text-sm">
                <Row label="Total" value={formatRupiah(total)} />
                <Row label="Dibayar sekarang" value={formatRupiah(laterPaid)} />
                {nonCash.greaterThan(total) && <p className="text-xs text-destructive">Nominal non-tunai melebihi total.</p>}
                <div className="mt-1 flex justify-between text-base font-semibold"><dt>Sisa tagihan (piutang)</dt><dd>{formatRupiah(laterDue.isNegative() ? 0 : laterDue)}</dd></div>
                {cashRow && change.greaterThan(0) && <Row label="Kembalian" value={formatRupiah(change)} />}
              </dl>
            ) : (
            <dl className="grid gap-1 rounded-lg bg-muted/50 p-3 text-sm">
              <Row label="Total" value={formatRupiah(total)} />
              {!nonCash.isZero() && <Row label="Non-tunai" value={formatRupiah(nonCash)} />}
              {cashRow && <Row label="Tunai diterima" value={formatRupiah(cashRow.amount ? tendered : remaining.isNegative() ? 0 : remaining)} />}
              {nonCash.greaterThan(total) && <p className="text-xs text-destructive">Nominal non-tunai melebihi total.</p>}
              {!cashRow && !remaining.isZero() && !nonCash.greaterThan(total) && <p className="text-xs text-destructive">Kurang {formatRupiah(remaining)}</p>}
              {cashRow && cashRow.amount && change.isNegative() && <p className="text-xs text-destructive">Uang kurang {formatRupiah(change.negated())}</p>}
              <div className="mt-1 flex justify-between text-base font-semibold"><dt>Kembalian</dt><dd>{formatRupiah(cashRow && cashRow.amount && !change.isNegative() ? change : 0)}</dd></div>
            </dl>
            )}
            <Button size="lg" className="h-12 text-base" disabled={pending || !online || !(payLater ? laterReady : cashRow && !cashRow.amount ? !nonCash.greaterThan(total) : payReady)} onClick={pay}>
              {pending ? <><Loader2Icon className="animate-spin" /> Memproses...</> : <><PlayIcon /> Selesaikan transaksi</>}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-muted-foreground"><dt>{label}</dt><dd className="tabular-nums text-foreground">{value}</dd></div>
  );
}

function DiscountField({ label, value, onChange }: { label: string; value: Discount; onChange: (d: Discount) => void }) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex-1 text-xs text-muted-foreground">{label}</span>
      <select aria-label={`Jenis ${label.toLowerCase()}`} className={cn(selectClass, "h-8 w-16 px-2 text-xs")} value={value?.type ?? "PERCENT"}
        onChange={(e) => onChange({ type: e.target.value as "PERCENT" | "FIXED", value: value?.value ?? "" })}>
        <option value="PERCENT">%</option>
        <option value="FIXED">Rp</option>
      </select>
      <Input aria-label={label} inputMode="numeric" className="h-8 w-24" placeholder="0" value={value?.value ?? ""}
        onChange={(e) => onChange(e.target.value ? { type: value?.type ?? "PERCENT", value: e.target.value } : null)} />
    </div>
  );
}

