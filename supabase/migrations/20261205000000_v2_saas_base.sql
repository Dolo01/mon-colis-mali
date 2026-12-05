-- Mon Colis Mali V2 · plateforme multi-transitaires · étape 1 (la base)
-- Transitaires, abonnements, membres (gérant/agents), lignes, modes d'envoi, rattachement client ↔ transitaire.
-- Les tables V1 (orders, lots, ...) ne sont pas touchées : la V1 continue de tourner pendant la construction.

-- ========== PROFILS : rôle plateforme et préférences ==========
alter table public.profiles
  add column if not exists platform_role text not null default 'user' check (platform_role in ('user','superadmin')),
  add column if not exists ui_style text not null default 'classique' check (ui_style in ('classique','billet')),
  add column if not exists notify_whatsapp boolean not null default true,
  add column if not exists notify_sms boolean not null default true;

-- ========== TABLES ==========
create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 2 and 80),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  logo_url text,
  whatsapp text not null default '',
  pickup_address text not null default '',
  city text not null default 'Bamako',
  ui_style text not null default 'classique' check (ui_style in ('classique','billet')),
  visible boolean not null default true,
  created_at timestamptz not null default now()
);

-- Infos d'abonnement : séparées pour que les clients ne les voient jamais
create table public.tenant_subscriptions (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  plan text not null default 'essentiel' check (plan in ('essentiel','pro','entreprise')),
  period text not null default 'mois' check (period in ('mois','an')),
  client_limit int check (client_limit is null or client_limit > 0),      -- null = illimité (Entreprise)
  paid_until date,
  status text not null default 'actif' check (status in ('actif','suspendu')),
  updated_at timestamptz not null default now()
);

create table public.tenant_members (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'agent' check (role in ('gerant','agent')),
  label text,                                   -- ex. « Agent Guangzhou »
  must_change_password boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (tenant_id, user_id)
);
create index on public.tenant_members (user_id);

create table public.lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  origin_country text not null,                 -- Chine, Dubaï, France, Turquie…
  origin_city text not null,                    -- ville de l'entrepôt : Guangzhou, Deira…
  destination_city text not null default 'Bamako',
  warehouse_address text not null default '',   -- dans la langue du pays
  warehouse_phone text not null default '',
  active boolean not null default true,
  position smallint not null default 0,
  created_at timestamptz not null default now()
);
create index on public.lines (tenant_id);

create table public.line_modes (
  id uuid primary key default gen_random_uuid(),
  line_id uuid not null references public.lines(id) on delete cascade,
  mode text not null check (mode in ('express','fret','bateau')),
  delay_label text not null default '',         -- « 2 à 5 jours »
  price numeric(12,0) check (price is null or price >= 0),
  unit text not null default 'kg' check (unit in ('kg','m3')),
  active boolean not null default true,
  unique (line_id, mode)
);

create table public.client_tenants (
  client_id uuid not null references public.profiles(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (client_id, tenant_id)
);
create index on public.client_tenants (tenant_id);

create table public.subscription_payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  plan text not null check (plan in ('essentiel','pro','entreprise')),
  period text not null check (period in ('mois','an')),
  amount numeric(12,0) not null check (amount > 0),
  provider text not null default 'geniuspay',
  provider_ref text unique,
  status text not null default 'en_attente' check (status in ('en_attente','paye','echoue')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index on public.subscription_payments (tenant_id);

-- ========== FONCTIONS D'AIDE (accès) ==========
create or replace function public.is_superadmin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and platform_role = 'superadmin');
$$;

create or replace function public.is_tenant_member(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tenant_members where tenant_id = t and user_id = auth.uid());
$$;

create or replace function public.is_tenant_manager(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tenant_members where tenant_id = t and user_id = auth.uid() and role = 'gerant');
$$;

create or replace function public.is_tenant_client(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.client_tenants where tenant_id = t and client_id = auth.uid());
$$;

-- Un client peut-il encore rejoindre ce transitaire ? (visible, actif, sous la limite)
create or replace function public.tenant_accepts_clients(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tenants tn
    join public.tenant_subscriptions s on s.tenant_id = tn.id
    where tn.id = t and tn.visible and s.status = 'actif'
      and (s.client_limit is null or (select count(*) from public.client_tenants c where c.tenant_id = t) < s.client_limit)
  );
$$;

revoke execute on function public.is_superadmin(), public.is_tenant_member(uuid), public.is_tenant_manager(uuid),
  public.is_tenant_client(uuid), public.tenant_accepts_clients(uuid) from public, anon;
grant execute on function public.is_superadmin(), public.is_tenant_member(uuid), public.is_tenant_manager(uuid),
  public.is_tenant_client(uuid), public.tenant_accepts_clients(uuid) to authenticated;

-- ========== ANNUAIRE PUBLIC (page d'inscription, avant connexion) ==========
-- Seulement les infos publiques des transitaires qui acceptent encore des clients.
create or replace function public.list_tenants()
returns table (id uuid, name text, slug text, logo_url text, city text, pickup_address text, lines text[])
language sql stable security definer set search_path = '' as $$
  select t.id, t.name, t.slug, t.logo_url, t.city, t.pickup_address,
         coalesce(array(select l.origin_country || ' → ' || l.destination_city from public.lines l
                        where l.tenant_id = t.id and l.active order by l.position), '{}')
  from public.tenants t
  where public.tenant_accepts_clients(t.id)
  order by t.name;
$$;
grant execute on function public.list_tenants() to anon, authenticated;

-- ========== ACTIONS ==========
-- Client : rejoindre un transitaire (vérifie visibilité, statut et limite de clients)
create or replace function public.join_tenant(p_tenant uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  if exists (select 1 from public.client_tenants where client_id = auth.uid() and tenant_id = p_tenant) then return; end if;
  perform 1 from public.tenant_subscriptions where tenant_id = p_tenant for update;  -- évite de dépasser la limite à deux
  if not public.tenant_accepts_clients(p_tenant) then
    raise exception 'Ce transitaire n''accepte pas de nouveaux clients pour le moment';
  end if;
  insert into public.client_tenants (client_id, tenant_id) values (auth.uid(), p_tenant);
end $$;

-- Membre : fin de la première connexion (mot de passe changé côté Auth + style choisi)
create or replace function public.finish_member_onboarding(p_tenant uuid, p_style text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_tenant_member(p_tenant) then raise exception 'Accès refusé'; end if;
  if p_style not in ('classique','billet') then raise exception 'Style inconnu'; end if;
  update public.tenant_members set must_change_password = false where tenant_id = p_tenant and user_id = auth.uid();
  if public.is_tenant_manager(p_tenant) then
    update public.tenants set ui_style = p_style where id = p_tenant;
  end if;
end $$;

-- Super admin : visibilité, statut et abonnement d'un transitaire
create or replace function public.sa_update_tenant(p_tenant uuid, p_visible boolean, p_status text,
  p_plan text, p_period text, p_client_limit int, p_paid_until date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_superadmin() then raise exception 'Réservé au super administrateur'; end if;
  update public.tenants set visible = p_visible where id = p_tenant;
  update public.tenant_subscriptions set status = p_status, plan = p_plan, period = p_period,
    client_limit = p_client_limit, paid_until = p_paid_until, updated_at = now() where tenant_id = p_tenant;
end $$;

-- Super admin : chiffres de chaque transitaire, sans le détail des colis
create or replace function public.sa_tenant_overview()
returns table (id uuid, name text, city text, visible boolean, plan text, period text, client_limit int,
               paid_until date, status text, clients bigint, lines text[], manager_name text, manager_phone text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_superadmin() then raise exception 'Réservé au super administrateur'; end if;
  return query
  select t.id, t.name, t.city, t.visible, s.plan, s.period, s.client_limit, s.paid_until, s.status,
         (select count(*) from public.client_tenants c where c.tenant_id = t.id),
         coalesce(array(select l.origin_country || ' → ' || l.destination_city from public.lines l where l.tenant_id = t.id order by l.position), '{}'),
         p.full_name, p.phone
  from public.tenants t
  join public.tenant_subscriptions s on s.tenant_id = t.id
  left join public.tenant_members m on m.tenant_id = t.id and m.role = 'gerant'
  left join public.profiles p on p.id = m.user_id
  order by t.created_at desc;
end $$;

revoke execute on function public.join_tenant(uuid), public.finish_member_onboarding(uuid,text),
  public.sa_update_tenant(uuid,boolean,text,text,text,int,date), public.sa_tenant_overview() from public, anon;
grant execute on function public.join_tenant(uuid), public.finish_member_onboarding(uuid,text),
  public.sa_update_tenant(uuid,boolean,text,text,text,int,date), public.sa_tenant_overview() to authenticated;

-- ========== RLS ==========
alter table public.tenants enable row level security;
alter table public.tenant_subscriptions enable row level security;
alter table public.tenant_members enable row level security;
alter table public.lines enable row level security;
alter table public.line_modes enable row level security;
alter table public.client_tenants enable row level security;
alter table public.subscription_payments enable row level security;

-- tenants : membres, clients rattachés et super admin le voient ; le gérant modifie ses infos (pas la visibilité)
create policy "tenants: read" on public.tenants for select to authenticated
  using ((select public.is_superadmin()) or public.is_tenant_member(id) or public.is_tenant_client(id));
create policy "tenants: manager update" on public.tenants for update to authenticated
  using (public.is_tenant_manager(id) or (select public.is_superadmin()))
  with check (public.is_tenant_manager(id) or (select public.is_superadmin()));
revoke insert, update, delete on public.tenants from anon, authenticated;
grant update (name, logo_url, whatsapp, pickup_address, city, ui_style) on public.tenants to authenticated;

-- abonnements : lecture membres + super admin ; écriture uniquement par fonctions
create policy "subs: read" on public.tenant_subscriptions for select to authenticated
  using ((select public.is_superadmin()) or public.is_tenant_member(tenant_id));
revoke insert, update, delete on public.tenant_subscriptions from anon, authenticated;

-- membres : visibles par l'équipe du même transitaire et le super admin ; écriture par fonctions serveur
create policy "members: read" on public.tenant_members for select to authenticated
  using ((select public.is_superadmin()) or public.is_tenant_member(tenant_id));
revoke insert, update, delete on public.tenant_members from anon, authenticated;

-- lignes : lecture équipe, clients rattachés, super admin ; création/suppression par le super admin
create policy "lines: read" on public.lines for select to authenticated
  using ((select public.is_superadmin()) or public.is_tenant_member(tenant_id) or public.is_tenant_client(tenant_id));
create policy "lines: sa insert" on public.lines for insert to authenticated with check ((select public.is_superadmin()));
create policy "lines: sa update" on public.lines for update to authenticated
  using ((select public.is_superadmin())) with check ((select public.is_superadmin()));
create policy "lines: sa delete" on public.lines for delete to authenticated using ((select public.is_superadmin()));

-- modes : même lecture ; le super admin crée, le gérant peut changer prix/délai/actif
create policy "modes: read" on public.line_modes for select to authenticated
  using (exists (select 1 from public.lines l where l.id = line_id and
    ((select public.is_superadmin()) or public.is_tenant_member(l.tenant_id) or public.is_tenant_client(l.tenant_id))));
create policy "modes: sa insert" on public.line_modes for insert to authenticated with check ((select public.is_superadmin()));
create policy "modes: sa delete" on public.line_modes for delete to authenticated using ((select public.is_superadmin()));
create policy "modes: update" on public.line_modes for update to authenticated
  using (exists (select 1 from public.lines l where l.id = line_id and ((select public.is_superadmin()) or public.is_tenant_manager(l.tenant_id))))
  with check (exists (select 1 from public.lines l where l.id = line_id and ((select public.is_superadmin()) or public.is_tenant_manager(l.tenant_id))));
revoke update on public.line_modes from authenticated;
grant update (delay_label, price, active) on public.line_modes to authenticated;

-- clients ↔ transitaires : le client voit ses rattachements, l'équipe voit ses clients ; ajout via join_tenant
create policy "client_tenants: read" on public.client_tenants for select to authenticated
  using (client_id = (select auth.uid()) or public.is_tenant_member(tenant_id) or (select public.is_superadmin()));
revoke insert, update, delete on public.client_tenants from anon, authenticated;

-- paiements d'abonnement : lecture équipe + super admin ; écriture par le serveur (GeniusPay)
create policy "subpay: read" on public.subscription_payments for select to authenticated
  using ((select public.is_superadmin()) or public.is_tenant_member(tenant_id));
revoke insert, update, delete on public.subscription_payments from anon, authenticated;

-- profils : l'équipe d'un transitaire voit ses clients et ses collègues ; le super admin voit tout
create policy "profile: tenant team reads its clients" on public.profiles for select to authenticated
  using (exists (select 1 from public.client_tenants c where c.client_id = profiles.id and public.is_tenant_member(c.tenant_id))
      or exists (select 1 from public.tenant_members m where m.user_id = profiles.id and public.is_tenant_member(m.tenant_id))
      or (select public.is_superadmin()));
grant update (ui_style, notify_whatsapp, notify_sms) on public.profiles to authenticated;

-- personne n'écrit les tables V2 sans passer par ces règles
revoke all on public.tenants, public.tenant_subscriptions, public.tenant_members, public.lines, public.line_modes,
  public.client_tenants, public.subscription_payments from anon;
