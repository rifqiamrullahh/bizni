#!/usr/bin/env bash
export PGCONNECT_TIMEOUT=10
# Rebuild src/types/database.ts from the migrations using a local PostgreSQL.
# Fails hard instead of silently leaving the previous file in place.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ADMIN_URL="${DATABASE_ADMIN_URL:-postgres://postgres:postgres@localhost:5432/postgres}"
BASE="${ADMIN_URL%/*}"
DB="bizni_types_$$"
OUT="$ROOT/src/types/database.ts"
TMP_OUT=""
DB_CREATED=0

cleanup() {
  if [ -n "$TMP_OUT" ] && [ -f "$TMP_OUT" ]; then
    rm -f "$TMP_OUT"
  fi
  if [ "$DB_CREATED" -eq 1 ]; then
    psql -qX -c "drop database if exists $DB with (force)" "$ADMIN_URL" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

require() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "gen-types: missing dependency: $1 (install it or add it to PATH)" >&2
    exit 1
  fi
}

require psql
require python3

if ! psql -qX -c "select 1" "$ADMIN_URL" >/dev/null 2>&1; then
  echo "gen-types: cannot connect to PostgreSQL via DATABASE_ADMIN_URL" >&2
  exit 1
fi

psql -qX -c "create database $DB" "$ADMIN_URL" >/dev/null
DB_CREATED=1

sed "s/current_database_placeholder/$DB/" "$ROOT/supabase/tests/00_supabase_stub.sql" \
  | psql -qX -v ON_ERROR_STOP=1 "$BASE/$DB" >/dev/null
for f in "$ROOT"/supabase/migrations/*.sql; do
  psql -qX -v ON_ERROR_STOP=1 -f "$f" "$BASE/$DB" >/dev/null
done

# Generate into a sibling temp file and install it only after generator + guard pass.
TMP_OUT="$(mktemp "$ROOT/src/types/.database.ts.XXXXXX")"
DATABASE_URL="$BASE/$DB" python3 "$ROOT/scripts/gen-db-types.py" "$TMP_OUT"
python3 "$ROOT/scripts/check-generated-types.py" "$TMP_OUT"

if [ ! -s "$TMP_OUT" ]; then
  echo "gen-types: generator produced an empty file" >&2
  exit 1
fi
if ! head -n 1 "$TMP_OUT" | grep -q '^// AUTO-GENERATED'; then
  echo "gen-types: generated file is missing the AUTO-GENERATED header" >&2
  exit 1
fi

mv -f "$TMP_OUT" "$OUT"
TMP_OUT=""

if [ ! -s "$OUT" ]; then
  echo "gen-types: $OUT is empty after install" >&2
  exit 1
fi
if ! head -n 1 "$OUT" | grep -q '^// AUTO-GENERATED'; then
  echo "gen-types: $OUT is missing the AUTO-GENERATED header after install" >&2
  exit 1
fi

echo "Generated src/types/database.ts"
