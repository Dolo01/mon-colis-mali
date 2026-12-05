-- Les nouveaux projets Supabase ne donnent plus d'accès par défaut aux tables du schéma public :
-- on accorde explicitement le strict nécessaire (les règles RLS filtrent ensuite ligne par ligne).

-- Serveur (fonctions Edge avec la clé service) : accès complet
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;

-- Visiteurs non connectés : seulement les réglages publics (l'annuaire passe par list_tenants)
grant select on public.settings to anon;

-- Comptes connectés : lecture partout (RLS filtre), écriture seulement là où une règle l'autorise
grant select on all tables in schema public to authenticated;
grant insert, update, delete on public.orders, public.order_items, public.quote_lines,
  public.tracking_events, public.payments, public.lots to authenticated;
grant insert on public.notifications to authenticated;          -- update(read) déjà accordé par colonne
grant update on public.settings to authenticated;
grant insert, update, delete on public.lines to authenticated;   -- règles : super admin seulement
grant insert, delete on public.line_modes to authenticated;      -- update(prix, délai, actif) déjà accordé par colonne
-- profiles, tenants : mises à jour limitées aux colonnes déjà accordées

-- Fonction d'aide V1 utilisée par les règles RLS : doit pouvoir s'exécuter pour les comptes connectés
grant execute on function public.is_admin() to authenticated;
