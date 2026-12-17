-- Reassert billing ACLs after the broad RLS privilege restoration in
-- migrations 26 and 27. RLS is not sufficient for these tables because
-- service_role bypasses RLS; direct writes must remain restricted to the
-- SECURITY DEFINER billing RPCs.
--
-- Trusted server code may create pending payment requests, but may not
-- directly mutate existing payments or subscription state.
revoke all on public.subscription_payments
  from public, anon, authenticated, service_role;
grant select on public.subscription_payments to authenticated;
grant select, insert on public.subscription_payments to service_role;

-- Subscription state is changed only inside SECURITY DEFINER functions.
revoke all on public.subscriptions
  from public, anon, authenticated, service_role;
grant select on public.subscriptions to authenticated, service_role;
