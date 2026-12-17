-- The broad authenticated table grant in migration 26 superseded the
-- column-level notification update restriction from audit hardening.
-- Restore least-privilege column access; RLS still scopes rows to the user.
revoke update on public.notifications from public, anon, authenticated;
grant update (read_at) on public.notifications to authenticated;
