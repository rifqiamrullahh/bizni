#!/usr/bin/env python3
"""
Generate src/types/database.ts (supabase-js compatible `Database` type)
from a PostgreSQL database that has the Bizni migrations applied.

Usage:
  DATABASE_URL=postgres://postgres:postgres@localhost:5432/bizni_types \
    python3 scripts/gen-db-types.py src/types/database.ts

When no output path is given the file is written to stdout (legacy behaviour),
but the official `npm run db:types` path always passes the destination file so
the bytes are UTF-8/LF without relying on the host shell's redirect encoding.

On a real Supabase project you can use the official CLI instead:
  npx supabase gen types typescript --project-id <id> > src/types/database.ts
"""
import argparse
import json
import os
import subprocess
import sys

# Keep the generated file byte-identical regardless of the host locale or
# platform: UTF-8 bytes and LF newlines on Windows, Linux and macOS.
sys.stdout.reconfigure(encoding="utf-8", newline="\n")

parser = argparse.ArgumentParser(description="Generate src/types/database.ts from PostgreSQL.")
parser.add_argument(
    "output",
    nargs="?",
    default="-",
    help="destination file (default: - for stdout)",
)
cli = parser.parse_args()

URL = os.environ.get("DATABASE_URL", "postgres://postgres:postgres@localhost:5432/postgres")


def q(sql: str):
    out = subprocess.run(
        ["psql", "-qAtX", "-d", URL, "-c", f"select coalesce(json_agg(t), '[]') from ({sql}) t"],
        check=True, capture_output=True, text=True,
    ).stdout.strip()
    return json.loads(out or "[]")


enums = q("""
  select t.typname as name, array_agg(e.enumlabel order by e.enumsortorder) as labels
  from pg_type t join pg_enum e on e.enumtypid = t.oid join pg_namespace n on n.oid = t.typnamespace
  where n.nspname = 'public' group by t.typname order by t.typname
""")
enum_names = {e["name"] for e in enums}

columns = q("""
  select c.relname as table, c.relkind as kind, a.attname as column, a.attnum as num,
         format_type(a.atttypid, a.atttypmod) as type, t.typname as udt,
         not a.attnotnull as nullable,
         (a.atthasdef or a.attidentity <> '' or a.attgenerated <> '') as has_default,
         a.attgenerated <> '' as generated, a.attidentity = 'a' as identity_always
  from pg_attribute a
  join pg_class c on c.oid = a.attrelid
  join pg_namespace n on n.oid = c.relnamespace
  join pg_type t on t.oid = a.atttypid
  where n.nspname = 'public' and c.relkind in ('r', 'v') and a.attnum > 0 and not a.attisdropped
  order by c.relname, a.attnum
""")

fks = q("""
  select con.conname as name, src.relname as table, tgt.relname as target,
         array(select a.attname from unnest(con.conkey) with ordinality k(n, o)
               join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.n order by k.o) as cols,
         array(select a.attname from unnest(con.confkey) with ordinality k(n, o)
               join pg_attribute a on a.attrelid = con.confrelid and a.attnum = k.n order by k.o) as ref_cols,
         exists (select 1 from pg_index i where i.indrelid = con.conrelid and i.indisunique
                 and (select array_agg(x order by x) from unnest(i.indkey::int2[]) x)
                   = (select array_agg(x order by x) from unnest(con.conkey) x)) as one_to_one
  from pg_constraint con
  join pg_class src on src.oid = con.conrelid
  join pg_class tgt on tgt.oid = con.confrelid
  join pg_namespace n on n.oid = src.relnamespace
  join pg_namespace tn on tn.oid = tgt.relnamespace
  where con.contype = 'f' and n.nspname = 'public' and tn.nspname = 'public'
  order by src.relname, con.conname
""")

functions = q("""
  select p.proname as name,
         coalesce(p.proargnames, '{}') as arg_names,
         coalesce(array(select format_type(x.t, null) from unnest(p.proargtypes::oid[]) with ordinality x(t, o) order by x.o), '{}') as arg_types,
         coalesce(array(select ty.typname from unnest(p.proargtypes::oid[]) with ordinality x(t, o) join pg_type ty on ty.oid = x.t order by x.o), '{}') as arg_udts,
         p.pronargdefaults as n_defaults,
         format_type(p.prorettype, null) as ret_type,
         rt.typname as ret_udt,
         p.proretset as returns_set,
         coalesce(p.proallargtypes::oid[], '{}') as all_types,
         coalesce(p.proargmodes::text[], '{}') as modes
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_type rt on rt.oid = p.prorettype
  where n.nspname = 'public' and p.prokind = 'f'
    and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  order by p.proname
""")

table_out_cols = q("""
  select p.proname as name, a.n as idx, a.arg_name, format_type(a.t, null) as type, ty.typname as udt
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace,
  lateral unnest(p.proallargtypes, p.proargmodes::text[], p.proargnames) with ordinality as a(t, m, arg_name, n)
  join pg_type ty on ty.oid = a.t
  where n.nspname = 'public' and a.m = 't'
  order by p.proname, a.n
""")


def ts_type(fmt: str, udt: str) -> str:
    is_array = fmt.endswith("[]")
    base = fmt[:-2] if is_array else fmt
    base_udt = udt[1:] if udt.startswith("_") else udt
    if base_udt in enum_names:
        t = f'Database["public"]["Enums"]["{base_udt}"]'
    elif base in ("bigint", "integer", "smallint", "real", "double precision") or base.startswith("numeric"):
        t = "number"
    elif base == "boolean":
        t = "boolean"
    elif base in ("json", "jsonb"):
        t = "Json"
    elif base == "void":
        t = "undefined"
    else:
        t = "string"
    return f"{t}[]" if is_array else t


tables: dict = {}
views: dict = {}
for c in sorted(columns, key=lambda x: (x["table"], x["num"])):
    bucket = tables if c["kind"] == "r" else views
    bucket.setdefault(c["table"], []).append(c)

rels: dict = {}
for fk in sorted(fks, key=lambda x: (x["table"], x["name"])):
    rels.setdefault(fk["table"], []).append(fk)


def rel_block(name: str, indent: str) -> str:
    items = []
    for fk in rels.get(name, []):
        items.append(
            f"{indent}  {{\n"
            f'{indent}    foreignKeyName: "{fk["name"]}"\n'
            f'{indent}    columns: {json.dumps(fk["cols"])}\n'
            f'{indent}    isOneToOne: {"true" if fk["one_to_one"] else "false"}\n'
            f'{indent}    referencedRelation: "{fk["target"]}"\n'
            f'{indent}    referencedColumns: {json.dumps(fk["ref_cols"])}\n'
            f"{indent}  }},"
        )
    if not items:
        return "[]"
    return "[\n" + "\n".join(items) + f"\n{indent}]"


out = []
w = out.append
w("// AUTO-GENERATED by scripts/gen-db-types.py - do not edit by hand.")
w("export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];")
w("")
w("export type Database = {")
w("  __InternalSupabase: { PostgrestVersion: \"17.1\" };")
w("  public: {")
w("    Tables: {")
for name in sorted(tables.keys()):
    cols = tables[name]
    w(f"      {name}: {{")
    w("        Row: {")
    for c in cols:
        t = ts_type(c["type"], c["udt"])
        w(f"          {c['column']}: {t}{' | null' if c['nullable'] else ''};")
    w("        };")
    w("        Insert: {")
    for c in cols:
        if c["generated"] or c["identity_always"]:
            w(f"          {c['column']}?: never;")
            continue
        t = ts_type(c["type"], c["udt"])
        opt = "?" if (c["nullable"] or c["has_default"]) else ""
        w(f"          {c['column']}{opt}: {t}{' | null' if c['nullable'] else ''};")
    w("        };")
    w("        Update: {")
    for c in cols:
        if c["generated"] or c["identity_always"]:
            w(f"          {c['column']}?: never;")
            continue
        t = ts_type(c["type"], c["udt"])
        w(f"          {c['column']}?: {t}{' | null' if c['nullable'] else ''};")
    w("        };")
    w(f"        Relationships: {rel_block(name, '        ')};")
    w("      };")
w("    };")
w("    Views: {")
for name in sorted(views.keys()):
    cols = views[name]
    w(f"      {name}: {{")
    w("        Row: {")
    for c in cols:
        w(f"          {c['column']}: {ts_type(c['type'], c['udt'])} | null;")
    w("        };")
    w("        Relationships: [];")
    w("      };")
w("    };")
w("    Functions: {")
outs: dict = {}
for oc in sorted(table_out_cols, key=lambda x: (x["name"], x["idx"])):
    outs.setdefault(oc["name"], []).append(oc)
for f in sorted(functions, key=lambda x: x["name"]):
    if f["ret_type"] == "trigger":
        continue
    n_in = len(f["arg_types"])
    names = f["arg_names"][:n_in] if f["arg_names"] else []
    n_def = f["n_defaults"]
    args = []
    for i, (an, at, au) in enumerate(zip(names, f["arg_types"], f["arg_udts"])):
        opt = "?" if i >= n_in - n_def else ""
        args.append(f"{an}{opt}: {ts_type(at, au)}")
    if f["name"] in outs:
        ret = "{ " + "; ".join(f"{o['arg_name']}: {ts_type(o['type'], o['udt'])}" for o in outs[f["name"]]) + " }[]"
    else:
        ret = ts_type(f["ret_type"], f["ret_udt"])
        if f["returns_set"]:
            ret += "[]"
    w(f"      {f['name']}: {{")
    w(f"        Args: {{ {'; '.join(args)}{';' if args else ''} }};" if args else "        Args: Record<PropertyKey, never>;")
    w(f"        Returns: {ret};")
    w("      };")
w("    };")
w("    Enums: {")
for e in sorted(enums, key=lambda x: x["name"]):
    w(f"      {e['name']}: {' | '.join(json.dumps(l) for l in e['labels'])};")
w("    };")
w("    CompositeTypes: Record<PropertyKey, never>;")
w("  };")
w("};")
w("")
w('type PublicSchema = Database["public"];')
w('export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"];')
w('export type TablesInsert<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Insert"];')
w('export type TablesUpdate<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Update"];')
w('export type Views<T extends keyof PublicSchema["Views"]> = PublicSchema["Views"][T]["Row"];')
w('export type Enums<T extends keyof PublicSchema["Enums"]> = PublicSchema["Enums"][T];')
text = "\n".join(out) + "\n"
if cli.output == "-":
    sys.stdout.write(text)
else:
    # Write the file ourselves so no shell redirect can re-encode it.
    with open(cli.output, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(text)
