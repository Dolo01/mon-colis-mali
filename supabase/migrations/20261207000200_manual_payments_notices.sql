-- Paiement d'abonnement par dépôt (Orange Money, Moov, Wave) avec capture, validé par le super admin.
-- GeniusPay viendra plus tard. Notifications internes (super admin et transitaires).

-- ========== PAIEMENTS : infos du dépôt ==========
alter table public.subscription_payments
  add column if not exists payer_phone text,
  add column if not exists proof_path text,
  add column if not exists note text not null default '',
  add column if not exists reviewed_by uuid references auth.users(id) on delete set null,
  add column if not exists reviewed_at timestamptz;
create unique index if not exists subpay_one_pending on public.subscription_payments (tenant_id) where status = 'en_attente';

-- ========== NUMÉROS OÙ LES TRANSITAIRES DÉPOSENT ==========
create table if not exists public.platform_pay_settings (
  id int primary key default 1 check (id = 1),
  pay_orange text not null default '',
  pay_moov text not null default '',
  pay_wave text not null default '',
  pay_name text not null default '',
  pay_note text not null default '' check (length(pay_note) <= 500),
  updated_at timestamptz not null default now()
);
insert into public.platform_pay_settings (id) values (1) on conflict (id) do nothing;
alter table public.platform_pay_settings enable row level security;
create policy "paysettings: read" on public.platform_pay_settings for select to authenticated using (true);
create policy "paysettings: superadmin edits" on public.platform_pay_settings for update to authenticated
  using ((select public.is_superadmin())) with check ((select public.is_superadmin()));
grant select on public.platform_pay_settings to authenticated;
grant update (pay_orange, pay_moov, pay_wave, pay_name, pay_note, updated_at) on public.platform_pay_settings to authenticated;
grant all on public.platform_pay_settings to service_role;

-- ========== NOTIFICATIONS ==========
create table if not exists public.app_notices (
  id uuid primary key default gen_random_uuid(),
  audience text not null check (audience in ('superadmin','tenant')),
  tenant_id uuid references public.tenants(id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null default '',
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  check (audience = 'superadmin' or tenant_id is not null)
);
create index if not exists app_notices_idx on public.app_notices (audience, tenant_id, created_at desc);
alter table public.app_notices enable row level security;
create policy "notice: superadmin" on public.app_notices for select to authenticated
  using (audience = 'superadmin' and (select public.is_superadmin()));
create policy "notice: tenant" on public.app_notices for select to authenticated
  using (audience = 'tenant' and (select public.is_tenant_member(tenant_id)));
create policy "notice: superadmin marks read" on public.app_notices for update to authenticated
  using (audience = 'superadmin' and (select public.is_superadmin())) with check (audience = 'superadmin');
create policy "notice: tenant marks read" on public.app_notices for update to authenticated
  using (audience = 'tenant' and (select public.is_tenant_member(tenant_id))) with check (audience = 'tenant');
grant select on public.app_notices to authenticated;
grant update (read_at) on public.app_notices to authenticated;
grant all on public.app_notices to service_role;

-- ========== PREUVES DE DÉPÔT (stockage privé) ==========
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('preuves', 'preuves', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create or replace function public.is_manager_folder(obj text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when (storage.foldername(obj))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then public.is_tenant_manager(((storage.foldername(obj))[1])::uuid) else false end;
$$;
revoke execute on function public.is_manager_folder(text) from public, anon;
grant execute on function public.is_manager_folder(text) to authenticated;

create policy "preuves: manager uploads" on storage.objects for insert to authenticated
  with check (bucket_id = 'preuves' and (select public.is_manager_folder(name)));
create policy "preuves: team or superadmin reads" on storage.objects for select to authenticated
  using (bucket_id = 'preuves' and ((select public.is_member_folder(name)) or (select public.is_superadmin())));

-- ========== LE TRANSITAIRE ENVOIE SON DÉPÔT ==========
create or replace function public.submit_subscription_payment(p_tenant uuid, p_plan text, p_period text, p_method text,
  p_phone text, p_proof_path text, p_ref text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare amt numeric; pid uuid; tname text; ph text;
begin
  if not public.is_tenant_manager(p_tenant) then raise exception 'Seul le gérant peut payer l''abonnement'; end if;
  if p_plan not in ('essentiel','pro') then raise exception 'Pour la formule Entreprise, contactez-nous pour un devis'; end if;
  if p_period not in ('mois','an') then raise exception 'Durée invalide'; end if;
  if p_method not in ('orange_money','moov_money','wave') then raise exception 'Moyen de paiement invalide'; end if;
  ph := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if length(ph) < 8 then raise exception 'Numéro qui a fait le dépôt invalide'; end if;
  if p_proof_path is null or (storage.foldername(p_proof_path))[1] <> p_tenant::text then raise exception 'Ajoutez la capture du dépôt'; end if;
  if exists (select 1 from public.subscription_payments s where s.tenant_id = p_tenant and s.status = 'en_attente') then
    raise exception 'Un paiement est déjà en attente de validation';
  end if;
  amt := case p_plan when 'essentiel' then 15000 else 30000 end * case when p_period = 'an' then 10 else 1 end;
  insert into public.subscription_payments (tenant_id, plan, period, amount, provider, provider_ref, status, payer_phone, proof_path)
  values (p_tenant, p_plan, p_period, amt, p_method, nullif(trim(coalesce(p_ref, '')), ''), 'en_attente', ph, p_proof_path)
  returning id into pid;
  select name into tname from public.tenants where id = p_tenant;
  insert into public.app_notices (audience, tenant_id, kind, title, body, link)
  values ('superadmin', p_tenant, 'paiement', 'Paiement à valider : ' || coalesce(tname, ''),
          replace(to_char(amt, 'FM999,999,999'), ',', ' ') || ' FCFA · ' || initcap(p_plan) || ' ' || case when p_period = 'an' then '1 an' else '1 mois' end
          || ' · ' || case p_method when 'orange_money' then 'Orange Money' when 'moov_money' then 'Moov Money' else 'Wave' end
          || ' depuis le ' || regexp_replace(right(ph, 8), '(..)(..)(..)(..)', '\1 \2 \3 \4'), '/admin/abonnements');
  return pid;
end $$;

-- ========== LE SUPER ADMIN VALIDE OU REFUSE ==========
create or replace function public.sa_validate_payment(p_id uuid, p_ok boolean, p_note text default '')
returns date language plpgsql security definer set search_path = '' as $$
declare pay public.subscription_payments; until date;
begin
  if not public.is_superadmin() then raise exception 'Réservé au super administrateur'; end if;
  select * into pay from public.subscription_payments where id = p_id for update;
  if pay.id is null or pay.status <> 'en_attente' then raise exception 'Ce paiement n''est plus en attente'; end if;
  if p_ok then
    select greatest(coalesce(s.paid_until, current_date), current_date) + case when pay.period = 'an' then interval '1 year' else interval '1 month' end
      into until from public.tenant_subscriptions s where s.tenant_id = pay.tenant_id;
    update public.subscription_payments set status = 'paye', paid_at = now(), reviewed_by = auth.uid(), reviewed_at = now(),
      note = left(coalesce(p_note, ''), 500) where id = p_id;
    update public.tenant_subscriptions set plan = pay.plan, period = pay.period, paid_until = until, status = 'actif',
      client_limit = case pay.plan when 'essentiel' then 50 when 'pro' then 150 else null end, updated_at = now()
    where tenant_id = pay.tenant_id;
    insert into public.app_notices (audience, tenant_id, kind, title, body, link)
    values ('tenant', pay.tenant_id, 'paiement_ok', 'Paiement validé',
            'Votre abonnement est actif jusqu''au ' || to_char(until, 'DD/MM/YYYY') || '. Merci !', 'abonnement');
  else
    if length(trim(coalesce(p_note, ''))) < 3 then raise exception 'Expliquez pourquoi le paiement est refusé'; end if;
    update public.subscription_payments set status = 'echoue', reviewed_by = auth.uid(), reviewed_at = now(),
      note = left(p_note, 500) where id = p_id;
    insert into public.app_notices (audience, tenant_id, kind, title, body, link)
    values ('tenant', pay.tenant_id, 'paiement_refuse', 'Paiement refusé', left(p_note, 500), 'abonnement');
  end if;
  return until;
end $$;

-- ========== RELANCE ==========
create or replace function public.sa_remind(p_tenant uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare until date;
begin
  if not public.is_superadmin() then raise exception 'Réservé au super administrateur'; end if;
  select paid_until into until from public.tenant_subscriptions where tenant_id = p_tenant;
  insert into public.app_notices (audience, tenant_id, kind, title, body, link)
  values ('tenant', p_tenant, 'relance', 'Rappel : abonnement à payer',
          case when until is null then 'Pensez à régler votre abonnement Mon Colis.'
               when until < current_date then 'Votre abonnement a expiré le ' || to_char(until, 'DD/MM/YYYY') || '. Réglez-le pour continuer.'
               else 'Votre abonnement expire le ' || to_char(until, 'DD/MM/YYYY') || '. Pensez à le renouveler.' end,
          'abonnement');
end $$;

-- ========== NOUVEAU COLLÈGUE ENREGISTRÉ ==========
create or replace function public.notice_new_member() returns trigger
language plpgsql security definer set search_path = '' as $$
declare tname text; who text;
begin
  select name into tname from public.tenants where id = new.tenant_id;
  select coalesce(nullif(full_name, ''), phone, '') into who from public.profiles where id = new.user_id;
  insert into public.app_notices (audience, tenant_id, kind, title, body, link)
  values ('superadmin', new.tenant_id, 'membre', 'Nouveau membre chez ' || coalesce(tname, ''),
          coalesce(who, '') || case when new.role = 'gerant' then ' (gérant)' else ' (agent)' end, '/admin');
  return new;
end $$;
drop trigger if exists tenant_members_notice on public.tenant_members;
create trigger tenant_members_notice after insert on public.tenant_members for each row execute function public.notice_new_member();

revoke execute on function public.notice_new_member() from public, anon, authenticated;
revoke execute on function public.submit_subscription_payment(uuid, text, text, text, text, text, text),
  public.sa_validate_payment(uuid, boolean, text), public.sa_remind(uuid) from public, anon;
grant execute on function public.submit_subscription_payment(uuid, text, text, text, text, text, text),
  public.sa_validate_payment(uuid, boolean, text), public.sa_remind(uuid) to authenticated;
