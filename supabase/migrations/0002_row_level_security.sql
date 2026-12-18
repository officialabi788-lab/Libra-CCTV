-- LIBRA CCTV — Row Level Security policies
-- Principle of least privilege:
--   admin: full control (user/camera management, all data)
--   operator: read all operational data, create/update events/alerts/health
--   viewer: read-only on events/cameras/alerts/health; no secrets

alter table public.profiles enable row level security;
alter table public.cameras enable row level security;
alter table public.events enable row level security;
alter table public.alerts enable row level security;
alter table public.audit_logs enable row level security;
alter table public.camera_health enable row level security;
alter table public.emergency_contacts enable row level security;

-- Profiles -------------------------------------------------------------------
create policy "profiles_select_self_or_admin" on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_admin());

create policy "profiles_admin_update" on public.profiles
  for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Admins cannot delete themselves via RLS
create policy "profiles_admin_delete" on public.profiles
  for delete to authenticated
  using (public.is_admin() and id <> auth.uid());

-- Cameras --------------------------------------------------------------------
create policy "cameras_select_auth" on public.cameras
  for select to authenticated using (true);

create policy "cameras_insert_operator" on public.cameras
  for insert to authenticated with check (public.is_admin());

create policy "cameras_update_operator" on public.cameras
  for update to authenticated
  using (public.is_admin() or (public.is_operator_or_admin() and owner_id = auth.uid()))
  with check (public.is_admin() or (public.is_operator_or_admin() and owner_id = auth.uid()));

create policy "cameras_delete_admin" on public.cameras
  for delete to authenticated using (public.is_admin());

-- Events ---------------------------------------------------------------------
create policy "events_select_auth" on public.events
  for select to authenticated using (true);

create policy "events_insert_operator" on public.events
  for insert to authenticated
  with check (public.is_operator_or_admin() and (user_id = auth.uid() or public.is_admin()));

create policy "events_update_operator" on public.events
  for update to authenticated
  using (public.is_operator_or_admin()) with check (public.is_operator_or_admin());

create policy "events_delete_admin" on public.events
  for delete to authenticated using (public.is_admin());

-- Alerts ----------------------------------------------------------------------
create policy "alerts_select_auth" on public.alerts
  for select to authenticated using (true);

create policy "alerts_insert_operator" on public.alerts
  for insert to authenticated with check (public.is_operator_or_admin());

create policy "alerts_update_operator" on public.alerts
  for update to authenticated using (public.is_operator_or_admin()) with check (public.is_operator_or_admin());

-- Audit logs ------------------------------------------------------------------
create policy "audit_select_admin" on public.audit_logs
  for select to authenticated using (public.is_admin() or user_id = auth.uid());

create policy "audit_insert_auth" on public.audit_logs
  for insert to authenticated with check (user_id = auth.uid());

-- No update/delete policy for audit logs (append-only)

-- Camera health ---------------------------------------------------------------
create policy "health_select_auth" on public.camera_health
  for select to authenticated using (true);

create policy "health_insert_operator" on public.camera_health
  for insert to authenticated with check (public.is_operator_or_admin());

-- Emergency contacts ----------------------------------------------------------
create policy "contacts_select_own" on public.emergency_contacts
  for select to authenticated using (user_id = auth.uid() or public.is_admin());

create policy "contacts_insert_own" on public.emergency_contacts
  for insert to authenticated with check (user_id = auth.uid());

create policy "contacts_update_own" on public.emergency_contacts
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "contacts_delete_own" on public.emergency_contacts
  for delete to authenticated using (user_id = auth.uid());
