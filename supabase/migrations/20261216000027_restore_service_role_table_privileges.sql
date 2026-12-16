-- Restore server-side service_role access to public tables.
-- The service-role key is used only by trusted server code; it bypasses RLS,
-- while table privileges are still required by PostgREST.
grant usage on schema public to service_role;
grant all privileges on all tables in schema public to service_role;
grant usage, select, update on all sequences in schema public to service_role;

alter default privileges in schema public
  grant all privileges on tables to service_role;
alter default privileges in schema public
  grant usage, select, update on sequences to service_role;
