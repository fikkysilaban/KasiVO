# KasiVO progress log

SRS v0.1 (approved 2026-12-10): https://claude.ai/artifact/QLp1gRvW5HF99cy4UrgjYK

## Phase 1: Foundation — ready for review (2026-12-10)

| Requirement | What was built | Where |
| --- | --- | --- |
| Project init | Next.js 16.5 (App Router, Cache Components), TypeScript strict, Tailwind 4, shadcn/ui, ESLint, Prettier, Vitest, Playwright, GitHub Actions CI | repo root |
| Database | Prisma 7 schema, 38 tables (incl. Better Auth core), first migration, seed | `prisma/` |
| AUTH-01/02 | Email + password login and logout (Better Auth, 8 h DB sessions) | `src/lib/auth.ts`, `(auth)/login`, user menu |
| AUTH-03 | Business registration: user, tenant, outlet, 5 roles, owner membership, audit entry in ONE transaction | `src/modules/tenancy` |
| AUTH-04 | Users: add, change role/outlets, deactivate (ends sessions), admin password reset | `src/modules/users`, `/settings/users` |
| AUTH-05 | Change own password (revokes other sessions) | `/profile` |
| AUTH-08 / SEC-08 | Rate limits: sign-in 5/min (Better Auth), registration 5/10 min per IP | `auth.ts`, `lib/rate-limit.ts` |
| AUTH-09 / SEC-03 / SEC-04 | Server-side context (user, tenant, role, outlets), tenant-scoped Prisma client, permission guard | `lib/session.ts`, `lib/tenant-db.ts` |
| SYS-01 | Append-only audit log + viewer | `lib/audit.ts`, `/settings/audit-log` |
| DASH-01..06 | Dashboard from real queries (KPIs, 7-day trend, top products, low stock, recent sales); empty states until Phase 2 data exists | `src/modules/dashboard`, `/dashboard` |
| BIZ-05 (basic) | Business profile, active outlet, timezone, tax (PPN/PB1, inclusive/exclusive, off by default), service charge, receipt text | `src/modules/settings`, `/settings/store` |
| Navigation | Sidebar (permission-filtered), mobile sheet, outlet switcher, later-phase items shown as "Segera" | `src/config/navigation.ts`, `components/layout` |
| SYS-02 | Demo data only via `npm run db:seed -- --demo`, flagged `isDemo`, "Data Demo" badge | `prisma/seed` |

### Tests
- Unit (13): money math, WIB business dates, default role permissions.
- Integration (3, real PostgreSQL): atomic registration incl. rollback, tenant isolation.
- E2E (1, Playwright + Chrome): register → dashboard → add cashier → store settings → audit log → logout → wrong password → cashier blocked from settings.

### Known limitations
- Forgot-password email (AUTH-06) needs an email provider; not configured yet. Admins can reset passwords meanwhile.
- A user belongs to one business in the UI (schema supports several; switcher later).
- Cashiers land on a "no access" dashboard until the POS page exists (Phase 2 will route them to `/pos`).
- Password changes through `/profile` are not yet written to the audit log.
- `npm audit` reports a ReDoS advisory in `effect`, used only by the Prisma CLI config loader (developer tooling); the only offered fix is downgrading to Prisma 6.
- Registration form clears its fields after a validation error.

## Decisions
- 2026-12-10: Better Auth replaces Auth.js (SRS Q1).
- 2026-12-10: Q2–Q8 take the SRS recommended answers (online-only MVP, tax off by default, no restaurant module in v1, pilot-first, no negative stock by default, browser printing, optional cash rounding).

## Phase 2: Core POS — approved (2026-12-10)
Order: products → inventory → POS checkout → receipts → transactions/refunds → shifts → product images.

### Done
- Products (`src/modules/catalog`, `/products`, `/products/new`, `/products/[id]`, `/products/categories`)
  - Categories: add, rename, delete (products become uncategorized); case-insensitive duplicate check.
  - Products: simple or with up to 2 variant options (max 60 combinations), auto SKU, unique SKU/barcode per tenant,
    selling and cost price (Rupiah input like `15.000`), status active/inactive/archived, track stock, allow negative stock,
    taxable, reorder point for the active outlet.
  - Price changes write `PriceHistory` and audit `product.price.update`; history shown on the edit page.
  - Removed variant combinations are deactivated, never deleted (sales history keeps them).
  - Users without `product.cost.view` never see or change cost prices.
  - Tests: unit (rupiah/quantity parsing), integration (`tests/integration/catalog.test.ts`), e2e (`tests/e2e/products.spec.ts`).

- Inventory (`src/modules/inventory`, `/inventory`, `/inventory/stock-in`, `/inventory/stock-out`, `/inventory/opname`, `/inventory/movements`)
  - `applyStockMovement` is the only way stock changes: locks the StockLevel row (`FOR UPDATE`), refuses negative stock unless the
    product allows it, and writes an immutable StockMovement with before/after quantities. POS checkout will reuse it.
  - Stock in with optional unit cost updates the weighted average cost (recorded in price history); stock out needs a reason.
  - Stock count (stok opname) re-reads system stock under lock at posting time; numbered `ADJ/<outlet>/<YYYYMMDD>/0001`
    via `src/lib/sequence.ts` (same numbering will serve sales receipts).
  - Stock list with low/out-of-stock filters, inventory value (cost permission only), per-product movement history.
  - Tests: integration (`tests/integration/inventory.test.ts`, incl. 5 concurrent stock-outs on 3 units → exactly 3 succeed), e2e (`tests/e2e/inventory.spec.ts`).

- POS (`/pos`, `src/modules/sales`)
  - Product grid by category, search, keyboard-wedge barcode scan (Enter adds exact barcode/SKU), variant picker, cart with
    quantity, per-line note and discount, order discount, hold/resume carts (kept in the browser per outlet), offline banner.
  - `calc.ts` computes totals in one shared function (line discount → order discount → service charge → tax exclusive/inclusive →
    optional cash rounding). The POS uses it for display; the server recomputes from database prices (POS-09).
  - Checkout = one transaction: open shift required, discount permission + cashier limit, receipt number
    `INV/<outlet>/<YYYYMMDD>/0001`, stock deducted via `applyStockMovement`, payments (cash with change, QRIS/e-wallet/card/
    transfer with reference, split), COGS snapshot, audit. Idempotency key from the browser: retries never double-charge.
- Receipts: public link `/r/<token>` (random 24 chars, no login), 58/80 mm thermal layout via browser print, share link.
- Transactions (`/transactions`): filters (date, status, payment method, cashier, number); cashiers see only their own.
  Detail with receipt reprint, same-day void (stock back), partial/full refund by line with optional restock;
  refund amounts prorate order discount, tax and service charge and the last refund reconciles to the exact total.
- Cashier shifts (`/shifts`): open with starting cash, expected cash = opening + cash sales − cash refunds, close with counted cash
  and difference; managers (`shift.manage`, new permission, migration grants it to existing owner/admin/manager roles) can close
  other cashiers' shifts. Cashiers now land on `/pos` after login.
- Settings: cashier discount limit (default 10%) and cash rounding (off/100/500/1.000) added to Toko & Outlet.
- Product images: upload JPG/PNG/WebP ≤ 2 MB (checked by file content) to Vercel Blob; shown in product list and POS.
  Enabled only when the Vercel project has a Blob store connected (`BLOB_READ_WRITE_TOKEN`).
- Tests: 60 unit/integration (incl. concurrent checkout with the same idempotency key, oversell rollback, refund proration,
  shift reconciliation) and 5 Playwright flows (foundation, products, inventory, POS + receipt, void/refund/shift close).

### Not in Phase 2 (planned later)
- Customer on sale (POS-13) needs the Customers module (Phase 3). Unpaid/partial payments (Belum dibayar/Sebagian) need
  customer receivables, also Phase 3; every Phase 2 sale is paid in full.
- Barcode label printing (PROD-04 SHOULD), camera barcode scan on phones, QRIS integration (Phase 4).

### Known limitations (Phase 2)
- Variant mode (with/without variants) cannot be switched after creation; an existing option value cannot be renamed.
- Stock quantity is only changed through Inventory.
- The inventory product picker loads up to 5,000 variants into the page; a server-side search will replace it if a store grows past that.
- Stock transfer between outlets is Phase 4 (multi-outlet).
- The POS loads up to 5,000 active products per outlet at once; fine for UMKM, would need server search for larger catalogs.
- Held carts live in the browser (localStorage) of that device; they are not shared between cashiers or devices.
- Void is limited to the same business day; older sales use refund. Approval is by permission (`sale.void`), no PIN prompt yet.
- Right after saving a form, a tab click can occasionally be ignored while the page refreshes; clicking again works.
- Product images: Blob store "gambar-produk" (public) connected to kasi-vo on 2026-12-10; upload confirmed working by the owner.


## Phase 3: Business management — ready for review (2026-12-10)

### Done
- Customers (BIZ-01): CRUD, search, soft delete; pick or quick-create a customer in the POS; name on receipt.
- Pay later / receivables (BIZ-02): "Bayar nanti (kasbon)" in the POS (needs a customer), partial down payment,
  PAID/PARTIAL/UNPAID status, `/receivables` with ageing filter, settlements recorded in the current shift
  (`SalePayment.shiftId` drives expected cash). Void blocked after settlements; refund needs a fully paid sale.
- Suppliers + purchase orders (BIZ-03): draft/order/cancel/close, partial receipts that add stock via
  PURCHASE_RECEIVE movements and update weighted average cost, printable PO.
- Employees (BIZ-05): phone, profile, supervisor PIN (hashed, weak PINs rejected, 5 failures/15 min lock);
  discounts above the cashier limit need a supervisor PIN, stored as `Sale.discountApprovedById`.
- Operating expenses (BIZ-04): categories (8 defaults), photo of the receipt in Vercel Blob, monthly totals.
- Reports (REP-01..08): summary, trend, products, categories, payment methods, cashiers, shifts, stock, expenses
  and net profit; filters by period/outlet/grouping; export to Excel and PDF (audited).
- Dashboard comparison (DASH-07): today vs yesterday on every KPI, 7 days vs previous 7 days on the trend card.
- Notifications (SYS-04): header bell with stock out/low, receivables older than 30 days, late POs. Computed live.
- Product import/export (PROD-11): Excel template with help sheet, .xlsx/.csv (comma or semicolon) upload,
  every row validated first (one bad row imports nothing), existing SKU updates prices with price history,
  new rows create simple products with categories and initial stock. Export all products to .xlsx.

### Tests
- vitest 95 passed (unit + integration incl. customers, receivables, purchasing, employees, expenses, reports, transfer).
- Playwright 10 passed (adds receivables, purchasing, employees, expenses, import/export specs).

### Known limitations (Phase 3)
- Cash expenses are not taken out of the shift drawer's expected cash.
- Expense photos live in the public Blob store, protected only by an unguessable URL.
- Import creates simple products only (variant products via the form); updates touch prices/barcode, not names.
  Validation is all-or-nothing, but writes after validation are per product, not one transaction.
- Notifications are in-app only (no email/WhatsApp yet).
- `npm audit` warns about transitive deps of exceljs (unzipper/uuid/glob); no fix released upstream.

## Phase 4: Advanced — in progress (started 2026-12-12)
Order approved by Christin: multi-outlet → custom roles + 2FA → loyalty points → barcode labels → subscriptions/billing
(placeholder prices) → dynamic QRIS (each store connects its own Midtrans/Xendit account; KasiVO never holds money).

### Multi-outlet (done)
- Outlet management at `/settings/outlets` (settings.manage): add/edit, auto code OUTn (immutable, used in document numbers),
  per-outlet tax and service charge, deactivate instead of delete (blocked for the last active outlet, open shifts,
  transfers in transit).
- Stock transfers at `/transfers` (inventory.manage): send = TRANSFER_OUT at the source immediately, numbered
  `TRF/<outlet>/<date>/nnnn`, idempotent; receive in the destination outlet with actual quantities (shortfall recorded);
  cancel while in transit returns stock. Average cost unchanged (cost is per variant).
- "Per outlet" report tab and "Semua outlet hari ini" dashboard card when a member sees more than one outlet;
  bell notice for transfers waiting to be received.

### Custom roles + 2FA (done)
- `/settings/roles` (employee.manage): system roles read-only, copy one into a custom role, edit/delete custom roles
  (delete blocked while assigned). No privilege escalation: a member can only grant permissions they hold, and only
  give roles whose permissions they hold (Owner exempt). Audited `role.*`.
- Two-step verification with Better Auth `twoFactor` plugin: TOTP via authenticator app (QR + manual key), 8 one-time
  backup codes, "trust this device 30 days", `/login/verify` step after the password. Enable/disable in Akun Saya with the
  password; audited `user.2fa.*`. Owners/Admins without 2FA get a bell reminder. Optional for everyone (not enforced).

### Loyalty points (done)
- Settings card "Program poin pelanggan" in Pengaturan Toko: on/off, Rp spent per point, Rp value per point, minimum redeem.
- Earn: floor(sale total / earnPer) when a customer is on the sale (points never earned on the points discount).
- Redeem in the POS pay sheet: applied as a discount after the order discount (`Sale.pointsDiscount`, part of
  `discountAmount`), not counted toward the cashier discount limit; shown on receipt with earned points and balance.
- Void gives back redeemed points and takes earned points; refund takes back floor(refund / earnPer) up to what the sale
  earned; balances never go below zero (clamped). Immutable `LoyaltyEntry` ledger with balance; manual adjustment with
  reason (customer.manage) on the customer page; audited.

### Barcode labels (done)
- `/products/labels` (product.view): pick variants (any product), copies default to outlet stock (max 500 each),
  layout 50×30 mm or 38×25 mm label printer, or A4 3×8 sheet; optional price. Opens `/print/labels` (outside the app
  shell) which auto-opens the print dialog. Valid EAN-13 barcodes print as EAN-13, everything else (or the SKU when
  there is no barcode) as Code 128, rendered as SVG with bwip-js on the server.

### Subscriptions & billing (done, placeholder prices)
- Plans in `src/modules/billing/plans.ts` (prices are placeholders, change only there): Basic Rp99.000 (1 outlet, 3 users, 500 products), Pro Rp249.000 (3/10/5.000), Bisnis Rp499.000 (10/30/unlimited). Yearly = 10× monthly.
- New businesses get a 14-day Pro trial; the migration gave every existing business a fresh 14-day trial. Demo businesses get a long Bisnis period.
- Limits enforced on the server (subscription row locked) when creating/reactivating outlets and users, creating/unarchiving products, and importing products (checked up front). Data above a limit after a downgrade is never touched; buying a plan the current usage does not fit is refused with the reason.
- Access rules (`access.ts`, evaluated per request, no cron): trial → read-only at its end; paid → 3-day grace with a banner, then read-only. Safety: while no billing gateway is configured, nobody is locked (banner only), so a business is never locked without a way to pay. Read-only = `requirePermission` refuses every permission except `*.view`, `report.export`, `billing.manage`. Nothing is deleted. Banner on every page when the trial has ≤3 days, in grace, or expired.
- Page /settings/billing (owner only): current plan, usage bars, plan picker (monthly/yearly), invoice history with Bayar / Cek status / Batalkan.
- Payment: provider adapter (`provider.ts`), Xendit Invoice API implemented, enabled by env (`KASIVO_BILLING_PROVIDER=xendit`, `XENDIT_SECRET_KEY`, `XENDIT_CALLBACK_TOKEN`). Webhook `/api/webhooks/billing/xendit` checks the callback token, then re-reads the invoice from Xendit before applying it (forged bodies cannot activate a plan); idempotent; underpayment ignored; a paid-after-cancel invoice still activates. Same-plan early renewal extends from the current end; plan change converts unused time at the monthly price ratio.
- Tests: unit `billing/__tests__/access.test.ts`, integration `tests/integration/billing.test.ts`, e2e `tests/e2e/billing.spec.ts` with a local Xendit mock (`tests/e2e/support/xendit-mock.ts`; start the app with the mock env vars listed there).
- Limitations: no gateway keys in Vercel yet, so the page shows "Pembayaran online belum aktif"; no tax invoice (faktur) PDF; no automatic recurring charge (owner pays each period); no reminder email before expiry.

### Dynamic QRIS via the store's own gateway (done; Xendit first)
- Decision 2026-12-12: each store connects its own gateway account; money goes to the store, KasiVO never holds it.
- Page /settings/payments ("Pembayaran QRIS"): connect Xendit with the store's secret key (Money-in Write) + webhook verification token, shows the store's webhook URL `/api/webhooks/qris/<random key>`, disconnect, recent QRIS list with linked transaction. Keys are encrypted at rest (AES-256-GCM, key derived from BETTER_AUTH_SECRET, `src/lib/secret-box.ts`) and never sent to the browser. Test vs live mode detected from the key prefix.
- POS: when a gateway is connected, the QRIS method shows "Tampilkan QRIS" for the line amount → QR rendered in the browser from the gateway's QR string, 15-minute countdown, status polled every 3 s (server re-reads from the gateway) plus the webhook. "Selesaikan transaksi" stays disabled until the QRIS is confirmed. Without a gateway, the manual QRIS flow is unchanged (fallback).
- Checkout claims the payment inside the sale transaction (row lock): must be PAID, unused, same outlet, and exactly equal to the QRIS payment line; it is then linked to the sale (one use only). Receipt reference = `QRIS KVQ-…`.
- Double taps reuse the open QR for the same amount; a QR that was cancelled but still paid is offered again for the same amount, so a paid QRIS is never lost.
- Webhook: URL key → store, `x-callback-token` must match the store's token, status re-read from Xendit with the store's key (forged bodies cannot mark anything paid), idempotent, underpayment ignored.
- Xendit adapter = Payments API v3 (`POST /v3/payment_requests`, `api-version: 2024-11-11`, `channel_code: QRIS`). Verified against docs and a local mock only; needs one real sandbox run with the store's test keys.
- Tests: unit `qris/__tests__/gateway.test.ts`, integration `tests/integration/qris.test.ts`, e2e `tests/e2e/qris.spec.ts` (mock in `tests/e2e/support/xendit-mock.ts`).
- Limitations: Midtrans adapter not built yet (adapter interface ready); refunds/voids of dynamic QRIS sales are recorded in KasiVO but the money must be returned from the gateway dashboard; no automatic QR expiry cleanup (status is updated when checked).
