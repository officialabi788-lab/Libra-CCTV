-- Storage buckets for event media (private; access via signed URLs or policies)
insert into storage.buckets (id, name, public)
values ('event-snapshots', 'event-snapshots', false)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('event-clips', 'event-clips', false)
on conflict (id) do nothing;

-- Authenticated upload (operators/admins)
create policy "snapshots_insert_operator" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'event-snapshots' and
    (public.is_operator_or_admin())
  );

create policy "snapshots_select_auth" on storage.objects
  for select to authenticated
  using (bucket_id = 'event-snapshots');

create policy "clips_insert_operator" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'event-clips' and
    (public.is_operator_or_admin())
  );

create policy "clips_select_auth" on storage.objects
  for select to authenticated
  using (bucket_id = 'event-clips');

create policy "snapshots_delete_admin" on storage.objects
  for delete to authenticated
  using (bucket_id = 'event-snapshots' and public.is_admin());

create policy "clips_delete_admin" on storage.objects
  for delete to authenticated
  using (bucket_id = 'event-clips' and public.is_admin());
