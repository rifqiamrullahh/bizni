# Manual subscription billing (operator SOP)

Bizni uses manual bank transfer + WhatsApp confirmation. Nothing is activated by
the owner pressing a button: the owner only creates a **pending request**.

## Configuration

Server environment (never `NEXT_PUBLIC_`):

| Variable | Meaning |
|---|---|
| `MANUAL_BANK_NAME` | Bank name, e.g. `BCA` |
| `MANUAL_BANK_ACCOUNT` | Account number |
| `MANUAL_ACCOUNT_HOLDER` | Account holder name |
| `NEXT_PUBLIC_SUPPORT_WHATSAPP` | Operator/support WhatsApp number (e.g. `6281234567890`) |

If the three bank variables are missing, `/langganan` hides the transfer card
and shows "hubungi admin". No bank account is hardcoded in the app.

## Database requirements

B3.3 moves all billing writes into SQL. Apply the two migrations in this
order, and do **not** apply `0015` while operators still run an older
`scripts/billing.mjs` — it revokes the direct table writes that version needs:

1. `20261128000014_billing_evidence_helpers.sql` — `raw_payload` parser and
   catalog validators only, no writes. Safe to apply at any time.
2. Deploy the app build. The payment-request API now writes the 8-field
   snapshot and is compatible with the old billing behavior.
3. `20261128000015_billing_hardening.sql` — pending uniqueness, `plans.code`
   immutability, the RPC and the ACL lockdown. Release the new
   `scripts/billing.mjs` at the same time.

Both migrations have been executed on a local PostgreSQL 16.4 staging clone
(see `IMPLEMENTATION_PLAN.md` for the verification results). They have not been
applied to a hosted Supabase project yet; the remaining staging gates are
listed in `IMPLEMENTATION_PLAN.md`.

## Automated checks

`npm run test:db` runs under Bash against a throw-away PostgreSQL 15/16. It
uses two databases:

- all migrations, then `supabase/tests/[1-9]*.sql`, including
  `20_billing_rpc.sql` (catalog/ACL, pending uniqueness, 8-field snapshot,
  atomic apply, `max()` recovery, `--force` reactivation, fail-closed evidence,
  RLS);
- `scripts/db-test-concurrency.sh`, two real sessions racing the same payment
  and two recoveries for one tenant;
- `0001..0014` + a legacy duplicate-pending seed + `0015`, then
  `supabase/tests/upgrade/15_duplicate_cleanup.sql` (newest request kept, older
  one expired with provenance, no history deleted, index still valid).

The `pg_dump` → fresh-database restore drill remains manual: it needs a second
database and matching client binaries.

## Owner flow

1. Owner opens **Langganan**, picks a plan and duration (1/3/6/12 months).
2. **Saya sudah transfer** creates a `subscription_payments` row with
   `provider = 'manual'`, `status = 'pending'`, a short code
   (`BYN-YYMMDD-XXXXX`) and the 8-field provenance snapshot
   (`total_amount`, `price_monthly`, `months`, `plan_id`, `plan_code`,
   `billing_cycle`, `source`, `requested_by`). The subscription does **not**
   change.
3. Only one pending manual request may exist per tenant. Repeating the same
   request returns the existing code; a different plan/duration returns
   `409 pending_conflict`.
4. Owner transfers the exact amount, puts the code in the transfer note, and
   presses **Konfirmasi via WhatsApp** (prefilled message).
5. Status stays *Menunggu verifikasi* until an operator verifies it.

## Operator flow

Run from a trusted machine with `.env.local` containing
`NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.

```bash
# List open requests (default) or every status
node --env-file=.env.local scripts/billing.mjs list
node --env-file=.env.local scripts/billing.mjs list all

# Verify one transfer (id is printed by `list`)
node --env-file=.env.local scripts/billing.mjs mark-paid <payment-id>

# Only when an operator deliberately wants to reactivate a suspended tenant
node --env-file=.env.local scripts/billing.mjs mark-paid <payment-id> --force

# Re-apply extensions if a run was interrupted
node --env-file=.env.local scripts/billing.mjs reconcile

# Only when an operator deliberately wants to reactivate a suspended tenant
node --env-file=.env.local scripts/billing.mjs reconcile --force
```

`mark-paid` makes exactly one `public.verify_manual_payment` call. Inside a
single transaction PostgreSQL:

1. Locks the tenant's `subscriptions` row first, then the tenant's `paid`
   manual payments, so two operators on the same tenant are serialised.
2. Rejects the target unless it is a `manual` payment belonging to that
   subscription with status `pending` or `paid`.
3. Walks every `paid` manual row. Rows with both markers are trusted as-is
   (an inactive plan does not block verification); rows interrupted before
   `applied_at` are re-validated against their snapshot and recovered.
4. Applies the period with `max(current_period_end, every applied end)`.
   Because it is max-based, `paid_at` ordering is irrelevant and repeated
   runs never add time twice.
5. For a `pending` row: activates the subscription, applies the paid plan,
   clears `cancel_at`, sets `status = 'paid'`, `paid_at`, and stores
   `verified_at`, `verified_by`, `previous_period_end`, `applied_period_end`
   and `applied_at` in `raw_payload`.
6. `suspended`/`canceled` tenants raise `P0004` (mapped to HTTP 402) unless
   `--force` is passed. With force the subscription is reactivated and
   `force_reactivated`/`force_by`/`force_reactivated_at` are recorded.

The CLI never writes tables directly: `subscriptions` and
`subscription_payments` only accept writes through the SECURITY DEFINER RPC.

If a run stops after the row became `paid` but before the extension completed,
run `mark-paid` again for that row or run `reconcile`. Both resume the pending
extension without adding the period twice. Until then the app shows
"Diverifikasi — menunggu aktivasi", not an active subscription.

## Safety notes

- Never mark a payment paid before the money is visible in the bank account.
- `reconcile` only touches `manual` + `paid` rows whose `raw_payload.applied_at`
  is empty and whose `raw_payload.source = 'langganan'`. Legacy paid rows are
  skipped so the tool does not guess whether they were already applied.
- A `paid` row without a valid `applied_period_end` is rejected (`22023`) and
  blocks recovery for that tenant until the evidence is repaired. That is
  deliberate: the script never invents a period.
- `reconcile` skips `suspended`/`canceled` tenants and leaves their plan,
  status and `cancel_at` untouched. Reactivating one requires the explicit
  `--force` flag.
- There is no audit trigger on `subscription_payments`; the `subscriptions`
  trigger records the change but its `actor_id` is null for service-role
  sessions. Treat `raw_payload.verified_by`/`verified_at` as the operator trail.
- Queued offline sales are never dropped. A `402 subscription_inactive` keeps
  the entry `pending` (not `failed`), stops the current flush, and is retried
  automatically after renewal (every 60 seconds while online) or via
  **Sinkron sekarang**.
