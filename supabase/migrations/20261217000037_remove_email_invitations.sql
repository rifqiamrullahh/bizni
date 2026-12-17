-- Bizni uses username + PIN accounts for all operational staff.
-- Email invitations are no longer part of tenant membership or authentication.
drop function if exists public.accept_invitation(text);
drop table if exists public.tenant_invitations cascade;
