-- Le gérant (et le super admin) peut lire son dossier de logo : nécessaire pour remplacer un fichier (upsert).
create policy "logos: manager reads" on storage.objects for select to authenticated
  using (bucket_id = 'logos' and (select public.can_edit_logo(name)));
