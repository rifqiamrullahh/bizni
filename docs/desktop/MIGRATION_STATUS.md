# Bizni Desktop & Android — Migration Status

Last updated: 2026-12-17  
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
- [x] Add SQLite tests for catalog/inventory and sales/cash constraints, ledgers, and tenant-scoped references.
- [ ] Verify the latest GitHub Actions run after the generated database-types ordering correction and new sales migration.

### Current CI note

The latest completed CI before the type-order correction passed lint, typecheck, Vitest, and database integration tests; it failed only because generated `store_settings.theme_color` fields were ordered differently from the committed generated type file. The corrected type file and sales migration are committed on `desktop-migration`; the newest CI run is pending/in progress and must pass before this milestone is considered validated.

## Current commit scope

The work adds a separate domain package and a local SQLite foundation. It does not switch existing SaaS imports to the new package yet. This deliberate duplication is temporary: first prove parity, then migrate consumers in small groups.

## Next milestones

1. Verify CI and fix any migration/test issues on `desktop-migration`.
2. Port sale returns and void workflows with append-only stock and payment ledger semantics.
3. Port purchasing, receiving, purchase returns, receivables, and loyalty in dependency order.
4. Define typed application ports/repository contracts and connect the domain package to local repositories.
5. Add the Windows local service and Electron shell.
6. Add the Android SQLite adapter and Capacitor shell.
7. Implement Windows-hosted LAN API, Android client outbox, idempotency, and reconciliation.
8. Add backup/restore, signed offline licensing, installers, and release verification.

## Safety rules

- Keep the existing SaaS code as the behavior reference until feature parity is demonstrated.
- Do not remove or disable Supabase from the existing app during the early migration milestones.
- Do not alter the live Supabase project or production deployments for this desktop migration.
- Do not expose private signing keys or require an always-online license check.
