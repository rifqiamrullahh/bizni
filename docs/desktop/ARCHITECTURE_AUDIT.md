# Bizni Desktop & Android — Architecture Audit

Status: initial repository/database audit  
Base: `staging` at `16b692c63bb73690c63f5ef0e4f0bae4ddc59c40`  
Working branch: `desktop-migration`  
Production: untouched

## 1. Product decision

Bizni is moving from hosted multi-tenant SaaS to a one-time licensed, self-hosted desktop product:

- Windows installer (`.exe`).
- Android tablet app (`.apk`).
- Both platforms must run independently and fully offline.
- Optional local-network operation over Wi-Fi without internet.
- Customer owns and controls the operational database.
- No required Supabase, Vercel, or Bizni-operated cloud service at runtime.
- Initial LAN host target: Windows. Android is initially a standalone device and LAN client; Android-as-LAN-host is deferred until lifecycle/background constraints are proven.

## 2. Verified current baseline

### Application

- Next.js 16 App Router, React 19, TypeScript strict, Tailwind CSS 4.
- Repository currently has 131 paths under `src/app`, 115 under `src/features`, 24 under `src/lib`, and 20 under `src/components`.
- Runtime scripts are Next.js `dev/build/start`; no Electron, Capacitor, Vite, or native SQLite dependency is present in `package.json`.
- Current architecture uses Next.js Server Components, Server Actions, Route Handlers, request cookies, `server-only` modules, and Next-specific revalidation.
- Current dependencies include `@supabase/ssr`, `@supabase/supabase-js`, Dexie, Zod, ExcelJS, ZXing, JsBarcode, TanStack Query, and React Hook Form.

### Current offline implementation

- Dexie/IndexedDB stores cached catalog, stock snapshots, customers, payment methods, held carts, metadata, and an outbox.
- Checkout writes to the local outbox first, then posts to `/api/sales`.
- Offline sales are replayed to the Supabase-backed server using `clientTxId` idempotency.
- Catalog refresh reads Supabase views/tables.
- This is offline-capable SaaS/PWA behavior, not a standalone local-first database. It cannot be reused as the final desktop/mobile persistence layer without replacing its repository and synchronization boundaries.

### Database and migrations (staging Supabase project)

Read-only catalog inspection returned:

- 62 tables in `public`.
- 71 functions across `app` and `public`.
- 88 triggers.
- 2 views.
- 13 public enum types.
- All 62 public tables report RLS enabled.
- Repository contains 42 SQL migration files through `20261217000042_add_store_theme_color.sql`.

The database includes tenancy, subscriptions/plans, users/roles/permissions, branches/warehouses, catalog, stock ledger, sales/payments/returns, purchasing, loyalty, receivables, settings, sync bookkeeping, audit logs, and operational/security helpers.

### Important existing business safeguards

- Rupiah amounts are stored as integer BIGINT.
- Quantities use PostgreSQL NUMERIC(14,3).
- Sales use client transaction UUIDs and database uniqueness for idempotency.
- Stock is represented by an append-only movement ledger with a derived balance projection.
- Financial validation, numbering, sale commit/void, stock operations, permissions, audit and other critical behavior is implemented partly in PostgreSQL functions/triggers.
- Authorization currently relies on Supabase Auth, RLS, membership/permission checks, and server-side context resolution.
- Printing has browser print plus a separate local ESC/POS bridge; physical printer verification is not complete.

## 3. Migration implications

### Reusable with limited or moderate changes

- Presentational React components and much of the feature UI.
- Pure TypeScript domain functions: pricing, cart, money/date utilities, schemas, barcode validation, receipt formatting, retry/backoff logic.
- Existing tests for pure business rules.
- Product, sales, stock and settings concepts.
- Existing barcode/camera scanning and spreadsheet import/export libraries, subject to native-device testing.

### Must be redesigned or ported

- Supabase browser/server/admin clients and all direct Supabase query/RPC call sites.
- Supabase Auth, email verification, cookies, tenant session resolution, invitation flows and staff identity.
- PostgreSQL RPCs, triggers, RLS policies, views, extensions and Postgres-specific SQL.
- Next.js Server Actions, Route Handlers, server-only service modules, Server Component data loading, cookies and revalidation.
- Supabase Storage image paths and remote image delivery.
- Subscription and platform billing gates.
- Dexie outbox and Supabase replay flow.
- PWA-only lifecycle assumptions and service worker.
- Hosted rate limiting and platform Super Admin features.

## 4. Target architecture

The target is a shared TypeScript codebase with platform-specific shells and database adapters. Do not put business logic in Electron IPC handlers or React components.

### Applications

- `apps/desktop`: Electron main/preload/renderer; Windows installer; local Node service; local SQLite.
- `apps/android`: Capacitor Android shell; React renderer; native SQLite plugin; Android file/print/camera integration.
- Shared UI is built as a Vite-powered React application. Next.js server rendering and server-only execution are not the runtime target.

### Shared packages

- `packages/domain`: pure rules, money/quantity arithmetic, pricing, stock, numbering, validation and domain events.
- `packages/application`: use cases and transaction orchestration.
- `packages/contracts`: typed repository/service contracts and API DTOs.
- `packages/database`: SQLite schema and versioned migrations.
- `packages/adapters`: SQLite repositories and platform-specific storage adapters.
- `packages/auth`: local accounts, password hashing, sessions, roles and permission checks.
- `packages/sync`: device identity, outbox/inbox, event IDs, idempotency, checkpoints and conflict resolution.
- `packages/ui`: shared React components and screens.

### Database strategy

- SQLite is the local persistence engine on both platforms.
- Electron uses a native Node SQLite driver in the main/local-service process; renderer access is through a narrow, validated IPC/API boundary.
- Android uses a maintained Capacitor SQLite plugin; do not access the database directly from the WebView.
- Keep financial amounts as integer Rupiah. Store quantities as integer milli-units (scale 1,000) or use a rigorously tested decimal representation; do not rely on SQLite floating-point arithmetic for stock or totals.
- Use UUID identifiers and explicit foreign keys, unique constraints, indexes, and transaction boundaries.
- Database migrations must be versioned and run before the application opens the new schema.
- A backup must be created before every destructive or incompatible migration.

### LAN mode

- Windows is the first supported authoritative LAN host and owns the canonical SQLite database.
- Windows exposes a local authenticated API on the private LAN; Android clients connect over Wi-Fi.
- Each Android client retains a local SQLite replica and outbox so a sale can be recorded when disconnected.
- The host processes events idempotently using stable event/transaction IDs and returns canonical results/checkpoints.
- Master-data edits and sensitive administrative actions should initially require host connectivity; offline client writes are restricted to explicitly supported operations such as sales.
- Stock shown on disconnected clients must be labelled an estimate. Conflicts are surfaced for manager review, never silently overwritten.
- Do not share one SQLite database file over a network share.
- Android-as-host and multi-writer peer-to-peer replication are out of initial scope.

## 5. Local business identity and licensing

- One installation represents one purchased business/license initially; retain a stable local business identifier.
- Existing `tenant_id` can be retained internally as the local business scope during the first schema port to reduce code churn, but cloud tenant switching and platform tenancy are removed from the customer workflow.
- Branches, warehouses, users, roles and permissions remain business features.
- Subscription expiry and SaaS plan gates must be removed from transaction execution. Product entitlements/limits, if any, come from the signed license.
- Offline license verification uses an asymmetric signature (private signing key never ships with the app; public verification key ships with the app).
- Define activation/device-transfer policy before shipping; do not introduce an always-online license check.

## 6. Recommended implementation sequence

1. Complete call-site audit and produce a dependency matrix for every Supabase/Next server dependency.
2. Freeze the SaaS branch and create the isolated desktop migration branch (done).
3. Establish shared domain/contracts and add a SQLite proof of concept with schema migrations.
4. Port critical database behavior in dependency order: identity/auth → catalog → inventory ledger → sales/atomic checkout → void/returns → purchasing/receivables → reporting/settings.
5. Build the Windows local service and desktop shell.
6. Build Android shell and native SQLite adapter using the same domain/application contracts.
7. Add LAN host/client protocol and reconciliation after both standalone apps pass offline tests.
8. Add signed offline licensing, backup/restore, installer/update, and device support.
9. Run parity tests against the existing PostgreSQL behavior before retiring any SaaS code.

## 7. Risks and open verification

- A complete function/trigger/RLS inventory and per-function port specification is still required; counts above are verified but not a substitute for reviewing every definition.
- Current UI reuse percentage is not yet measured. Pages that fetch data on the server must be converted to client-safe application queries.
- PostgreSQL-specific semantics (locking, numeric rounding, JSONB, enum types, trigger side effects, SECURITY DEFINER behavior) require explicit SQLite equivalents and tests.
- LAN replication and stock consistency are the highest-risk product areas.
- Android printer compatibility varies by manufacturer and connection type; test actual target devices and printers.
- Electron/Capacitor/SQLite package versions and Android SDK requirements must be pinned and validated before implementation.
- Existing staging Supabase data is not part of the desktop product database. Do not copy or alter customer/test records without a separately approved migration plan.

## 8. Safety boundary

- Work only on `desktop-migration` until a reviewed milestone is ready.
- Do not modify `staging` or `production` as part of the desktop rewrite unless explicitly required and separately approved.
- Do not deploy the SaaS preview or production as part of this migration.
- Keep the existing SaaS implementation available as a reference until desktop feature parity and data integrity are proven.
