# SQLite migration conventions

- Files are immutable and numbered: `NNNN_description.sql`.
- The migration runner must apply each file in a single transaction.
- It must check `schema_migrations` and record the migration only after success.
- It must enable and verify `PRAGMA foreign_keys = ON` for every connection.
- It must run `PRAGMA integrity_check` and `PRAGMA foreign_key_check` in diagnostics/backup verification.
- Migration runner must refuse to downgrade automatically.
- Before a schema migration that could rewrite data, create and verify a timestamped backup.
- Use `INTEGER` for Rupiah and milli-quantity values; never SQLite REAL for business arithmetic.
- Use `TEXT` for UUIDs and ISO-8601 UTC timestamps.
- Store JSON as validated JSON text, with `json_valid` checks where SQLite JSON support is guaranteed by the minimum supported SQLite build.
- Stock movements are append-only. Only the insert trigger may set `balance_after_milli` once after applying a movement; all other updates and deletes must be rejected.


## Runtime contract

The platform supplies a `SqliteMigrationAdapter`; this package does not bind the application to a particular native driver. Electron main-process and Capacitor SQLite adapters must each guarantee that `transaction()` is a real SQLite transaction and that `exec()` executes the complete migration script. The runner enables and verifies foreign keys, validates the migration history, rejects newer schemas, applies each migration and history record atomically, and checks `integrity_check` plus `foreign_key_check` after completion.


## Node/Electron runtime

- `src/node-sqlite.ts` is the Node main-process adapter. It enables WAL journaling, `synchronous=FULL`, automatic WAL checkpoints, foreign keys, and a bounded busy timeout; it uses parameterized prepared queries and wraps work in `BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK`.
- `src/migration-files.ts` reads packaged migration files in numeric order. The application must package the `sqlite/migrations` directory alongside the desktop main process and pass its resolved path to the loader.
- The renderer must not import the Node adapter or receive a database connection. Expose narrow, permission-checked IPC commands from the main process.
- Android must implement the same adapter contract using its native SQLite plugin; do not route Android database access through the Node adapter.
- The full migration chain is exercised against the Node adapter in `src/full-migrations.test.ts`.

## POS suspended carts

- Migration `0015_suspended_pos_carts.sql` stores named cart snapshots scoped to tenant and branch.
- Suspended carts do not create sales, reserve inventory, or change stock balances. Prices and availability are reloaded from the live catalog when a cart is resumed.
- Cart lines are validated JSON and capped at 100 distinct variants; the UI exposes list, save, resume, and delete operations through allowlisted IPC.
