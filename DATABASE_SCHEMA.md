# KasirPro — Database Schema

PostgreSQL (Supabase). Migrations live in `supabase/migrations/` and are applied in filename order.
TypeScript types in `src/types/database.ts` are generated from them (`npm run db:types`).

## Conventions

| Rule | Detail |
|---|---|
| Primary keys | `uuid default gen_random_uuid()` (ledger tables use `bigint identity`) |
| Tenant isolation | `tenant_id` on every business row + `UNIQUE (tenant_id, id)`; children use composite FKs `(tenant_id, x_id) → parent(tenant_id, id)` |
| Money | `bigint` whole Rupiah |
| Quantity | `numeric(14,3)` |
| Percent | `integer` basis points (`1100` = 11%) |
| Soft delete | `deleted_at timestamptz` (products, variants, categories, brands, customers, suppliers) |
| Timestamps | `created_at`, `updated_at` (trigger `app.touch_updated_at`) |
| Private helpers | schema `app` (not exposed by PostgREST) |

## Migrations

| File | Content |
|---|---|
| `0001_foundation` | extensions, `app` schema, enums, generic triggers (`touch_updated_at`, `forbid_mutation`, `is_trusted_writer`) |
| `0002_tenancy` | profiles, plans, tenants, subscriptions, subscription_payments, permissions, roles, role_permissions, branches, warehouses, tenant_users, tenant_user_branches, tenant_invitations, audit_logs (+ generic audit trigger) |
| `0003_authz` | `app.is_super_admin`, `is_tenant_member`, `has_permission`, `can_access_branch`, `public.my_permissions` |
| `0004_catalog` | categories, brands, units, products, product_variants, product_barcodes, branch_products |
| `0005_inventory` | stock_balances, stock_movements (ledger + balance trigger), notifications, stock_opnames(+items), stock_transfers(+items) |
| `0006_sales` | memberships, customers, payment_methods, cash_sessions, cash_movements, invoice_sequences, sales, sale_items, sale_payments, sale_discounts, sale_returns(+items), held_sales, idempotency_keys |
| `0007_purchasing_loyalty_ar` | suppliers, purchases, purchase_items, purchase_payments, purchase_returns(+items), loyalty_rules, loyalty_transactions, loyalty_redemptions, receivables, receivable_payments, receivable_reminders |
| `0008_settings_sync` | store_settings, receipt_templates, sync_devices, sync_events |
| `0009_rls` | RLS on all tables + policies, column guards (customers aggregates, tenant status) |
| `0010_permissions_seed` | permission catalogue, `app.role_templates` |
| `0011_business_functions` | plans seed, plan limits, subscription gating, document numbering, `create_tenant`, `accept_invitation`, `update_member_access`, `commit_sale`, `void_sale`, `adjust_stock` |
| `0012_views_reports_storage` | `v_pos_catalog`, `v_stock_overview` (security_invoker), `dashboard_summary`, storage buckets & policies |
| `0013_product_rpc` | `save_product` (security invoker, atomic), `delete_product` (soft) |

## Domains

### Platform & tenancy
- **profiles** 1:1 `auth.users`; `is_super_admin` can only be changed by trusted writers (trigger).
- **plans** limits: `max_branches`, `max_users`, `max_products` → enforced by `app.enforce_plan_limits` triggers.
- **tenants** `status` (`active/suspended/closed`), `slug` unique; status/owner/slug only changeable by the platform (trigger).
- **subscriptions** one per tenant; `app.tenant_subscription_ok()` (active/trialing/past_due within period + 3 days grace) gates `commit_sale`.
- **roles** per tenant, copied from `app.role_templates` at onboarding: owner, admin, manager, cashier, warehouse_staff. `is_owner` ⇒ all permissions.
- **tenant_users** membership (`role_id`, `status`, `all_branches`) + **tenant_user_branches**.
- **tenant_invitations** only the SHA-256 hash of the token is stored; 7-day expiry; one-time.
- **audit_logs** append-only; generic trigger on tenants, roles, role_permissions, tenant_users, branches, warehouses, subscriptions, products, product_variants, store_settings; explicit rows for voids.

### Catalog
- **products** → **product_variants** (≥1; first is `is_default`). Prices on the variant: `cost_price`, `sell_price`, `member_price`, `wholesale_price` + `wholesale_min_qty` (both or neither).
- **product_barcodes** `UNIQUE (tenant_id, barcode)`, one primary per variant.
- **branch_products** optional per-branch price override / availability.
- SKU unique per tenant among non-deleted variants.

### Inventory (ledger)
- **stock_movements** — append-only (UPDATE/DELETE blocked even for the server). Signed `quantity`, sign must match `movement_type` (CHECK). `reference_type/reference_id` link to the source document; `balance_after` is stamped by the trigger.
- **stock_balances** — maintained exclusively by `app.apply_stock_movement` (BEFORE INSERT trigger, `INSERT … ON CONFLICT DO UPDATE`). No client write policies.
- Notifications `stock_low` / `stock_negative` (deduplicated while unread).

### Sales
- **sales** `UNIQUE (tenant_id, client_tx_id)` (idempotency) and `UNIQUE (tenant_id, invoice_number)`.
  CHECKs: `grand_total = taxable + (exclusive tax) + shipping`, `paid + due = grand_total`, `due > 0 ⇒ customer`.
  Monetary columns are immutable after insert (trigger); DELETE is blocked.
- **sale_items** snapshot of name/SKU/price/cost; `line_total = line_subtotal − discount`.
- **sale_payments** `tendered ≥ amount`; only cash may have `tendered > amount` (checked in RPC).
- **invoice_sequences** row-locked counter per branch/doc/period → `INV-PST-20261128-0001`.

### Receivables & loyalty
- **receivables** created by `commit_sale` for credit sales; `paid_amount ≤ original_amount` (no overpay), generated `balance`.
- **receivable_payments** idempotent per `client_tx_id`.
- **loyalty_*** tables ready for Tahap 3.

### Offline sync
- **sync_events** one row per offline replay outcome (`applied` / `conflict`), unique per `client_event_id`.
- **sync_devices** registry for device bookkeeping.

## RLS model

| Table group | SELECT | INSERT/UPDATE/DELETE |
|---|---|---|
| Master data (products, variants, barcodes, categories, …) | tenant member | `products.manage` |
| Settings, templates, payment methods | member | `settings.manage` |
| Sales & children | `sales.view` + branch access (children via parent visibility) | **none** (RPC only) |
| Stock movements | `inventory.view` + branch access | **none** (RPC only) |
| Stock balances | member | **none** (trigger only) |
| Draft documents (purchases, opname, transfers) | `*.view` | `*.manage` while `status = draft` |
| tenant_users / branches access | member | **none** (RPC only — prevents self-escalation) |
| roles / role_permissions | member | `roles.manage`, never for the owner role |
| audit_logs | `audit.view` | none |
| invoice_sequences, idempotency_keys | none | none |

## Key functions

| Function | Security | Caller |
|---|---|---|
| `create_tenant(...)` | definer | authenticated (email must be verified) |
| `accept_invitation(token)` | definer | authenticated (email must match) |
| `my_permissions(tenant)` | definer | authenticated |
| `commit_sale(jsonb)` | definer | **service_role only** |
| `void_sale(tenant, actor, sale, reason)` | definer | service_role only |
| `adjust_stock(...)` | definer | service_role only |
| `update_member_access(...)` | definer | service_role only |
| `save_product(jsonb)` / `delete_product` | **invoker** (RLS applies) | authenticated |
| `dashboard_summary(tenant, from, to, branch)` | **invoker** | authenticated |

All definer functions that accept an actor (`p_actor` / `user_id`) re-check that actor's permission and
branch access inside SQL. They are executable only by `service_role`, which only the Next.js server holds,
and the server passes the **verified** session user id.

## Testing

`npm run test:db` creates a throw-away database, applies a small Supabase emulation
(`supabase/tests/00_supabase_stub.sql`: roles, `auth.users`, `auth.uid()`), runs all migrations **as a
non-superuser owner role without BYPASSRLS** (mirroring Supabase, so SECURITY DEFINER + RLS behave as in
production) and then
`supabase/tests/10_core_flows.sql`, which asserts (among others): onboarding defaults, cross-tenant
read/write denial, composite-FK cross-tenant rejection, ledger immutability, client cannot write balances
or call `commit_sale`, super-admin self-promotion blocked, idempotent `commit_sale`, server-side price
tamper rejection, online insufficient-stock rejection, offline oversell accepted + flagged + notified,
credit sale requires customer, exact void reversal, invitation acceptance & reuse prevention, cashier
cannot manage products or escalate role, dashboard RLS, `save_product` atomic rollback on duplicate barcode.
