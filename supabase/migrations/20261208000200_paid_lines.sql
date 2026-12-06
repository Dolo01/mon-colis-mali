-- Lignes payantes : chaque formule inclut des lignes, chaque ligne en plus coûte 5 000 F / mois (×10 à l'année).
-- Essentiel : 1 ligne incluse · Pro : 3 lignes · Entreprise : sur devis.
create or replace function public.lines_included(p_plan text) returns int
language sql immutable set search_path = '' as $$
  select case p_plan when 'essentiel' then 1 when 'pro' then 3 else null end;
$$;

create or replace function public.sub_price(p_plan text, p_period text, p_lines int) returns numeric
language sql immutable set search_path = '' as $$
  select case when p_plan not in ('essentiel','pro') then null else
    ((case p_plan when 'essentiel' then 15000 else 30000 end)
      + greatest(0, coalesce(p_lines, 0) - public.lines_included(p_plan)) * 5000)
    * case when p_period = 'an' then 10 else 1 end end;
$$;

create or replace function public.tenant_line_count(p_tenant uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.lines l where l.tenant_id = p_tenant;
$$;

create or replace function public.submit_subscription_payment(p_tenant uuid, p_plan text, p_period text, p_method text,
  p_phone text, p_proof_path text, p_ref text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare amt numeric; pid uuid; tname text; ph text; nl int;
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
  nl := public.tenant_line_count(p_tenant);
  amt := public.sub_price(p_plan, p_period, nl);
  insert into public.subscription_payments (tenant_id, plan, period, amount, provider, provider_ref, status, payer_phone, proof_path)
  values (p_tenant, p_plan, p_period, amt, p_method, nullif(trim(coalesce(p_ref, '')), ''), 'en_attente', ph, p_proof_path)
  returning id into pid;
  select name into tname from public.tenants where id = p_tenant;
  insert into public.app_notices (audience, tenant_id, kind, title, body, link)
  values ('superadmin', p_tenant, 'paiement', 'Paiement à valider : ' || coalesce(tname, ''),
          replace(to_char(amt, 'FM999,999,999'), ',', ' ') || ' FCFA · ' || initcap(p_plan) || ' ' || case when p_period = 'an' then '1 an' else '1 mois' end
          || ' · ' || nl || ' ligne' || case when nl > 1 then 's' else '' end
          || ' · ' || case p_method when 'orange_money' then 'Orange Money' when 'moov_money' then 'Moov Money' else 'Wave' end
          || ' depuis le ' || regexp_replace(right(ph, 8), '(..)(..)(..)(..)', '\1 \2 \3 \4'), '/admin/abonnements');
  return pid;
end $$;

revoke execute on function public.tenant_line_count(uuid) from public, anon;
grant execute on function public.lines_included(text), public.sub_price(text, text, int), public.tenant_line_count(uuid) to authenticated;
