-- Cache the debt overview (KPI + prepaid) per project/year.
-- The aggregation scans every live debt row and its fee rows (~1 s for a 37k-row project);
-- the result only changes when hub_debts or hub_debt_fees change.
--
-- Correctness: any statement on either table bumps one generation counter (statement-level
-- trigger, so bulk imports and the PMS sync pay it once). A cached row is used only when it
-- was computed under the current generation. A write that commits while an overview is being
-- computed bumps the counter, so that result is stored under the old generation and never read.
-- Formulas are unchanged: the cached value is exactly hub_m3_debt_overview_kpi + prepaid.

create table if not exists public.hub_debt_generation (
  id smallint primary key check (id = 1),
  value bigint not null default 0
);
insert into public.hub_debt_generation (id, value) values (1, 0) on conflict (id) do nothing;

create table if not exists public.hub_m3_debt_overview_cache (
  project_id text not null,
  year text not null,
  generation bigint not null,
  payload jsonb not null,
  computed_at timestamptz not null default now(),
  primary key (project_id, year)
);

alter table public.hub_debt_generation enable row level security;
alter table public.hub_m3_debt_overview_cache enable row level security;
revoke all on public.hub_debt_generation, public.hub_m3_debt_overview_cache from public, anon, authenticated;
grant select on public.hub_debt_generation to service_role;
grant select, insert, update, delete on public.hub_m3_debt_overview_cache to service_role;

create or replace function public.hub_bump_debt_generation()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  update public.hub_debt_generation set value = value + 1 where id = 1;
  return null;
end;
$$;
revoke all on function public.hub_bump_debt_generation() from public, anon, authenticated;

drop trigger if exists hub_debts_bump_generation on public.hub_debts;
create trigger hub_debts_bump_generation
  after insert or update or delete or truncate on public.hub_debts
  for each statement execute function public.hub_bump_debt_generation();

drop trigger if exists hub_debt_fees_bump_generation on public.hub_debt_fees;
create trigger hub_debt_fees_bump_generation
  after insert or update or delete or truncate on public.hub_debt_fees
  for each statement execute function public.hub_bump_debt_generation();

create or replace function public.hub_m3_debt_overview_cached(p_project text, p_year text)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_year text := case when p_year is null or p_year in ('', 'all') then 'all' else p_year end;
  v_generation bigint;
  v_payload jsonb;
begin
  select value into v_generation from public.hub_debt_generation where id = 1;
  select payload into v_payload
    from public.hub_m3_debt_overview_cache
    where project_id = p_project and year = v_year and generation = v_generation;
  if v_payload is not null then
    return v_payload || jsonb_build_object('cached', true);
  end if;

  v_payload := public.hub_m3_debt_overview_kpi(p_project, v_year)
    || jsonb_build_object('prepaid', to_jsonb(public.hub_m3_prepaid_total(p_project, v_year)));

  insert into public.hub_m3_debt_overview_cache (project_id, year, generation, payload, computed_at)
  values (p_project, v_year, v_generation, v_payload, now())
  on conflict (project_id, year) do update
    set generation = excluded.generation, payload = excluded.payload, computed_at = excluded.computed_at
    where public.hub_m3_debt_overview_cache.generation <= excluded.generation;

  return v_payload || jsonb_build_object('cached', false);
end;
$$;

revoke all on function public.hub_m3_debt_overview_cached(text, text) from public, anon, authenticated;
grant execute on function public.hub_m3_debt_overview_cached(text, text) to service_role;
notify pgrst, 'reload schema';
