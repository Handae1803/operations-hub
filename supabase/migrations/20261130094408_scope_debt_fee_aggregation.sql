-- Restrict fee aggregation before joining debt scope. Formulas and grants are unchanged.
-- Verified project/month ownership must match the parent debt before deployment.

create or replace function hub_m3_debt_overview_kpi(p_project text, p_year text)
returns jsonb
language sql
stable
security invoker
set search_path = pg_catalog, public, pg_temp
as $$
with scope as (
  select id, unit_code, fee_month, receivable, collected, remaining
  from hub_debts
  where project_id = p_project
    and removed = false
    and prepaid = false
    and (p_year is null or p_year in ('', 'all') or (fee_month >= p_year || '-' and fee_month < p_year || '.'))
),
flags as (
  select
    coalesce(bool_and(receivable is null), false) and count(*) > 0 as overdue_only,
    coalesce(bool_and(remaining is not null), false) as remaining_known
  from scope
),
months as (
  select fee_month,
         sum(receivable)::float8 as rec,
         sum(collected)::float8 as col,
         sum(remaining)::float8 as rem,
         count(*)::int as n
  from scope
  group by fee_month
),
fees as (
  select f.fee_name,
         sum(f.receivable)::float8 as rec,
         case
           when bool_and(s.collected is null) or bool_and(s.receivable is null) then null
           else sum(f.collected)::float8
         end as col,
         case when bool_and(s.remaining is null) then null else sum(f.remaining)::float8 end as rem
  from hub_debt_fees f
  join scope s on s.id = f.debt_id
  where f.project_id = p_project
    and (p_year is null or p_year in ('', 'all') or (f.fee_month >= p_year || '-' and f.fee_month < p_year || '.'))
    and f.fee_name <> ''
  group by f.fee_name
),
heat_rows as (
  select s.fee_month, f.fee_name,
         case when bool_and(s.remaining is null) then null else sum(f.remaining)::float8 end as rem
  from hub_debt_fees f
  join scope s on s.id = f.debt_id
  where f.project_id = p_project
    and (p_year is null or p_year in ('', 'all') or (f.fee_month >= p_year || '-' and f.fee_month < p_year || '.'))
    and f.fee_name <> ''
  group by s.fee_month, f.fee_name
),
unit_span as (
  select
    sum(remaining)::float8 as rem,
    case
      when min(fee_month) filter (where remaining > 0) is null then 0
      else (
        substring(max(fee_month) filter (where remaining > 0), 1, 4)::int
        - substring(min(fee_month) filter (where remaining > 0), 1, 4)::int
      ) * 12
      + substring(max(fee_month) filter (where remaining > 0), 6, 2)::int
      - substring(min(fee_month) filter (where remaining > 0), 6, 2)::int
      + 1
    end as span
  from scope
  group by unit_code
),
years as (
  select distinct left(fee_month, 4) as year
  from hub_debts
  where project_id = p_project and removed = false and fee_month ~ '^[0-9]{4}-'
)
select jsonb_build_object(
  'kpi', true,
  'receivable', (select sum(rec) from months),
  'collected', case when (select overdue_only from flags) then null else (select sum(col) from months) end,
  'remaining', (select sum(rem) from months),
  'overdueOnly', (select overdue_only from flags),
  'rowCount', (select coalesce(sum(n), 0) from months),
  'aptCount', (select count(*) from unit_span),
  'debtors', case
    when (select remaining_known from flags) then (select count(*) from unit_span where rem > 0)
    else null
  end,
  'monthsAsc', coalesce((select jsonb_agg(fee_month order by fee_month) from months), '[]'::jsonb),
  'monthMap', coalesce((
    select jsonb_object_agg(fee_month, jsonb_build_object(
      'rec', rec,
      'col', case when (select overdue_only from flags) then null else col end,
      'rem', rem,
      'n', n
    ))
    from months
  ), '{}'::jsonb),
  'feeList', coalesce((
    select jsonb_agg(jsonb_build_object(
      'group', fee_name, 'label', fee_name,
      'receivable', rec, 'collected', col, 'remaining', rem
    ) order by rem desc nulls last, fee_name)
    from fees
  ), '[]'::jsonb),
  'heat', coalesce((
    select jsonb_object_agg(fee_month, groups)
    from (
      select fee_month, jsonb_object_agg(fee_name, rem) as groups
      from heat_rows
      where rem is not null
      group by fee_month
    ) h
  ), '{}'::jsonb),
  'aging', jsonb_build_array(
    jsonb_build_object(
      'key', 'm1', 'label', '1–3 tháng',
      'count', (select count(*) from unit_span where rem > 0 and span >= 1 and span <= 3),
      'remaining', coalesce((select sum(rem) from unit_span where rem > 0 and span >= 1 and span <= 3), 0)
    ),
    jsonb_build_object(
      'key', 'm2_3', 'label', '4–6 tháng',
      'count', (select count(*) from unit_span where rem > 0 and span >= 1 and span <= 6 and span > 3),
      'remaining', coalesce((select sum(rem) from unit_span where rem > 0 and span >= 1 and span <= 6 and span > 3), 0)
    ),
    jsonb_build_object(
      'key', 'm4', 'label', 'trên 6 tháng',
      'count', (select count(*) from unit_span where rem > 0 and span > 6),
      'remaining', coalesce((select sum(rem) from unit_span where rem > 0 and span > 6), 0)
    )
  ),
  'years', coalesce((select jsonb_agg(year order by year) from years), '[]'::jsonb)
);
$$;

revoke all on function public.hub_m3_debt_overview_kpi(text, text) from public, anon, authenticated;
grant execute on function public.hub_m3_debt_overview_kpi(text, text) to service_role;
notify pgrst, 'reload schema';
