-- Aggregate prepaid balances inside Postgres so the API row limit cannot truncate the total.
create or replace function public.hub_m3_prepaid_total(p_project text, p_year text)
returns double precision
language sql
stable
security invoker
set search_path = pg_catalog, public, pg_temp
as $$
  select case
    when count(*) = 0 or not bool_and(remaining is not null) then null
    else sum(remaining)::double precision
  end
  from public.hub_debts
  where project_id = p_project
    and removed = false
    and prepaid = true
    and (p_year is null or p_year in ('', 'all') or fee_month like p_year || '-%');
$$;

revoke all on function public.hub_m3_prepaid_total(text, text) from public, anon, authenticated;
grant execute on function public.hub_m3_prepaid_total(text, text) to service_role;

notify pgrst, 'reload schema';
