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
