-- Espace super admin : statistiques par transitaire (chiffres seulement, jamais le détail des colis)
-- et enregistrement des paiements d'abonnement reçus hors ligne.

create or replace function public.sa_activity(p_from timestamptz, p_to timestamptz)
returns table (tenant_id uuid, name text, received bigint, stock bigint, en_route bigint, to_hand bigint,
               delivered bigint, collected numeric, to_collect numeric, clients bigint, new_clients bigint,
               open_claims bigint, pending_groups bigint, last_activity timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_superadmin() then raise exception 'Réservé au super administrateur'; end if;
  return query
  select t.id, t.name,
    (select count(*) from public.parcels x where x.tenant_id = t.id and x.received_at >= p_from and x.received_at < p_to),
    (select count(*) from public.parcels x where x.tenant_id = t.id and x.status = 'entrepot'),
    (select count(*) from public.parcels x where x.tenant_id = t.id and x.status = 'en_route'),
    (select count(*) from public.parcels x where x.tenant_id = t.id and x.status = 'arrive'),
    (select count(*) from public.parcels x where x.tenant_id = t.id and x.delivered_at >= p_from and x.delivered_at < p_to),
    (select coalesce(sum(x.amount_due), 0)::numeric from public.parcels x where x.tenant_id = t.id and x.delivered_at >= p_from and x.delivered_at < p_to),
    (select coalesce(sum(x.amount_due), 0)::numeric from public.parcels x where x.tenant_id = t.id and x.status = 'arrive'),
    (select count(*) from public.client_tenants c where c.tenant_id = t.id),
    (select count(*) from public.client_tenants c where c.tenant_id = t.id and c.created_at >= p_from and c.created_at < p_to),
    (select count(*) from public.claims k where k.tenant_id = t.id and k.status <> 'resolue'),
    (select count(*) from public.group_requests g where g.tenant_id = t.id and g.status = 'demande'),
    (select max(v) from (select max(x.received_at) v from public.parcels x where x.tenant_id = t.id
                         union all select max(x.delivered_at) from public.parcels x where x.tenant_id = t.id) z)
  from public.tenants t
  order by t.name;
end $$;

create or replace function public.sa_monthly(p_months int default 6)
returns table (month date, received bigint, delivered bigint, collected numeric, new_clients bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_superadmin() then raise exception 'Réservé au super administrateur'; end if;
  return query
  select m::date,
    (select count(*) from public.parcels x where x.received_at >= m and x.received_at < m + interval '1 month'),
    (select count(*) from public.parcels x where x.delivered_at >= m and x.delivered_at < m + interval '1 month'),
    (select coalesce(sum(x.amount_due), 0)::numeric from public.parcels x where x.delivered_at >= m and x.delivered_at < m + interval '1 month'),
    (select count(*) from public.client_tenants c where c.created_at >= m and c.created_at < m + interval '1 month')
  from generate_series(date_trunc('month', now()) - make_interval(months => greatest(1, least(p_months, 24)) - 1),
                       date_trunc('month', now()), interval '1 month') m
  order by m;
end $$;

-- Paiement reçu (espèces, Orange Money…) : on l'enregistre et l'abonnement est prolongé.
create or replace function public.sa_record_payment(p_tenant uuid, p_plan text, p_period text, p_amount numeric, p_method text, p_ref text default null)
returns date language plpgsql security definer set search_path = '' as $$
declare until date;
begin
  if not public.is_superadmin() then raise exception 'Réservé au super administrateur'; end if;
  if p_plan not in ('essentiel','pro','entreprise') or p_period not in ('mois','an') then raise exception 'Formule invalide'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Montant invalide'; end if;
  if p_method not in ('especes','orange_money','moov_money','wave','virement','autre') then raise exception 'Moyen de paiement invalide'; end if;
  select greatest(coalesce(s.paid_until, current_date), current_date) + case when p_period = 'an' then interval '1 year' else interval '1 month' end
    into until from public.tenant_subscriptions s where s.tenant_id = p_tenant;
  if until is null then raise exception 'Transitaire introuvable'; end if;
  insert into public.subscription_payments (tenant_id, plan, period, amount, provider, provider_ref, status, paid_at)
  values (p_tenant, p_plan, p_period, p_amount, p_method, nullif(trim(coalesce(p_ref, '')), ''), 'paye', now());
  update public.tenant_subscriptions set plan = p_plan, period = p_period, paid_until = until, status = 'actif',
    client_limit = case p_plan when 'essentiel' then 50 when 'pro' then 150 else null end, updated_at = now()
  where tenant_id = p_tenant;
  return until;
end $$;

revoke execute on function public.sa_activity(timestamptz, timestamptz), public.sa_monthly(int),
  public.sa_record_payment(uuid, text, text, numeric, text, text) from public, anon;
grant execute on function public.sa_activity(timestamptz, timestamptz), public.sa_monthly(int),
  public.sa_record_payment(uuid, text, text, numeric, text, text) to authenticated;
