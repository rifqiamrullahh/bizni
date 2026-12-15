-- Bizni — 0024 Harden search_path for internal helper functions.
-- These invoker/trigger helpers run in private schema app and use schema-qualified
-- application references. Pin search_path to trusted schemas to silence mutable
-- search_path warnings and prevent object shadowing.
alter function app.create_member_read_policy(text, text)
  set search_path = pg_catalog, app, public;
alter function app.create_permission_write_policies(text, text)
  set search_path = pg_catalog, app, public;
alter function app.current_user_id()
  set search_path = pg_catalog, app, public;
alter function app.forbid_mutation()
  set search_path = pg_catalog, app, public;
alter function app.guard_customer_aggregates()
  set search_path = pg_catalog, app, public;
alter function app.guard_sale_update()
  set search_path = pg_catalog, app, public;
alter function app.guard_tenant_status()
  set search_path = pg_catalog, app, public;
alter function app.is_trusted_writer()
  set search_path = pg_catalog, app, public;
alter function app.protect_profile_columns()
  set search_path = pg_catalog, app, public;
alter function app.touch_updated_at()
  set search_path = pg_catalog, app, public;
