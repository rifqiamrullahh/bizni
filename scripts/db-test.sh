#!/usr/bin/env bash
export PGCONNECT_TIMEOUT=10
# Apply all migrations to a throw-away PostgreSQL database and run SQL tests.
# Usage: DATABASE_ADMIN_URL=postgres://postgres:postgres@localhost:5432/postgres scripts/db-test.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ADMIN_URL="${DATABASE_ADMIN_URL:-postgres://postgres:postgres@localhost:5432/postgres}"
DB="kasirpro_test_$$"
BASE="${ADMIN_URL%/*}"
psql "$ADMIN_URL" -qX -c "create database $DB" >/dev/null
trap 'psql "$ADMIN_URL" -qX -c "drop database if exists $DB with (force)" >/dev/null' EXIT
URL="$BASE/$DB"
run() { psql "$URL" -qX -v ON_ERROR_STOP=1 -f "$1" >/dev/null; }
sed "s/current_database_placeholder/$DB/" "$ROOT/supabase/tests/00_supabase_stub.sql" | psql "$URL" -qX -v ON_ERROR_STOP=1 >/dev/null
for f in "$ROOT"/supabase/migrations/*.sql; do
  echo "migrate: $(basename "$f") (as non-superuser)"
  { echo "set role migrator;"; cat "$f"; } | psql "$URL" -qX -v ON_ERROR_STOP=1 >/dev/null
done
for f in "$ROOT"/supabase/tests/[1-9]*.sql; do
  echo "test:    $(basename "$f")"
  psql "$URL" -qX -v ON_ERROR_STOP=1 -o /dev/null -f "$f"
done
echo "All database tests passed."
