# Bizni Desktop & Android — Migration Status

Last updated: 2026-12-20  
Working branch: `desktop-migration`  
Production and SaaS staging: untouched

## Milestone 0 — Repository isolation and audit

- [x] Create `desktop-migration` from the existing SaaS staging baseline.
- [x] Record the verified architecture audit in `ARCHITECTURE_AUDIT.md`.
- [x] Confirm the current application is Next.js + Supabase and its existing offline flow is IndexedDB outbox replay to Supabase.
- [x] Inspect the staging schema inventory: 62 public tables, 71 functions, 88 triggers, 2 views, 13 enums, 42 SQL migrations.

## Milestone 1 — Shared business-domain extraction

- [x] Create `@bizni/domain` as a platform-independent package.
- [x] Extract integer Rupiah and milli-quantity arithmetic.
- [x] Extract the shared pricing engine (price tiers, line and transaction discounts, tax, shipping).
- [x] Extract the permission catalogue and pure permission checks.
- [x] Add tests for money arithmetic and pricing behavior.
- [x] Add a parity suite based on the existing SaaS pricing tests.
- [x] Extend Vitest discovery to include `packages/**/*.test.ts`.
- [x] Add permission parity tests.

### Validation

- GitHub Actions CI run `50008900307` passed lint, typecheck, and Vitest tests. Its later generated database-types check failed because `theme_color` in `src/types/database.ts` was ordered differently from the generated schema output.
- Corrected the `store_settings` type property ordering on this branch. A new CI run is required to verify the corrected baseline and the latest permission parity test.
- Database migration/RLS integration tests passed in run `50008900307`.
- Do not claim the complete CI pipeline is green until the corrected run also passes the generated-types check and production build.

## Milestone 2 — Local SQLite foundation and business schema

- [x] Add a platform-neutral SQLite migration runner with sequential history validation, atomic migration records, foreign-key enforcement, and integrity checks.
- [x] Add migration `0001_local_foundation.sql` for local tenant identity, profiles, permissions, roles, branches, warehouses, and store settings.
- [x] Add migration `0002_catalog_inventory.sql` for catalog, variants, barcodes, stock movement ledger, and stock balance projection.
- [x] Add migration `0003_sales.sql` for customers, memberships, payment methods, cash sessions, sales, sale items, payments, discounts, held carts, and idempotency keys.
- [x] Add migration `0004_sales_returns.sql` for return headers/items, quantity limits, stock restoration, and audited sale voids.
- [x] Add tests for sales, payments, cash sessions, returns, voids, and append-only ledgers.
- [x] Verify CI for migration 0003 and generated database types (run `50019848232`, commit `d4ed5fd`).
- [x] Verify CI for migration 0004 and its return/void tests (run `50020962785`, commit `d609984`).
- [x] Add migration `0005_purchasing.sql` for suppliers, purchase orders, receipts, supplier payments, and purchase returns.
- [x] Add tests for partial/full receiving, stock effects, supplier payments, over-receipt, over-return, and immutable ledgers.
- [x] Add migration `0006_receivables_loyalty.sql` for customer receivables, payment ledger, reminders, loyalty rules, point ledger, and redemptions.
- [x] Add Node/Electron main-process SQLite adapter with real transaction boundaries.
- [x] Add ordered migration-file loader and full eight-migration integration test.
- [x] Add atomic local sale commit workflow with idempotency, invoice sequence, stock/payment ledgers, customer credit checks, and receivable creation.
- [x] Add local sale workflow tests for idempotency, stock decrement, credit receivables, and rollback.
- [x] Add atomic local purchasing services for purchase orders, staged receiving, supplier payments, and purchase returns.
- [x] Add purchasing workflow tests for partial/full receipt, stock projection, supplier balance, returns, idempotency, and rollback.

- [x] Add first-run local business setup with owner role, all default permissions, branch, warehouse, store settings, and initial payment methods.\n- [x] Add an offline registration-to-login integration test using only local SQLite and PBKDF2 credentials.
- [x] Add portable PBKDF2-SHA-256 password hashing and local profile authentication.
- [x] Add local cash-session open, cash movement, and close/reconciliation workflows.
- [x] Export local persistence services through the database package entry point.
- [x] Add local authorization guard for active profiles, active tenant membership, role permissions, and branch scope.
- [x] Enforce permissions across local sales, purchasing, returns/voids, receivables, loyalty, and cash workflows.
- [x] Record cash-method sale refunds as append-only cash-out movements in the matching open branch cash session; reject missing, closed, or cross-branch sessions.
- [x] Accrue loyalty points automatically for customer sales when the tenant loyalty rule is active; calculate whole points from the sale grand total and configured spend-per-point threshold.
- [x] Reverse the still-available points from a voided sale in the append-only loyalty ledger.
- [x] Adjust earned loyalty points proportionally across multiple partial returns, with one immutable reversal event per return and a final full-return reconciliation.
- [x] Prevent cumulative return refunds from exceeding the original sale total; keep void reversals idempotent and separate from return reversals.
- [x] Require a creator identity for purchase orders and check authorization before idempotent purchase retries.
- [x] Require dedicated `sales.discount` and `sales.credit` permissions when a sale applies discounts or creates a receivable.
- [x] Add authorization tests for disabled accounts/memberships/tenants, role permissions, branch access, discounts, and credit sales.

### Validation

CI run `50019848232` passed on commit `d4ed5fd`; CI run `50020962785` passed on commit `d609984`, validating migration 0004 and return/void tests. Migration 0005 initially exposed two test assertion mismatches (the immutable triggers returned a more specific message); the error text was corrected. Migrations 0005–0006 and their tests are committed. CI run `50022390617` passed after the loyalty assertion correction. The Node adapter and full migration chain passed CI run `50023089810`. The local sale workflow, all six migrations, generated DB types, and production build passed CI run `50023202309`. Local purchasing services and tests passed in CI run `50024000939` on commit `e5f79d4`. Settlement services and tests were added and validated in run `50029522134` on commit `d883b35`. First-run setup, password hashing/authentication, and cash-session workflows were added afterward. Earlier typecheck runs exposed a strict `BufferSource` type mismatch in the PBKDF2 salt; this has been corrected by copying the salt to an `ArrayBuffer`. The authorization guard is enforced across local business write workflows. Purchase retry branch-scope regression coverage, required purchase creator identity, and cash-refund-to-cash-ledger settlement have been added; CI runs `50040829828`, `50040836647`, and `50040845313` passed. Automatic loyalty accrual, void reversal, and proportional partial-return adjustment have been implemented with dedicated tests. Earned points use the sale grand total and are only granted when the customer has an active tenant loyalty rule. A void reverses up to the customer's currently available balance; points already redeemed or expired are not driven into a negative balance. Partial returns calculate a cumulative proportional reversal from total refunds against the sale grand total; each return gets its own append-only ledger event, and a full refund reconciles the full earned amount subject to the available balance. The new migration also blocks cumulative refunds above the original sale total. CI run `50042096472` passed for commit `976b780`, including lint, typecheck, unit tests, database migration/RLS integration tests, generated database types, and production build. Earlier authorization and dedicated sales discount/credit permission runs passed.

## Current commit scope

The work adds a separate domain package, 17 local SQLite migrations, a Node/Electron adapter, migration loader, atomic sales/purchasing/settlement services, offline first-run business registration, local credentials/authentication, and cash-session reconciliation. The Windows desktop first-run flow creates the owner, tenant, branch, warehouse, permissions, payment methods, and recovery material locally; login and account recovery use local credentials and SQLite, not Supabase Auth. A new integration test covers owner registration followed by successful and failed local authentication. The existing Next.js/Supabase app remains separate and is not required by the desktop runtime.

## Next milestones

1. Verify CI for local authorization enforcement and the latest sales discount/credit permission tests.
2. Connect shared pricing and permission domain modules to local application services.
3. Add the Windows local service and Electron shell, then package SQL migrations as app resources.
4. Add the Android SQLite adapter and Capacitor shell.
5. Implement Windows-hosted LAN API, Android client outbox, idempotency, and reconciliation.
6. Add backup/restore, signed offline licensing, installers, and release verification.

## Milestone 4 — Desktop transaction and stock reliability

- [x] Persist desktop sales atomically in SQLite with client transaction idempotency.
- [x] Persist prepared checkout intents before commit and recover ambiguous checkouts after renderer/app restart.
- [x] Keep sale, payment, receivable, loyalty, stock movement, and invoice-sequence writes within SQLite transactions.
- [x] Enable WAL journaling, FULL synchronous durability, automatic checkpoints, foreign keys, and bounded busy timeout in the Node/Electron adapter.
- [x] Prevent manual stock-out adjustments from creating a negative warehouse balance.
- [x] Enforce append-only stock movement history while allowing the projection trigger's one-time balance snapshot update.
- [x] Add integration coverage for SQLite journal settings, stock adjustment guard, migration chain, and stock-ledger immutability.
- [ ] Complete full CI verification for the latest reliability changes.
- [ ] Implement and test desktop-to-server/LAN synchronization. The Windows desktop currently operates against its local SQLite database; the existing Dexie/Supabase web outbox is a separate implementation and is not connected to this desktop database.

The desktop local database is authoritative for the current offline-only desktop workflow. A future sync layer must not copy database files between devices. It should replay immutable business events/commands with stable idempotency keys, explicit conflict states, and server-side reconciliation. Stock must be reconciled from stock movements rather than overwriting stock balance snapshots.

## Safety rules

- Keep the existing SaaS code as the behavior reference until feature parity is demonstrated.
- Do not remove or disable Supabase from the existing app during the early migration milestones.
- Do not alter the live Supabase project or production deployments for this desktop migration.
- Do not expose private signing keys or require an always-online license check.


## Milestone 3 — Windows Electron shell (initial implementation)

- [x] Add an isolated `apps/desktop` npm workspace without replacing the existing Next.js application.
- [x] Add Electron main/preload/renderer entry points using Electron Vite.
- [x] Open a per-installation SQLite database under Electron's `userData` directory.
- [x] Load the existing ordered SQLite migration files and apply them on startup.
- [x] Keep SQLite access in the Electron main process; expose only a typed status method through context-isolated preload IPC.
- [x] Disable renderer Node integration, enable context isolation and sandboxing, restrict navigation, and deny arbitrary new windows.
- [ ] Verify the new Electron workspace build in GitHub Actions.
- [x] Add electron-builder NSIS configuration, including the SQLite migration resources.
- [ ] Build and verify an actual Windows installer on a Windows runner.
- [x] Add a typed IPC allowlist that validates the invoking window and rejects unexpected payloads.
- [x] Connect app-version and local schema-status commands from the main process through the isolated preload bridge.
- [x] Upgrade Electron to patched release `45.8.1` after CI's dependency audit identified high-severity advisories in the previous version.
- [ ] Validate typecheck, production build, and Electron Vite build in GitHub Actions.
- [x] Add permission-checked business IPC commands and the local POS, inventory, sales, purchasing, cash, and settings workflows.

### Current implementation boundary

The Electron shell now contains a functional local-business workflow with permission-checked IPC, POS checkout, local sales and payment ledgers, inventory adjustments, stocktakes, warehouse transfers, purchasing, cash sessions, and backup/restore. The database remains local to one Windows installation. No Windows installer has been verified yet, no Android shell exists, and no LAN host/client or desktop-to-cloud synchronization service has been implemented.


## Offline-first acceptance target

The desktop runtime must not call Supabase, a remote authentication provider, or any network endpoint to start, register the first owner, log in, open the POS, commit sales, manage inventory, close cash sessions, view reports, print locally, or back up/restore data. Registration creates a local tenant and owner account. Cloud/LAN sync, if added later, is optional and must never block local writes or checkout. This target still requires an end-to-end Windows test with the network adapter disabled; passing unit tests alone is not proof of full offline operation.
