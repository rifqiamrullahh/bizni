# Security & operations

## Controls implemented

| Area | Control |
|---|---|
| Tenant isolation | Composite FKs + RLS on every table + server membership checks per request |
| Authorization | Permission catalogue, per-tenant roles, branch scoping; checked in SQL helpers, Route Handlers and UI |
| Privilege escalation | `tenant_users` has no client write policy; owner role can't be granted/edited; `is_super_admin` guarded by trigger; tenant status/owner/slug guarded |
| Secrets | `SUPABASE_SERVICE_ROLE_KEY` read only in `src/lib/env.server.ts` (`server-only` import); never `NEXT_PUBLIC_` |
| Input validation | Zod on every Route Handler / Server Action; DB CHECK constraints; payload size limit (512 KB JSON, 5 MB Excel, 2000 rows) |
| Sanitisation | React escapes output; no `dangerouslySetInnerHTML`; ILIKE terms stripped of `% , ( )`; redirects restricted to same-origin paths (`safeNextPath`) |
| Financial integrity | Integer Rupiah, server-side recomputation, SQL re-validation, immutable ledgers, idempotent sales |
| Rate limiting | Per-user fixed window on sales, void, products, import, invitations, adjustments (in-memory; plug a shared store for multi-instance) |
| Sessions | Supabase Auth cookies (httpOnly via `@supabase/ssr`), refreshed in `src/proxy.ts`; `getUser()` validates JWT with Auth server |
| Invitations | 256-bit random token, only SHA-256 stored, 7-day expiry, single use, bound to email |
| Headers | `X-Frame-Options: DENY`, `nosniff`, HSTS, `Referrer-Policy`, `Permissions-Policy` (camera self only) |
| Audit | `audit_logs` (append-only) for tenants, roles, permissions, members, branches, warehouses, subscriptions, products, variants, settings, voids |
| Storage | Buckets restricted by MIME/size; write policies require the right permission on the tenant folder (`<tenant_id>/…`) |

## Known gaps (tracked in IMPLEMENTATION_PLAN.md)

* Rate limiter is per instance — configure a shared store (e.g. Upstash Redis) on Vercel.
* No Content-Security-Policy yet (Next inline scripts need nonce setup).
* Payment webhooks (Tahap 5) not implemented — do not enable paid plans before they are.
* `inviteUserByEmail` creates the auth user immediately for new emails (standard Supabase behaviour).

## Backup & recovery strategy

1. **Supabase managed backups**: daily backups are included on paid plans; enable **Point-in-Time
   Recovery** for production (RPO of minutes).
2. **Logical exports**: nightly `pg_dump --format=custom` of the `public` and `auth` schemas from a CI
   job or VPS cron into encrypted object storage (e.g. S3 with SSE + 30/90-day lifecycle).
3. **Storage buckets** (`product-images`, `store-assets`): periodic sync with `supabase storage` CLI or rclone.
4. **Restore drills**: monthly restore of the latest dump into a staging project and run `npm run test:db`-style checks.
5. **Device-side safety net**: unsynced offline sales live in IndexedDB until confirmed; logout keeps them.
6. Migrations are forward-only and reviewed; ledgers are append-only, so data corrections are new
   movements (auditable) rather than edits.
