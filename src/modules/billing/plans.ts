/**
 * KasiVO subscription plans.
 * PRICES ARE PLACEHOLDERS until the owner sets real ones: change them here only.
 * A limit of null means unlimited. Yearly price = 10 × monthly (2 months free).
 */
export const TRIAL_DAYS = 14;
/** Days after the period ends during which the business can still work (with a warning). */
export const GRACE_DAYS = 3;
export const TRIAL_PLAN = "pro" as const;

export type PlanKey = "basic" | "pro" | "business";
export type LimitKind = "outlets" | "users" | "products";

export type Plan = {
  key: PlanKey;
  name: string;
  tagline: string;
  monthlyPrice: number;
  limits: Record<LimitKind, number | null>;
  features: string[];
};

export const PLANS: Record<PlanKey, Plan> = {
  basic: {
    key: "basic",
    name: "Basic",
    tagline: "Untuk usaha dengan satu toko",
    monthlyPrice: 99_000,
    limits: { outlets: 1, users: 3, products: 500 },
    features: ["Kasir, produk, stok", "Pelanggan & kasbon", "Laporan & ekspor"],
  },
  pro: {
    key: "pro",
    name: "Pro",
    tagline: "Untuk usaha yang mulai bercabang",
    monthlyPrice: 249_000,
    limits: { outlets: 3, users: 10, products: 5_000 },
    features: ["Semua fitur Basic", "Multi-outlet & transfer stok", "Poin loyalitas & label barcode"],
  },
  business: {
    key: "business",
    name: "Bisnis",
    tagline: "Untuk usaha dengan banyak cabang",
    monthlyPrice: 499_000,
    limits: { outlets: 10, users: 30, products: null },
    features: ["Semua fitur Pro", "Laporan gabungan banyak outlet"],
  },
};

export const PLAN_KEYS = Object.keys(PLANS) as PlanKey[];
export const BILLING_PERIODS = [1, 12] as const;
export type BillingMonths = (typeof BILLING_PERIODS)[number];

export const LIMIT_LABELS: Record<LimitKind, string> = { outlets: "outlet", users: "pengguna", products: "produk" };

export function isPlanKey(v: string): v is PlanKey {
  return v in PLANS;
}

export function getPlan(key: string): Plan {
  return isPlanKey(key) ? PLANS[key] : PLANS.basic;
}

/** Price in whole rupiah for a plan and period. */
export function priceFor(key: PlanKey, months: BillingMonths): number {
  const monthly = PLANS[key].monthlyPrice;
  return months === 12 ? monthly * 10 : monthly;
}
