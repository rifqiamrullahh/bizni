# Bizni

SaaS multi-tenant **Point of Sale & business management** for Indonesian retail and UMKM — retail,
minimarket, batik, oleh-oleh, fashion, elektronik, kelontong, multi-branch chains. Works **online and
offline**.

* Architecture & stage status → [`IMPLEMENTATION_PLAN.md`](IMPLEMENTATION_PLAN.md)
* Database → [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md)
* Offline sync → [`docs/OFFLINE_SYNC.md`](docs/OFFLINE_SYNC.md) · Printing/barcode → [`docs/PRINTING.md`](docs/PRINTING.md) · Security & backups → [`docs/SECURITY.md`](docs/SECURITY.md)

## Stack

Next.js 16 (App Router, `proxy.ts`) · TypeScript strict · Tailwind CSS 4 · shadcn-style components on Radix ·
Lucide · Supabase (Postgres, Auth, Storage) · TanStack Query · React Hook Form + Zod · Dexie (IndexedDB) ·
PWA service worker · JsBarcode · ZXing · Recharts · ExcelJS · Vitest · Playwright.

## What works today (Tahap 1 complete)

Auth (register / verify / login / reset / profile), tenant onboarding, invitations & role-permission
matrix, branch-scoped access, dashboard with filters, products with variants & barcodes & Excel
import/export & label printing, stock ledger with adjustments, **POS** (scanner, camera, discounts,
member/wholesale prices, tax, shipping, mixed & credit payments, hold carts, offline queue), sales history,
void with stock reversal, 58/80 mm receipts with browser or ESC/POS printing.

Not yet: purchasing, opname/transfer UI, returns, loyalty logic, receivable payments, full reports,
Super Admin, payment gateway (schema exists for most; see the plan).

## Local development

Requirements: Node 22+, a Supabase project (cloud or `supabase start`), and for DB tests a local PostgreSQL 15+.

```bash
npm install
cp .env.example .env.local          # fill NEXT_PUBLIC_SUPABASE_URL / ANON_KEY / SUPABASE_SERVICE_ROLE_KEY

# apply migrations to your Supabase project
npx supabase link --project-ref <ref>
npx supabase db push                 # runs supabase/migrations/*.sql

npm run dev                          # http://localhost:3000 → Daftar → verify email → buat toko
```

Supabase Auth settings: add `http://localhost:3000/auth/callback` (and your production URL) to
**Authentication → URL Configuration → Redirect URLs**; keep email confirmation enabled.

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest unit & integration tests |
| `npm run test:db` | Applies all migrations to a throw-away PostgreSQL and runs SQL integration tests (`DATABASE_ADMIN_URL`) |
| `npm run db:types` | Regenerates `src/types/database.ts` from the migrations |
| `npm run test:e2e` | Playwright against a running app + real Supabase (`E2E_*` env) |

### Manual subscription billing

`/langganan` shows the current plan, validity and remaining trial/active days. Owners create a
**pending** payment request ("Saya sudah transfer"), transfer to the account configured with
`MANUAL_BANK_NAME` / `MANUAL_BANK_ACCOUNT` / `MANUAL_ACCOUNT_HOLDER`, and confirm via WhatsApp.

Nothing activates automatically. An operator verifies the transfer and extends the subscription with
the service-role CLI (see `docs/BILLING.md`):

```bash
node --env-file=.env.local scripts/billing.mjs list
node --env-file=.env.local scripts/billing.mjs mark-paid <payment-id>
```

Without those env variables the page hides the bank details and asks the owner to contact the admin.

## Environment variables

See [`.env.example`](.env.example).

| Variable | Scope | Required | Notes |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | public | yes | Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | public | yes | Anon key (RLS-protected) |
| `NEXT_PUBLIC_APP_URL` | public | yes in prod | Base URL for invitation & auth redirect links |
| `NEXT_PUBLIC_PRINT_BRIDGE_URL` | public | no | Default ESC/POS bridge URL |
| `SUPABASE_SERVICE_ROLE_KEY` | **server** | yes | Bypasses RLS; used only after server-side permission checks |
| `MANUAL_BANK_NAME`, `MANUAL_BANK_ACCOUNT`, `MANUAL_ACCOUNT_HOLDER` | server | no | Manual transfer account shown on `/langganan`; leave empty to disable |
| `NEXT_PUBLIC_SUPPORT_WHATSAPP` | public | no | Support/operator WhatsApp for payment confirmation (international or local format) |
| `PAYMENT_PROVIDER`, `MIDTRANS_*`, `XENDIT_*` | server | no | Reserved for Tahap 5 subscription billing |
| `DATABASE_ADMIN_URL` | tooling | for `test:db` | Superuser URL of a scratch PostgreSQL |
| `E2E_BASE_URL`, `E2E_OWNER_EMAIL`, `E2E_OWNER_PASSWORD` | tooling | for E2E | Verified owner account that finished onboarding |

## Deployment (Vercel + Supabase)

1. **Supabase**: create a project (region `ap-southeast-1` Singapore is closest to Indonesia). Run
   `npx supabase db push`. Enable PITR / backups (see `docs/SECURITY.md`). Configure SMTP for auth emails
   and the redirect URLs above.
2. **Vercel**: import the repo, framework *Next.js*, set the env vars (service role key only in
   *Production/Preview* server env), deploy. `NEXT_PUBLIC_APP_URL` = your production domain.
3. **Post-deploy checks**: register → verify → onboarding → add product with stock → POS sale (cash) →
   print preview → toggle airplane mode, make a sale, reconnect, confirm it syncs once.
4. **Super Admin (optional)**: `update public.profiles set is_super_admin = true where id = …` (SQL editor).
5. For multiple Vercel instances configure a shared rate-limit store (`setRateLimitStore`).

## Project structure

```
src/
  app/            routes: (auth) login/register/…, (dashboard) dashboard/products/sales/inventory/team/settings/profile,
                  pos, onboarding, invite, auth/callback, api/*, manifest
  components/     ui (button, dialog, table, …), layout (app shell, providers)
  features/       auth, tenants, products, sales, pos, sync, printing, barcode, dashboard, inventory, settings, team
  lib/            supabase clients, auth context, permissions, env, http helpers, rate limit, utils (money, dates)
  hooks/ types/ stores/ test/
supabase/
  migrations/     0001…0013
  tests/          Supabase emulation stub + SQL integration tests
  seed.sql
tools/print-bridge/   local ESC/POS bridge
e2e/              Playwright specs
```
