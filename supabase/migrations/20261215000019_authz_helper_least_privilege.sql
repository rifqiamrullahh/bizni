-- Prevent authenticated clients from probing another user's permissions or
-- branch assignments through helpers that accept an arbitrary user id.
-- RLS uses the auth.uid()-bound wrappers app.has_permission / app.can_access_branch.
revoke all on function app.user_has_permission(uuid, uuid, text) from public, anon, authenticated;
grant execute on function app.user_has_permission(uuid, uuid, text) to service_role;

revoke all on function app.user_can_access_branch(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function app.user_can_access_branch(uuid, uuid, uuid) to service_role;
