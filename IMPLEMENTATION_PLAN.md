# Bizni — Implementation Plan

SaaS multi-tenant Point of Sale & business management for Indonesian retail/UMKM.
This document records the architecture decisions and the staged delivery plan,
with an honest status per stage.

---

## 1. Architecture analysis

### 1.1 Hierarchy & tenancy

```
Platform (Super Admin)
└── Tenant (usaha)            tenants, subscriptions, store_settings
    ├── Roles & permissions   roles, role_permissions (per tenant, editable by owner)
    ├── Members               tenant_users (+ tenant_user_branches)
    └── Branch (cabang)       branches
        └── Warehouse (gudang) warehouses (exactly one default selling warehouse per branch)
            └── Stock         stock_movements (ledger) → stock_balances (projection)
```

**Isolation is enforced three times:**

1. **Composite foreign keys** – every tenant table has `UNIQUE (tenant_id, id)` and children reference
   `(tenant_id, parent_id)`. A row can never point at another tenant's row, even from the service role.
2. **Row Level Security** enabled on every table, using `SECURITY DEFINER` helpers
   `app.is_tenant_member()`, `app.has_permission()`, `app.can_access_branch()`.
3. **Server-side checks** in Route Handlers / Server Actions (`requireApiContext(permission)`), which
   re-verify membership from the database on every request — the `X-Tenant-Id` header and the tenant
   cookie are only *hints*.

### 1.2 Trust boundaries (never trust the browser)

| Value from browser | How the server treats it |
|---|---|
| `tenant_id` | Resolved from verified membership; header/cookie only select among the user's tenants. |
| Prices / totals | Recomputed on the server from DB prices with the shared pricing engine, then **re-validated again inside `commit_sale`** (SQL). Online sales with a different total are rejected (`409 price_changed`). |
| Role / permissions | Read from DB per request (`my_permissions`, `app.user_has_permission`). |
| Stock | Never written by clients. Only `stock_movements` inserts inside RPCs; a trigger maintains `stock_balances`. |
| Payment amounts | `settlePayments()` on the server; SQL re-checks `paid + due = grand_total`, change only from cash. |

### 1.3 Write paths

| Operation | Path | Why |
|---|---|---|
| Sale | `POST /api/sales` → `processCheckout()` → `commit_sale(jsonb)` (service role only) | Atomic: sale + items + payments + discounts + stock movements + receivable in one transaction, idempotent on `client_tx_id`, advisory lock against concurrent retries. |
| Void | `POST /api/sales/:id/void` → `void_sale()` | Reverses **exactly** the original movements. |
| Product | `POST/PUT /api/products` → `save_product(jsonb)` **SECURITY INVOKER** | Atomic multi-table save while RLS still applies as the user. |
| Stock adjustment | `POST /api/inventory/adjust` → `adjust_stock()` | Ledger movement with reference & actor. |
| Settings / templates / payment methods | Server Actions with Zod + user-scoped client | RLS (`settings.manage`) + DB CHECK constraints. |
| Member access | `PATCH /api/team/members/:id` → `update_member_access()` | Owner can't be modified; owner role can't be granted. |

### 1.4 Money & arithmetic

* All money is **integer Rupiah** (`BIGINT` in SQL, safe integers in TS).
* `quantity × price` is computed with **BigInt** on thousandths of a unit and rounded half-up, matching
  PostgreSQL `round()`; SQL recomputes `round(unit_price * quantity)` and rejects mismatches.
* Percentages are **basis points** (`1000 = 10%`).
* Order: line subtotal → line discount → subtotal → transaction discount → taxable → tax (exclusive or
  inclusive) → + shipping (not taxed) → grand total.

### 1.5 Offline-first POS

See [`docs/OFFLINE_SYNC.md`](docs/OFFLINE_SYNC.md). Summary: Dexie (IndexedDB) caches catalogue,
barcodes, prices, branch stock snapshot, customers, payment methods and POS config. **Every sale is
written to the local outbox first** (keyed by its `clientTxId`), then committed online; on network
failure it stays queued as an *offline sale* and is replayed with exponential backoff. The server is
idempotent on `client_tx_id`, so retries can never create duplicates.

**Stock conflict rule:** offline sales are facts that already happened, so the server accepts them even
if the stock goes negative, marks the sale `needs_review`, records a `sync_events` conflict and raises a
`stock_negative` notification. Online sales are rejected when stock is insufficient (unless the tenant
enables *allow negative stock*). The device never treats its local stock as global truth: it shows
"last server balance − this device's unsynced sales" and labels it as an estimate.

---

## 2. Stage plan & status

Legend: ✅ done & tested · 🟡 foundation in place (schema/RPC), UI pending · ⬜ not started

### Tahap 1 — Core (✅ complete)
- ✅ Project setup: Next.js 16 App Router, TS strict (+ `noUncheckedIndexedAccess`), Tailwind 4, shadcn-style UI on Radix, TanStack Query, RHF + Zod
- ✅ Database: 13 migrations, all required tables, composite FKs, indexes, RLS, triggers, RPCs
- ✅ Auth: register, login, logout, forgot/reset password, email verification callback, profile, password change, session refresh in `proxy.ts`
- ✅ Multi-tenant: onboarding (`create_tenant`), tenant switcher, branch switcher, permission-aware navigation, `/forbidden`
- ✅ Invitations: hashed tokens (SHA-256), email via Supabase Auth or shareable link, accept flow, revoke
- ✅ Role/permission matrix editable by owner; per-branch access; member enable/disable
- ✅ Dashboard: omzet, transaksi, laba kotor, pembelian, piutang, produk terlaris, stok menipis, grafik penjualan & laba, perbandingan cabang, aktivitas kasir, filter tanggal & cabang
- ✅ Products: CRUD with variants, SKU/barcode uniqueness, soft delete, photo upload, categories, Excel import/export, barcode generation (EAN-13 in-store), label printing (single & bulk, 4 label sizes)
- ✅ POS: search, USB/Bluetooth scanner (keyboard wedge), camera scanner (ZXing), cart, qty ±, item & transaction discounts (cashier limit), wholesale & member prices, shipping, tax, notes, hold/resume carts, customer pick/create, cash/transfer/QRIS/e-wallet/card, mixed payment, tempo (piutang), change, quick-cash
- ✅ Sales: invoice numbering per branch (daily/monthly/yearly/never reset), idempotency UUID, history with filters, detail, void with stock reversal, reprint
- ✅ Receipt printing: 58/80 mm templates, live preview, browser print, ESC/POS encoder + local bridge (tested with file target only)

### Tahap 2 — Inventory & purchasing (🟡)
- ✅ Stock ledger, balances projection, low-stock & negative-stock notifications, stock adjustment UI, movement history
- ✅ Barcode formats & checksum validation (EAN-13/8, UPC-A, Code 128, Code 39)
- 🟡 Stock opname, transfers (tables + RLS for drafts) — confirm RPCs & UI pending
- 🟡 Suppliers, purchase orders, receiving, supplier payments, purchase returns (tables + RLS) — RPCs & UI pending
- ⬜ Sale returns UI/RPC (tables exist; void is implemented)

### Tahap 3 — Customers, loyalty, receivables, multi-branch (🟡)
- ✅ Credit sales create `receivables`; customers' `total_spent` maintained
- 🟡 Loyalty rules/transactions/redemptions tables; earning/redeem logic pending
- 🟡 Receivable payments table (idempotent `client_tx_id`, no-overpay CHECK); payment RPC & aging report pending
- 🟡 Branch & warehouse management UI (onboarding creates the first; plan limits enforced by trigger)

### Tahap 4 — Offline engine (✅ core / 🟡 extras)
- ✅ Dexie cache, outbox, idempotent replay, exponential backoff + jitter, Web Locks single-flight, sync status UI, failed-entry retry, stale `syncing` recovery, conflict rule
- ✅ PWA manifest + service worker (app shell, offline fallback page)
- 🟡 ESC/POS bridge verified only against a file target; needs testing with real printers

### Tahap 5 — Reports, Super Admin, subscriptions (⬜)
- ⬜ Full reports module with Excel/PDF export
- 🟡 Plans, subscriptions, subscription_payments tables; plan limits & subscription gating enforced in SQL
- ✅ `/langganan`: plan, status, validity, trial days left, manual transfer instructions from env, WhatsApp confirmation, pending request (`provider = 'manual'`), payment history
- ✅ Operator verification via `scripts/billing.mjs` (`list`, `mark-paid`, `reconcile`) — no auto-activation, no manual SQL, no direct table writes (all through `public.verify_manual_payment`)
- ✅ B3.3 billing hardening (verified on local PostgreSQL 16.4, not yet applied to hosted staging): migrations `20261128000014_billing_evidence_helpers.sql` + `20261128000015_billing_hardening.sql` (atomic RPC, subscription-first locking, 8-field snapshot, one pending request per tenant, `plans.code` immutable, ACL lockdown); automated by `supabase/tests/20_billing_rpc.sql`, `scripts/db-test-concurrency.sh`, and the 0015 upgrade-stage test
- ✅ POS shows an expired/locked state, blocks new sales, and pauses outbox flushing so queued offline sales are kept and sync after renewal
- ⬜ Super Admin dashboard, payment gateway adapters (Midtrans/Xendit) with webhook verification
- ⬜ Rate limiting store for multi-instance (Upstash adapter interface exists: `setRateLimitStore`)

---

## 3. Quality gates (run before every merge)

```bash
npm run lint        # ESLint (Next + React Compiler rules)
npm run typecheck   # tsc --noEmit, strict
npm test            # Vitest unit/integration (pricing, payments, outbox, barcode, receipt, schemas…)
npm run test:db     # 2 throw-away DBs: migrations + SQL/two-session tests + 0015 upgrade stage
npm run build
npm run test:e2e    # needs a running app + real Supabase (see playwright.config.ts)
```

CI (`.github/workflows/ci.yml`) runs everything except E2E.
