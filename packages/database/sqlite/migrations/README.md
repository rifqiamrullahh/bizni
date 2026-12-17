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
\n\n## Runtime contract\n\nThe platform supplies a `SqliteMigrationAdapter`; this package does not bind the application to a particular native driver. Electron main-process and Capacitor SQLite adapters must each guarantee that `transaction()` is a real SQLite transaction and that `exec()` executes the complete migration script. The runner enables and verifies foreign keys, validates the migration history, rejects newer schemas, applies each migration and history record atomically, and checks `integrity_check` plus `foreign_key_check` after completion.\n