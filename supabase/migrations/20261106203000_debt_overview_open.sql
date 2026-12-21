-- Debt overview that keeps a blank header blank.
-- Fee lines stored as 0 do not fill a header that has no collected or remaining amount.
-- A year that only has an overdue list does not report collected as 0.
-- The previous function stays in place for the published app.

create or replace function hub_m3_debt_overview_open(p_project text, p_year text)
returns jsonb
language sql
stable
as $$
with scope as (
  select id, unit_code, coalesce(nullif(unit_name, ''), unit_code) as unit_name, fee_month,
         receivable, collected, remaining
  from hub_debts
  where project_id = p_project
    and removed = false
    and prepaid = false
    and (p_year is null or p_year in ('', 'all') or fee_month like p_year || '-%')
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
  where f.fee_name <> ''
  group by f.fee_name
),
heat_rows as (
  select s.fee_month, f.fee_name,
         case when bool_and(s.remaining is null) then null else sum(f.remaining)::float8 end as rem
  from hub_debt_fees f
  join scope s on s.id = f.debt_id
  where f.fee_name <> ''
  group by s.fee_month, f.fee_name
),
apt_month as (
  select unit_code, jsonb_object_agg(fee_month, rem) as months
  from (
    select unit_code, fee_month, sum(remaining)::float8 as rem
    from scope
    group by unit_code, fee_month
  ) m
  group by unit_code
),
apt_fee as (
  select unit_code, jsonb_object_agg(fee_name, rem) filter (where rem is not null) as fees
  from (
    select s.unit_code, f.fee_name,
           case when bool_and(s.remaining is null) then null else sum(f.remaining)::float8 end as rem
    from hub_debt_fees f
    join scope s on s.id = f.debt_id
    where f.fee_name <> ''
    group by s.unit_code, f.fee_name
  ) grouped
  group by unit_code
),
apts as (
  select unit_code,
         max(unit_name) as unit_name,
         sum(receivable)::float8 as rec,
         sum(collected)::float8 as col,
         sum(remaining)::float8 as rem
  from scope
  group by unit_code
),
years as (
  select distinct left(fee_month, 4) as year
  from hub_debts
  where project_id = p_project and removed = false and fee_month ~ '^[0-9]{4}-'
)
select jsonb_build_object(
  'receivable', (select sum(rec) from months),
  'collected', case when (select overdue_only from flags) then null else (select sum(col) from months) end,
  'remaining', (select sum(rem) from months),
  'overdueOnly', (select overdue_only from flags),
  'rowCount', (select coalesce(sum(n), 0) from months),
  'aptCount', (select count(*) from apts),
  'debtors', case
    when (select remaining_known from flags) then (select count(*) from apts where rem > 0)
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
    ) order by rem desc nulls last)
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
  'aptList', coalesce((
    select jsonb_agg(jsonb_build_object(
      'aptKey', a.unit_code,
      'ApartmentCode', a.unit_code,
      'ApartmentName', a.unit_name,
      'receivable', a.rec,
      'collected', case when (select overdue_only from flags) then null else a.col end,
      'remaining', a.rem,
      'rate', case
        when a.col is null or a.rec is null or (select overdue_only from flags) then null
        when a.rec > 0 then a.col / a.rec
        else 0
      end,
      'months', coalesce(am.months, '{}'::jsonb),
      'feeRem', coalesce(af.fees, '{}'::jsonb)
    ) order by a.rem desc nulls last)
    from apts a
    left join apt_month am on am.unit_code = a.unit_code
    left join apt_fee af on af.unit_code = a.unit_code
  ), '[]'::jsonb),
  'years', coalesce((select jsonb_agg(year order by year) from years), '[]'::jsonb)
);
$$;

revoke all on function hub_m3_debt_overview_open(text, text) from public, anon, authenticated;
grant execute on function hub_m3_debt_overview_open(text, text) to service_role;

notify pgrst, 'reload schema';
