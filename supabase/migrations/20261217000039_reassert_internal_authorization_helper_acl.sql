-- Reassert the authorization-helper boundary after owner/staff auth migration 34.
-- Arbitrary-user helpers are internal-only; authenticated clients may call
-- only wrappers that derive the identity from auth.uid().
revoke all on function app.user_has_permission(uuid, uuid, text) from public, anon, authenticated;
revoke all on function app.user_can_access_branch(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function app.user_has_permission(uuid, uuid, text) to service_role;
grant execute on function app.user_can_access_branch(uuid, uuid, uuid) to service_role;

grant execute on function app.has_permission(uuid, text) to authenticated, service_role;
grant execute on function app.can_access_branch(uuid, uuid) to authenticated, service_role;
grant execute on function app.is_tenant_member(uuid) to authenticated, service_role;
