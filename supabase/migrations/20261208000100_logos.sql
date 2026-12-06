-- Logos des transitaires : public (affichés sur la page d'inscription), envoyés par le gérant ou le super admin.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logos', 'logos', true, 1048576, array['image/png','image/webp','image/jpeg'])
on conflict (id) do nothing;

-- Chemin : <tenant_id>/logo-<horodatage>.webp
create or replace function public.can_edit_logo(obj text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_superadmin() or public.is_manager_folder(obj);
$$;
revoke execute on function public.can_edit_logo(text) from public, anon;
grant execute on function public.can_edit_logo(text) to authenticated;

create policy "logos: manager uploads" on storage.objects for insert to authenticated
  with check (bucket_id = 'logos' and (select public.can_edit_logo(name)));
create policy "logos: manager replaces" on storage.objects for update to authenticated
  using (bucket_id = 'logos' and (select public.can_edit_logo(name)));
create policy "logos: manager deletes" on storage.objects for delete to authenticated
  using (bucket_id = 'logos' and (select public.can_edit_logo(name)));
