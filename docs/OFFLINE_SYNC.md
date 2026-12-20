# Offline-online sync engine

Code: `src/features/sync/*`, `src/features/pos/checkout-client.ts`, `src/features/pos/use-pos-data.ts`.

> **Platform boundary:** This document describes the existing Next.js/Supabase POS offline engine (Dexie/IndexedDB). The separate Windows Bizni Desktop app uses local SQLite and does **not yet** synchronize its SQLite database or queued sales with Supabase or another device. Do not assume the web outbox behavior described below is active in the desktop app. Desktop-to-server/LAN synchronization requires a separate, explicitly implemented protocol with idempotent event replay and conflict handling.

## Local store (Dexie / IndexedDB, database `kasirpro`)

> The IndexedDB database name and the `kasirpro-outbox` Web Lock are **intentionally unchanged**
> after the rebrand to Bizni. Renaming them would orphan queued offline sales on existing devices.

| Table | Content |
|---|---|
| `catalog` | sellable variants: names, SKU, barcodes (multi-entry index), prices incl. branch override, member/wholesale |
| `stock` | last **server** balance of the branch's default warehouse |
| `customers` | id, name, WhatsApp, member number, member flag |
| `paymentMethods` | active methods |
| `outbox` | sales waiting to be (or already) committed — keyed by `clientTxId` |
| `heldCarts` | parked carts (per device) |
| `meta` | deviceId, last sync timestamps, POS config (tax, receipt template, flags), offline invoice counter |

Catalog refresh is a **full, transactional replace** per tenant (every 5 minutes while the POS is open,
after successful syncs, and on demand). Logging out / switching tenant clears everything except
unsynced outbox entries.

## Outbox pattern

1. Checkout builds the request and **puts it into the outbox first** (`status=pending`).
2. If online, it is sent immediately (`source=online`).
   * `2xx` → `synced`, receipt shows the real invoice number.
   * `4xx` (validation, price changed, insufficient stock, forbidden) → entry removed, cashier sees the reason.
   * network error / timeout / `5xx` / `429` → entry kept, converted to `source=offline`, receipt shows a
     temporary number `OFF-<device>-<seq>` marked *menunggu sinkron*.
3. `flushOutbox()` replays due entries in creation order:
   * single-flight inside a tab and across tabs (`navigator.locks`)
   * exponential backoff with full jitter (`2s · 2^n`, capped at 5 min)
   * `401` stops the run until the user logs in again; offline stops the run early
   * permanent failures (`4xx`) become `failed` and are listed in the sync dialog for retry
   * entries stuck in `syncing` (tab closed mid-request) are reset to `pending`
4. Triggers: POS open, `online` event, every 30 s, after a sale, manual "Sinkron sekarang".

## Idempotency — no double sales

* `clientTxId` (UUID v4) is generated once per sale and sent as both body field and `Idempotency-Key`.
* `/api/sales` checks for an existing sale first; `commit_sale` takes `pg_advisory_xact_lock(tenant:txid)`,
  re-checks, and the table has `UNIQUE (tenant_id, client_tx_id)`.
* A retry after a lost response therefore returns the already committed sale (`duplicate: true`).

## Conflict rules

| Situation | Online sale | Offline replay |
|---|---|---|
| Price differs from server | rejected (`409 price_changed`), catalog refreshed | accepted at the device price, `needs_review=true`, `sync_events.status=conflict` |
| Product inactive / deleted | rejected | accepted, flagged for review |
| Insufficient stock | rejected unless *Izinkan stok minus* | accepted; balance may go negative → `stock_negative` notification + review flag |
| Cashier discount above limit | rejected | accepted (already granted to the customer) — visible on the sale |
| Credit without customer | rejected | rejected (permanent failure, needs correction) |

Rationale: an offline sale is a completed real-world event (goods and money changed hands). The server
must record it faithfully and surface the discrepancy for a manager (stock opname / price review)
rather than lose it.

## Local stock is an estimate

The POS displays `last server balance − quantities in this device's unsynced sales`. Other devices'
offline sales are unknown until they sync, so the UI labels stock as *perkiraan* while offline and never
blocks a sale based on local stock (only warns).
