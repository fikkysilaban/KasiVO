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

## Phase 2: Core POS — in progress (started 2026-12-10, Phase 1 approved)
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

### Remaining
- POS checkout, receipts, transactions/refunds, cashier shifts, product images (needs Vercel Blob).

### Known limitations (products)
- Variant mode (with/without variants) cannot be switched after creation; an existing option value cannot be renamed.
- Stock quantity is only changed through Inventory.
- The inventory product picker loads up to 5,000 variants into the page; a server-side search will replace it if a store grows past that.
- Stock transfer between outlets is Phase 4 (multi-outlet).

