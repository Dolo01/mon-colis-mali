-- Mon Colis Mali V2 · étape 2 : colis, envois, arrivée, remise avec code, déclarations.
-- Tout est rangé par transitaire (tenant_id). Aucun transitaire ne voit les colis d'un autre.

-- ========== COMPTEURS (n° de colis, n° d'envoi) ==========
alter table public.tenants
  add column if not exists parcel_seq int not null default 1000,
  add column if not exists shipment_seq int not null default 0;

-- ========== TABLES ==========
-- Déclaration facultative faite par le client avant que le colis arrive à l'entrepôt.
create table public.declarations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  line_id uuid not null references public.lines(id) on delete cascade,
  mode text not null check (mode in ('express','fret','bateau')),
  tracking_no text not null default '' check (length(tracking_no) <= 80),
  description text not null default '' check (length(description) <= 200),
  parcel_id uuid,                                    -- rempli quand l'entrepôt reçoit le colis
  created_at timestamptz not null default now()
);
create index on public.declarations (tenant_id, created_at desc);
create index on public.declarations (client_id);

-- Un envoi = un groupe de colis qui part ensemble (avion ou bateau).
create table public.shipments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  line_id uuid not null references public.lines(id) on delete restrict,
  mode text not null check (mode in ('express','fret','bateau')),
  code text not null,                                -- AIR-0001, FRT-0002, MER-0003
  status text not null default 'en_route' check (status in ('en_route','arrive')),
  departed_on date not null default current_date,
  arrived_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (tenant_id, code)
);
create index on public.shipments (tenant_id, created_at desc);

create table public.parcels (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  number int not null,                               -- n° affiché : 1001, 1002…
  line_id uuid not null references public.lines(id) on delete restrict,
  mode text not null check (mode in ('express','fret','bateau')),
  client_id uuid references public.profiles(id) on delete set null,
  client_phone text not null default '',             -- 223XXXXXXXX ou numéro étranger, '' si inconnu
  client_name text not null default '',
  declaration_id uuid references public.declarations(id) on delete set null,
  description text not null default '' check (length(description) <= 200),
  weight_kg numeric(8,2) check (weight_kg is null or weight_kg >= 0),
  cartons int not null default 1 check (cartons between 1 and 999),
  dims text not null default '' check (length(dims) <= 40),
  volume_m3 numeric(8,3) check (volume_m3 is null or volume_m3 >= 0),
  amount_due int check (amount_due is null or amount_due >= 0),
  photo_path text,
  shipment_id uuid references public.shipments(id) on delete set null,
  status text not null default 'entrepot' check (status in ('entrepot','en_route','arrive','remis')),
  pickup_code text check (pickup_code ~ '^[0-9]{4}$'),
  received_at timestamptz not null default now(),
  arrived_at timestamptz,
  delivered_at timestamptz,
  delivered_by uuid references public.profiles(id) on delete set null,
  paid_method text check (paid_method in ('especes','orange_money','moov_money','wave','autre')),
  created_by uuid references public.profiles(id) on delete set null,
  unique (tenant_id, number)
);
create index on public.parcels (tenant_id, status);
create index on public.parcels (tenant_id, received_at desc);
create index on public.parcels (client_phone);
create index on public.parcels (shipment_id);
alter table public.declarations add constraint declarations_parcel_fk foreign key (parcel_id) references public.parcels(id) on delete set null;

-- Messages reçus par le client dans l'application (colis enregistré, arrivé avec le code…).
create table public.parcel_notices (
  id bigint generated always as identity primary key,
  parcel_id uuid not null references public.parcels(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  kind text not null check (kind in ('enregistre','arrive','code','remis')),
  body text not null,
  created_at timestamptz not null default now()
);
create index on public.parcel_notices (parcel_id, created_at);

-- ========== AIDES ==========
create or replace function public.my_phone() returns text
language sql stable security definer set search_path = '' as $$
  select phone from public.profiles where id = auth.uid();
$$;

-- Le colis est-il à moi ? (par mon compte, ou par mon numéro écrit sur le carton)
create or replace function public.is_my_parcel(p uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.parcels x
    where x.id = p and (x.client_id = auth.uid() or (x.client_phone <> '' and x.client_phone = (select phone from public.profiles where id = auth.uid())))
  );
$$;
revoke execute on function public.my_phone(), public.is_my_parcel(uuid) from public, anon;
grant execute on function public.my_phone(), public.is_my_parcel(uuid) to authenticated;

-- N° de colis et code d'envoi attribués par le serveur, jamais par l'écran.
create or replace function public.parcels_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.tenants set parcel_seq = parcel_seq + 1 where id = new.tenant_id returning parcel_seq into new.number;
  new.created_by := auth.uid();
  new.status := 'entrepot';
  new.pickup_code := null;
  new.shipment_id := null;
  if not exists (select 1 from public.lines l where l.id = new.line_id and l.tenant_id = new.tenant_id) then
    raise exception 'Ligne inconnue pour ce transitaire';
  end if;
  -- client connu par son numéro et inscrit chez ce transitaire ?
  if new.client_id is null and new.client_phone <> '' then
    select p.id into new.client_id from public.profiles p
      join public.client_tenants c on c.client_id = p.id and c.tenant_id = new.tenant_id
      where p.phone = new.client_phone limit 1;
  end if;
  return new;
end $$;
create trigger parcels_before_insert before insert on public.parcels for each row execute function public.parcels_before_insert();

create or replace function public.shipments_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  update public.tenants set shipment_seq = shipment_seq + 1 where id = new.tenant_id returning shipment_seq into n;
  new.code := (case new.mode when 'express' then 'AIR' when 'fret' then 'FRT' else 'MER' end) || '-' || lpad(n::text, 4, '0');
  new.created_by := auth.uid();
  new.status := 'en_route';
  new.arrived_at := null;
  return new;
end $$;
create trigger shipments_before_insert before insert on public.shipments for each row execute function public.shipments_before_insert();

-- Les champs sensibles ne se changent que par les fonctions ci-dessous.
create or replace function public.parcels_guard_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_setting('app.parcel_rpc', true) = 'on' then return new; end if;
  if new.number <> old.number or new.tenant_id <> old.tenant_id or new.status <> old.status
     or new.pickup_code is distinct from old.pickup_code or new.shipment_id is distinct from old.shipment_id
     or new.delivered_at is distinct from old.delivered_at or new.delivered_by is distinct from old.delivered_by
     or new.arrived_at is distinct from old.arrived_at then
    raise exception 'Modification non autorisée';
  end if;
  return new;
end $$;
create trigger parcels_guard_update before update on public.parcels for each row execute function public.parcels_guard_update();

-- ========== ACTIONS (une seule transaction chacune) ==========
-- Créer un envoi avec des colis de l'entrepôt.
create or replace function public.create_shipment(p_tenant uuid, p_line uuid, p_mode text, p_departed date, p_parcels uuid[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare s uuid; n int;
begin
  if not public.is_tenant_member(p_tenant) then raise exception 'Accès refusé'; end if;
  if coalesce(array_length(p_parcels, 1), 0) = 0 then raise exception 'Choisissez au moins un colis'; end if;
  insert into public.shipments (tenant_id, line_id, mode, code, departed_on) values (p_tenant, p_line, p_mode, '', coalesce(p_departed, current_date)) returning id into s;
  perform set_config('app.parcel_rpc', 'on', true);
  update public.parcels set shipment_id = s, status = 'en_route'
    where id = any(p_parcels) and tenant_id = p_tenant and line_id = p_line and status = 'entrepot';
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Aucun de ces colis n''est à l''entrepôt sur cette ligne'; end if;
  return s;
end $$;

-- Confirmer l'arrivée : chaque colis reçoit son code de retrait et un message.
create or replace function public.arrive_shipment(p_shipment uuid, p_parcels uuid[])
returns table (parcel_id uuid, number int, client_name text, client_phone text, weight_kg numeric, amount_due int, pickup_code text)
language plpgsql security definer set search_path = '' as $$
declare t uuid; tn record; r record;
begin
  select tenant_id into t from public.shipments where id = p_shipment;
  if t is null or not public.is_tenant_member(t) then raise exception 'Accès refusé'; end if;
  select name, pickup_address, city into tn from public.tenants where id = t;
  perform set_config('app.parcel_rpc', 'on', true);
  update public.shipments set status = 'arrive', arrived_at = coalesce(arrived_at, now()) where id = p_shipment;
  for r in
    update public.parcels x set status = 'arrive', arrived_at = now(),
      pickup_code = lpad((floor(random() * 10000))::int::text, 4, '0')
    where x.shipment_id = p_shipment and x.status = 'en_route' and (p_parcels is null or x.id = any(p_parcels))
    returning x.id, x.number, x.client_name, x.client_phone, x.weight_kg, x.amount_due, x.pickup_code
  loop
    insert into public.parcel_notices (parcel_id, tenant_id, kind, body) values (r.id, t, 'arrive',
      'Votre colis n°' || r.number || coalesce(' (' || replace(trim(to_char(r.weight_kg, 'FM9999990.0')), '.', ',') || ' kg)', '')
      || ' est arrivé à ' || coalesce(nullif(tn.city, ''), 'Bamako') || '.'
      || coalesce(' À payer au retrait : ' || replace(to_char(r.amount_due, 'FM999,999,999'), ',', ' ') || ' FCFA.', '')
      || ' Code de retrait : ' || r.pickup_code || '.'
      || coalesce(' Retrait : ' || nullif(tn.pickup_address, '') || '.', ''));
    parcel_id := r.id; number := r.number; client_name := r.client_name; client_phone := r.client_phone;
    weight_kg := r.weight_kg; amount_due := r.amount_due; pickup_code := r.pickup_code;
    return next;
  end loop;
end $$;

-- Remettre le colis : le code donné par le client doit être le bon.
create or replace function public.deliver_parcel(p_parcel uuid, p_code text, p_method text)
returns void language plpgsql security definer set search_path = '' as $$
declare x record;
begin
  select * into x from public.parcels where id = p_parcel for update;
  if x.id is null or not public.is_tenant_member(x.tenant_id) then raise exception 'Accès refusé'; end if;
  if x.status = 'remis' then raise exception 'Ce colis a déjà été remis'; end if;
  if x.status <> 'arrive' then raise exception 'Ce colis n''est pas encore arrivé au Mali'; end if;
  if x.pickup_code is distinct from p_code then raise exception 'Code de retrait incorrect'; end if;
  perform set_config('app.parcel_rpc', 'on', true);
  update public.parcels set status = 'remis', delivered_at = now(), delivered_by = auth.uid(), paid_method = p_method where id = p_parcel;
  insert into public.parcel_notices (parcel_id, tenant_id, kind, body)
    values (p_parcel, x.tenant_id, 'remis', 'Votre colis n°' || x.number || ' vous a été remis. Merci !');
end $$;

revoke execute on function public.create_shipment(uuid, uuid, text, date, uuid[]), public.arrive_shipment(uuid, uuid[]),
  public.deliver_parcel(uuid, text, text) from public, anon;
grant execute on function public.create_shipment(uuid, uuid, text, date, uuid[]), public.arrive_shipment(uuid, uuid[]),
  public.deliver_parcel(uuid, text, text) to authenticated;
revoke execute on function public.parcels_before_insert(), public.shipments_before_insert(), public.parcels_guard_update() from public, anon, authenticated;

-- ========== SÉCURITÉ (RLS) ==========
alter table public.declarations enable row level security;
alter table public.shipments enable row level security;
alter table public.parcels enable row level security;
alter table public.parcel_notices enable row level security;

create policy "decl: client reads own" on public.declarations for select to authenticated using (client_id = (select auth.uid()));
create policy "decl: team reads" on public.declarations for select to authenticated using ((select public.is_tenant_member(tenant_id)));
create policy "decl: client creates" on public.declarations for insert to authenticated
  with check (client_id = (select auth.uid()) and (select public.is_tenant_client(tenant_id)) and parcel_id is null
    and exists (select 1 from public.lines l where l.id = line_id and l.tenant_id = declarations.tenant_id));
create policy "decl: client deletes unmatched" on public.declarations for delete to authenticated using (client_id = (select auth.uid()) and parcel_id is null);
create policy "decl: team links" on public.declarations for update to authenticated
  using ((select public.is_tenant_member(tenant_id))) with check ((select public.is_tenant_member(tenant_id)));

create policy "ship: team reads" on public.shipments for select to authenticated using ((select public.is_tenant_member(tenant_id)));
create policy "ship: client reads own" on public.shipments for select to authenticated
  using (exists (select 1 from public.parcels x where x.shipment_id = shipments.id and (select public.is_my_parcel(x.id))));

create policy "parcel: team reads" on public.parcels for select to authenticated using ((select public.is_tenant_member(tenant_id)));
create policy "parcel: client reads own" on public.parcels for select to authenticated
  using (client_id = (select auth.uid()) or (client_phone <> '' and client_phone = (select public.my_phone())));
create policy "parcel: team creates" on public.parcels for insert to authenticated with check ((select public.is_tenant_member(tenant_id)));
create policy "parcel: team updates" on public.parcels for update to authenticated
  using ((select public.is_tenant_member(tenant_id))) with check ((select public.is_tenant_member(tenant_id)));
create policy "parcel: manager deletes at warehouse" on public.parcels for delete to authenticated
  using ((select public.is_tenant_manager(tenant_id)) and status = 'entrepot');

create policy "notice: team reads" on public.parcel_notices for select to authenticated using ((select public.is_tenant_member(tenant_id)));
create policy "notice: client reads own" on public.parcel_notices for select to authenticated using ((select public.is_my_parcel(parcel_id)));
create policy "notice: team writes" on public.parcel_notices for insert to authenticated with check ((select public.is_tenant_member(tenant_id)));

-- Le client voit le nom/adresse du transitaire de ses colis, même s'il ne l'a pas (encore) rejoint.
create policy "tenant: client of a parcel reads" on public.tenants for select to authenticated
  using (exists (select 1 from public.parcels x where x.tenant_id = tenants.id and (x.client_id = (select auth.uid()) or (x.client_phone <> '' and x.client_phone = (select public.my_phone())))));
create policy "line: client of a parcel reads" on public.lines for select to authenticated
  using (exists (select 1 from public.parcels x where x.line_id = lines.id and (x.client_id = (select auth.uid()) or (x.client_phone <> '' and x.client_phone = (select public.my_phone())))));

-- ========== DROITS ==========
grant select, insert, delete on public.declarations to authenticated;
grant update (parcel_id) on public.declarations to authenticated;
grant select on public.shipments to authenticated;
grant select, insert, delete on public.parcels to authenticated;
grant update (client_id, client_phone, client_name, declaration_id, description, weight_kg, cartons, dims, volume_m3, amount_due, photo_path, mode)
  on public.parcels to authenticated;
grant select, insert on public.parcel_notices to authenticated;
grant all on public.declarations, public.shipments, public.parcels, public.parcel_notices to service_role;

-- ========== PHOTOS DES COLIS (stockage privé) ==========
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('colis', 'colis', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

-- Chemin : <tenant_id>/<parcel_id>.jpg
create or replace function public.can_read_parcel_photo(obj text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.parcels x where x.photo_path = obj
    and (public.is_tenant_member(x.tenant_id) or x.client_id = auth.uid()
         or (x.client_phone <> '' and x.client_phone = (select phone from public.profiles where id = auth.uid()))));
$$;
create or replace function public.is_member_folder(obj text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when (storage.foldername(obj))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then public.is_tenant_member(((storage.foldername(obj))[1])::uuid) else false end;
$$;
revoke execute on function public.can_read_parcel_photo(text), public.is_member_folder(text) from public, anon;
grant execute on function public.can_read_parcel_photo(text), public.is_member_folder(text) to authenticated;

create policy "colis: team uploads" on storage.objects for insert to authenticated
  with check (bucket_id = 'colis' and (select public.is_member_folder(name)));
create policy "colis: team replaces" on storage.objects for update to authenticated
  using (bucket_id = 'colis' and (select public.is_member_folder(name)));
create policy "colis: team or owner reads" on storage.objects for select to authenticated
  using (bucket_id = 'colis' and ((select public.is_member_folder(name)) or (select public.can_read_parcel_photo(name))));
