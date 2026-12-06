-- Le client peut corriger son nom dans « Mon profil » (maquette client-profil).
grant update (full_name) on public.profiles to authenticated;
