#!/usr/bin/env bash
export PGCONNECT_TIMEOUT=10
# Apply all migrations to throw-away PostgreSQL databases and run SQL tests.
# Usage: DATABASE_ADMIN_URL=postgres://postgres:postgres@localhost:5432/postgres scripts/db-test.sh
#
# Two databases are used:
#   * the normal database: all migrations, then every supabase/tests/[1-9]*.sql
#   * the upgrade database: 0001..0014, a legacy duplicate-pending seed, then
#     0015, so the data-cleanup path inside the migration is exercised too.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ADMIN_URL="${DATABASE_ADMIN_URL:-postgres://postgres:postgres@localhost:5432/postgres}"
DB="bizni_test_$$"
UPGRADE_DB="${DB}_upgrade"
BASE="${ADMIN_URL%/*}"

cleanup() {
  psql -qX -c "drop database if exists $DB with (force)" "$ADMIN_URL" >/dev/null 2>&1 || true
  psql -qX -c "drop database if exists $UPGRADE_DB with (force)" "$ADMIN_URL" >/dev/null 2>&1 || true
}
trap cleanup EXIT

psql -qX -c "create database $DB" "$ADMIN_URL" >/dev/null
psql -qX -c "create database $UPGRADE_DB" "$ADMIN_URL" >/dev/null
URL="$BASE/$DB"
UPGRADE_URL="$BASE/$UPGRADE_DB"

apply_stub() {
  local url="$1" db="$2"
  sed "s/current_database_placeholder/$db/" "$ROOT/supabase/tests/00_supabase_stub.sql" \
    | psql -qX -v ON_ERROR_STOP=1 "$url" >/dev/null
}

apply_migrations() {
  local url="$1" skip_prefix="${2:-}" label="${3:-}"
  local f name
  for f in "$ROOT"/supabase/migrations/*.sql; do
    name="$(basename "$f")"
    if [ -n "$skip_prefix" ] && [[ "$name" == "$skip_prefix"* ]]; then
      continue
    fi
    # The upgrade fixture intentionally starts at 0014, seeds legacy billing
    # rows, then applies 0015 before exercising all later migrations.
    if [ "$label" = "upgrade db" ] && [[ "$name" > "20261128000014" ]]; then
      continue
    fi
    echo "migrate: $name${label:+ ($label)}"
    { echo "set role migrator;"; cat "$f"; } | psql -qX -v ON_ERROR_STOP=1 "$url" >/dev/null
  done
}

apply_helpers() {
  psql -qX -v ON_ERROR_STOP=1 -f "$ROOT/supabase/tests/00_billing_helpers.sql" "$1" >/dev/null
}

# --- normal database: all migrations + single-session + concurrency tests ---
apply_stub "$URL" "$DB"
apply_migrations "$URL"
apply_helpers "$URL"

for f in "$ROOT"/supabase/tests/[1-9]*.sql; do
  echo "test:    $(basename "$f")"
  psql -qX -v ON_ERROR_STOP=1 -o /dev/null -f "$f" "$URL"
done

echo "test:    billing concurrency (two sessions)"
bash "$ROOT/scripts/db-test-concurrency.sh" "$URL"

# --- upgrade database: 0001..0014, seed duplicates, then 0015 ---------------
apply_stub "$UPGRADE_URL" "$UPGRADE_DB"
apply_migrations "$UPGRADE_URL" "20261128000015" "upgrade db"
echo "seed:    00_seed_duplicates.sql (upgrade db)"
psql -qX -v ON_ERROR_STOP=1 -f "$ROOT/supabase/tests/upgrade/00_seed_duplicates.sql" "$UPGRADE_URL" >/dev/null
echo "migrate: 20261128000015_billing_hardening.sql (upgrade db)"
{ echo "set role migrator;"; cat "$ROOT/supabase/migrations/20261128000015_billing_hardening.sql"; } \
  | psql -qX -v ON_ERROR_STOP=1 "$UPGRADE_URL" >/dev/null
# Apply all post-0015 migrations only after the legacy billing cleanup ran.
for f in "$ROOT"/supabase/migrations/202612*.sql; do
  name="$(basename "$f")"
  echo "migrate: $name (upgrade db)"
  { echo "set role migrator;"; cat "$f"; } | psql -qX -v ON_ERROR_STOP=1 "$UPGRADE_URL" >/dev/null
done
apply_helpers "$UPGRADE_URL"
echo "test:    upgrade/15_duplicate_cleanup.sql"
psql -qX -v ON_ERROR_STOP=1 -o /dev/null -f "$ROOT/supabase/tests/upgrade/15_duplicate_cleanup.sql" "$UPGRADE_URL"

echo "All database tests passed."
