-- Provisioning links a new Auth identity on the server. Browser staff management
-- only needs to toggle access or delete a delegated profile.
revoke all on public.admins from public, anon, authenticated;
grant select, delete on public.admins to authenticated;
grant update (is_active) on public.admins to authenticated;
grant select, insert, update, delete on public.admins to service_role;
revoke all on public.installation_owner from public, anon, authenticated, service_role;
grant select on public.installation_owner to authenticated, service_role;
