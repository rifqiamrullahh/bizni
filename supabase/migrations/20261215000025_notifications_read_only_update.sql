-- Notification clients may only update their own read timestamp. Tenant-wide
-- notifications (user_id IS NULL) are broadcast records and must not be mutated
-- by an individual member.
drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications for update to authenticated
  using (
    app.is_tenant_member(tenant_id)
    and user_id = auth.uid()
  )
  with check (
    app.is_tenant_member(tenant_id)
    and user_id = auth.uid()
  );

revoke update on public.notifications from public, anon, authenticated;
grant update (read_at) on public.notifications to authenticated;
