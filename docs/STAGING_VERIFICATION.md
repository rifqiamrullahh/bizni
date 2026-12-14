# Supabase Staging Verification (B3.3 billing)

Manual checklist. Run only against a dedicated, empty Supabase staging project.
Never point these steps at production, and never paste service-role keys or
database passwords into logs or tickets.

## 1. Apply migrations on an empty project

- [ ] Create/confirm an empty staging project (no leftover objects, no restore).
- [ ] Apply `supabase/migrations/20261128000001` .. `20261128000015` in order
      (CLI `db push` or `psql`); stop on the first error.
- [ ] Confirm `20261128000015` reports `duplicate pending rows to supersede: 0`
      and only the expected `trigger ... does not exist, skipping` notices.
- [ ] Confirm no manual/hosted-only objects are required for the migration set.

## 2. Schema and objects

- [ ] `pg_dump --schema-only --schema=public` staging and diff against a fresh
      local PG16 database built from the same 0001–0015 migrations.
- [ ] Verify billing tables, enums, triggers, and RPC signatures exist exactly
      as in the local baseline (no missing grants or triggers).

## 3. RLS and roles

- [ ] As `anon`: billing tables and RPCs are denied.
- [ ] As `authenticated` business A: only tenant A rows/RPC effects are visible.
- [ ] As `authenticated` business B: cross-tenant reads and billing RPC calls
      fail (no data leak, no write).
- [ ] As `service_role`: staff/service operations still work.
- [ ] Confirm `EXECUTE` on billing RPCs is not granted to `PUBLIC`.

## 4. Billing RPC through PostgREST

- [ ] `verify_payment` happy path updates the payment and subscription exactly once.
- [ ] Repeating the same verification is idempotent (no double posting).
- [ ] Recovery/reversal path behaves as documented in `docs/BILLING.md`.
- [ ] Pending-payment uniqueness holds when two sessions race.
- [ ] Error mapping is correct (`P0001` business errors, `P0004` assertion errors
      surfaced, not swallowed).

## 5. Pooler / connection mode

- [ ] Exercise the locking RPCs through session mode and transaction mode.
- [ ] In transaction mode, confirm no reliance on session state (advisory locks,
      temp tables, `SET`, prepared statements) breaks correctness.
- [ ] Document which connection string the app/server uses for billing RPCs.

## 6. Regenerate types from staging

- [ ] `DATABASE_URL=<staging direct/session URL> python3 scripts/gen-db-types.py <tmp-file>`
- [ ] `python3 scripts/check-generated-types.py <tmp-file>`
- [ ] Compare `<tmp-file>` with `src/types/database.ts`; the bytes must match
      (only the public schema is introspected).

## 7. Backup/restore drill

- [ ] `pg_dump` staging schema+data, restore into a fresh local PG16 database.
- [ ] Run `supabase/tests/[1-9]*.sql` and the upgrade test against the restore.
- [ ] Spot-check billing totals and RLS after restore.

## 8. Go/no-go before production

- [ ] All sections above pass and are recorded.
- [ ] `main` CI is green (lint, typecheck, unit, DB/RLS, generated types, build).
- [ ] Backup/PITR confirmed and a rollback plan exists.
- [ ] Staging type regeneration is byte-identical to the committed file.
- [ ] Explicit owner approval recorded; production is still NOT READY until then.
