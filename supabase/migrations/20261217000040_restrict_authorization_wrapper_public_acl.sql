-- Keep auth.uid()-scoped wrappers unavailable to anonymous/public callers.
-- Authenticated clients and trusted server code retain the intended access.
revoke all on function app.has_permission(uuid, text) from public, anon;
revoke all on function app.can_access_branch(uuid, uuid) from public, anon;
revoke all on function app.is_tenant_member(uuid) from public, anon;
grant execute on function app.has_permission(uuid, text) to authenticated, service_role;
grant execute on function app.can_access_branch(uuid, uuid) to authenticated, service_role;
grant execute on function app.is_tenant_member(uuid) to authenticated, service_role;
