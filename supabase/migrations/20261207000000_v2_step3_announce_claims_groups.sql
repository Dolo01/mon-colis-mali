-- Étape 3 : annonces de départ, réclamations, demandes de regroupement.

-- ========== ANNONCES DE DÉPART ==========
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  line_id uuid references public.lines(id) on delete cascade,
  mode text check (mode in ('express','fret','bateau')),
  departs_on date,
  body text not null check (length(body) between 3 and 500),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index announcements_tenant_idx on public.announcements (tenant_id, created_at desc);
alter table public.announcements enable row level security;

create policy "ann: team reads" on public.announcements for select to authenticated using ((select public.is_tenant_member(tenant_id)));
create policy "ann: clients read" on public.announcements for select to authenticated using ((select public.is_tenant_client(tenant_id)));
create policy "ann: team creates" on public.announcements for insert to authenticated
  with check ((select public.is_tenant_member(tenant_id))
    and (line_id is null or exists (select 1 from public.lines l where l.id = line_id and l.tenant_id = announcements.tenant_id)));
create policy "ann: team deletes" on public.announcements for delete to authenticated using ((select public.is_tenant_member(tenant_id)));

-- ========== RÉCLAMATIONS ==========
create table public.claims (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  parcel_id uuid not null references public.parcels(id) on delete cascade,
  client_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('abime','manquant','retard','montant','autre')),
  body text not null check (length(body) between 3 and 1000),
  status text not null default 'ouverte' check (status in ('ouverte','en_cours','resolue')),
  reply text not null default '' check (length(reply) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index claims_tenant_idx on public.claims (tenant_id, status, created_at desc);
create index claims_parcel_idx on public.claims (parcel_id);
alter table public.claims enable row level security;

-- Le transitaire est toujours celui du colis ; une nouvelle réclamation part toujours « ouverte ».
create or replace function public.claims_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select x.tenant_id into new.tenant_id from public.parcels x where x.id = new.parcel_id;
  new.client_id := auth.uid();
  new.status := 'ouverte';
  new.reply := '';
  return new;
end $$;
create trigger claims_before_insert before insert on public.claims for each row execute function public.claims_before_insert();

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$ begin new.updated_at := now(); return new; end $$;
create trigger claims_touch before update on public.claims for each row execute function public.touch_updated_at();

create policy "claim: client reads own" on public.claims for select to authenticated using (client_id = (select auth.uid()));
create policy "claim: team reads" on public.claims for select to authenticated using ((select public.is_tenant_member(tenant_id)));
create policy "claim: client creates on own parcel" on public.claims for insert to authenticated
  with check ((select public.is_my_parcel(parcel_id)));
create policy "claim: team answers" on public.claims for update to authenticated
  using ((select public.is_tenant_member(tenant_id))) with check ((select public.is_tenant_member(tenant_id)));

-- ========== DEMANDES DE REGROUPEMENT ==========
create table public.group_requests (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  client_id uuid not null references auth.users(id) on delete cascade,
  parcel_ids uuid[] not null check (cardinality(parcel_ids) between 2 and 50),
  note text not null default '' check (length(note) <= 500),
  status text not null default 'demande' check (status in ('demande','fait','refuse')),
  reply text not null default '' check (length(reply) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index group_requests_tenant_idx on public.group_requests (tenant_id, status, created_at desc);
alter table public.group_requests enable row level security;
create trigger group_requests_touch before update on public.group_requests for each row execute function public.touch_updated_at();

create policy "group: client reads own" on public.group_requests for select to authenticated using (client_id = (select auth.uid()));
create policy "group: team reads" on public.group_requests for select to authenticated using ((select public.is_tenant_member(tenant_id)));
create policy "group: team answers" on public.group_requests for update to authenticated
  using ((select public.is_tenant_member(tenant_id))) with check ((select public.is_tenant_member(tenant_id)));

-- Le client demande : tous les colis doivent être à lui, à l'entrepôt, chez le même transitaire et sur la même ligne.
create or replace function public.request_grouping(p_parcels uuid[], p_note text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare t uuid; n int; rid uuid;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  select count(distinct x.id), min(x.tenant_id::text)::uuid into n, t
  from public.parcels x
  where x.id = any(p_parcels) and x.status = 'entrepot'
    and (x.client_id = auth.uid() or (x.client_phone <> '' and x.client_phone = public.my_phone()));
  if n < 2 or n <> cardinality(p_parcels) then raise exception 'Choisissez au moins 2 de vos colis encore à l''entrepôt'; end if;
  if (select count(distinct (x.tenant_id, x.line_id)) from public.parcels x where x.id = any(p_parcels)) > 1 then
    raise exception 'Les colis doivent être chez le même transitaire et sur la même ligne';
  end if;
  if exists (select 1 from public.group_requests g where g.status = 'demande' and g.parcel_ids && p_parcels) then
    raise exception 'Une demande de regroupement est déjà en cours pour un de ces colis';
  end if;
  insert into public.group_requests (tenant_id, client_id, parcel_ids, note)
  values (t, auth.uid(), p_parcels, left(coalesce(p_note, ''), 500)) returning id into rid;
  return rid;
end $$;
revoke execute on function public.request_grouping(uuid[], text) from public, anon;
grant execute on function public.request_grouping(uuid[], text) to authenticated;
revoke execute on function public.claims_before_insert(), public.touch_updated_at() from public, anon, authenticated;

-- ========== DROITS ==========
grant select, insert, delete on public.announcements to authenticated;
grant select, insert on public.claims to authenticated;
grant update (status, reply) on public.claims to authenticated;
grant select on public.group_requests to authenticated;
grant update (status, reply) on public.group_requests to authenticated;
grant all on public.announcements, public.claims, public.group_requests to service_role;
