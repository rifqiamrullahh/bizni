-- Restore the table privileges expected by the application's RLS model.
-- RLS remains enabled on every public table; these grants do not bypass policies.
-- Tables without a matching policy (for example invoice_sequences and idempotency_keys)
-- remain inaccessible to authenticated clients.
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- Keep newly created public tables consistent with the same RLS-first model.
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
