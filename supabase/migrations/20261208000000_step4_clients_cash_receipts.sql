-- Étape 4 : mot de passe oublié (flag), page « Mes clients », caisse du jour, reçu de retrait.

-- ========== MOT DE PASSE PROVISOIRE (clients) ==========
alter table public.profiles add column if not exists must_change_password boolean not null default false;
create or replace function public.password_changed() returns void
language sql security definer set search_path = '' as $$
  update public.profiles set must_change_password = false where id = auth.uid();
$$;
revoke execute on function public.password_changed() from public, anon;
grant execute on function public.password_changed() to authenticated;

-- ========== MES CLIENTS ==========
-- Un client = un numéro : ceux qui ont un compte chez ce transitaire, et ceux qui ont des colis sans compte.
create or replace function public.tenant_clients(p_tenant uuid)
returns table (phone text, name text, client_id uuid, joined timestamptz, total bigint, at_warehouse bigint, en_route bigint,
               to_collect bigint, due numeric, delivered bigint, paid numeric, last_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_tenant_member(p_tenant) then raise exception 'Accès refusé'; end if;
  return query
  with acc as (
    select p.id, p.full_name, p.phone, c.created_at from public.client_tenants c join public.profiles p on p.id = c.client_id where c.tenant_id = p_tenant
  ), pp as (
    select coalesce(pr.phone, x.client_phone) as ph, coalesce(nullif(pr.full_name, ''), x.client_name) as nm, x.status, x.amount_due, x.received_at, x.delivered_at
    from public.parcels x left join public.profiles pr on pr.id = x.client_id
    where x.tenant_id = p_tenant and coalesce(pr.phone, x.client_phone) <> ''
  ), ppl as (select a.phone as ph from acc a union select pp.ph from pp)
  select ppl.ph,
    coalesce(a.full_name, (select max(pp.nm) from pp where pp.ph = ppl.ph), ''),
    a.id, a.created_at,
    (select count(*) from pp where pp.ph = ppl.ph),
    (select count(*) from pp where pp.ph = ppl.ph and pp.status = 'entrepot'),
    (select count(*) from pp where pp.ph = ppl.ph and pp.status = 'en_route'),
    (select count(*) from pp where pp.ph = ppl.ph and pp.status = 'arrive'),
    (select coalesce(sum(pp.amount_due), 0)::numeric from pp where pp.ph = ppl.ph and pp.status = 'arrive'),
    (select count(*) from pp where pp.ph = ppl.ph and pp.status = 'remis'),
    (select coalesce(sum(pp.amount_due), 0)::numeric from pp where pp.ph = ppl.ph and pp.status = 'remis'),
    greatest(a.created_at, (select max(greatest(pp.received_at, pp.delivered_at)) from pp where pp.ph = ppl.ph))
  from ppl left join acc a on a.phone = ppl.ph
  order by 12 desc nulls last;
end $$;

-- ========== CAISSE DU JOUR ==========
create or replace function public.cash_day(p_tenant uuid, p_day date)
returns table (parcel_id uuid, number int, client_name text, client_phone text, amount int, method text, agent text, delivered_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_tenant_member(p_tenant) then raise exception 'Accès refusé'; end if;
  return query
  select x.id, x.number, x.client_name, x.client_phone, coalesce(x.amount_due, 0), coalesce(x.paid_method, 'autre'),
    coalesce(nullif(pr.full_name, ''), 'Agent'), x.delivered_at
  from public.parcels x left join public.profiles pr on pr.id = x.delivered_by
  where x.tenant_id = p_tenant and x.status = 'remis'
    and x.delivered_at >= p_day::timestamptz and x.delivered_at < (p_day + 1)::timestamptz   -- Mali = UTC
  order by x.delivered_at;
end $$;

create table if not exists public.cash_closings (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  day date not null,
  total int not null,
  cash_expected int not null,
  cash_counted int not null check (cash_counted >= 0),
  note text not null default '' check (length(note) <= 300),
  closed_by uuid references public.profiles(id) on delete set null,
  closed_at timestamptz not null default now(),
  unique (tenant_id, day)
);
alter table public.cash_closings enable row level security;
create policy "cash: team reads" on public.cash_closings for select to authenticated using ((select public.is_tenant_member(tenant_id)));
create policy "cash: manager reopens" on public.cash_closings for delete to authenticated using ((select public.is_tenant_manager(tenant_id)));
grant select, delete on public.cash_closings to authenticated;
grant all on public.cash_closings to service_role;

-- Les montants attendus sont calculés ici, pas envoyés par le téléphone.
create or replace function public.close_cash(p_tenant uuid, p_day date, p_counted int, p_note text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare tot int; cash int; cid uuid;
begin
  if not public.is_tenant_member(p_tenant) then raise exception 'Accès refusé'; end if;
  if p_day > current_date then raise exception 'On ne peut pas clôturer un jour à venir'; end if;
  if p_counted is null or p_counted < 0 then raise exception 'Indiquez les espèces comptées'; end if;
  select coalesce(sum(c.amount), 0), coalesce(sum(c.amount) filter (where c.method = 'especes'), 0) into tot, cash
  from public.cash_day(p_tenant, p_day) c;
  insert into public.cash_closings (tenant_id, day, total, cash_expected, cash_counted, note, closed_by)
  values (p_tenant, p_day, tot, cash, p_counted, left(coalesce(p_note, ''), 300), auth.uid())
  returning id into cid;
  return cid;
exception when unique_violation then raise exception 'Cette journée est déjà clôturée';
end $$;

-- ========== REÇU DE RETRAIT ==========
create or replace function public.parcel_receipt(p_parcel uuid)
returns json language plpgsql stable security definer set search_path = '' as $$
declare r json;
begin
  if not exists (select 1 from public.parcels x where x.id = p_parcel
                 and (public.is_tenant_member(x.tenant_id) or public.is_my_parcel(x.id))) then
    raise exception 'Accès refusé';
  end if;
  select json_build_object(
    'number', x.number, 'client_name', x.client_name, 'client_phone', x.client_phone, 'description', x.description,
    'weight_kg', x.weight_kg, 'cartons', x.cartons, 'volume_m3', x.volume_m3, 'mode', x.mode, 'origin', l.origin_country,
    'amount', x.amount_due, 'method', x.paid_method, 'received_at', x.received_at, 'arrived_at', x.arrived_at,
    'delivered_at', x.delivered_at, 'agent', split_part(coalesce(nullif(pr.full_name, ''), 'Agent'), ' ', 1),
    'tenant', t.name, 'address', coalesce(t.pickup_address, ''), 'city', coalesce(t.city, ''), 'whatsapp', coalesce(t.whatsapp, ''), 'logo_url', t.logo_url)
  into r
  from public.parcels x join public.tenants t on t.id = x.tenant_id join public.lines l on l.id = x.line_id
  left join public.profiles pr on pr.id = x.delivered_by
  where x.id = p_parcel and x.status = 'remis';
  if r is null then raise exception 'Ce colis n''a pas encore été remis'; end if;
  return r;
end $$;

revoke execute on function public.tenant_clients(uuid), public.cash_day(uuid, date), public.close_cash(uuid, date, int, text),
  public.parcel_receipt(uuid) from public, anon;
grant execute on function public.tenant_clients(uuid), public.cash_day(uuid, date), public.close_cash(uuid, date, int, text),
  public.parcel_receipt(uuid) to authenticated;
