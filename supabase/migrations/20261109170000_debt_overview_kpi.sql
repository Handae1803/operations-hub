-- First paint of the debt screen. The previous overview function stays in place
-- because the published web still calls it and expects aptList.
-- This function returns the same totals, month map, fee list and aging,
-- without one JSON object per apartment.

create or replace function hub_m3_debt_overview_kpi(p_project text, p_year text)
returns jsonb
language sql
stable
as $$
with scope as (
  select id, unit_code, fee_month, receivable, collected, remaining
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

create or replace function hub_m3_debt_units(p_project text, p_year text)
returns jsonb
language sql
stable
as $$
with scope as (
  select id, unit_code, coalesce(nullif(unit_name, ''), unit_code) as unit_name,
         fee_month, receivable, collected, remaining
  from hub_debts
  where project_id = p_project
    and removed = false
    and prepaid = false
    and (p_year is null or p_year in ('', 'all') or fee_month like p_year || '-%')
),
flags as (
  select coalesce(bool_and(receivable is null), false) and count(*) > 0 as overdue_only
  from scope
),
month_rem as (
  select unit_code, fee_month, sum(remaining)::float8 as rem
  from scope
  group by unit_code, fee_month
),
unit_months as (
  select unit_code,
         count(*) filter (where rem > 0)::int as debt_month_count,
         min(fee_month) filter (where rem > 0) as oldest,
         max(fee_month) filter (where rem > 0) as newest
  from month_rem
  group by unit_code
),
tail_months as (
  select fee_month
  from (
    select distinct fee_month from scope
  ) months
  order by fee_month desc
  limit 3
),
tails as (
  select unit_code, jsonb_agg(coalesce(rem, 0) order by fee_month) as series
  from (
    select u.unit_code, t.fee_month, m.rem
    from (select distinct unit_code from scope) u
    cross join tail_months t
    left join month_rem m on m.unit_code = u.unit_code and m.fee_month = t.fee_month
  ) pairs
  group by unit_code
),
owed as (
  select unit_code, count(*)::int as owed
  from (
    select s.unit_code, f.fee_name, sum(f.remaining) as rem
    from hub_debt_fees f
    join scope s on s.id = f.debt_id
    where f.fee_name <> ''
    group by s.unit_code, f.fee_name
  ) fees
  where rem > 0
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
)
select coalesce(jsonb_agg(jsonb_build_object(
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
  'hotSeries', coalesce(t.series, '[]'::jsonb),
  'debtMonthCount', coalesce(m.debt_month_count, 0),
  'debtAgeSpan', case
    when m.oldest is null then 0
    else (substring(m.newest, 1, 4)::int - substring(m.oldest, 1, 4)::int) * 12
      + substring(m.newest, 6, 2)::int - substring(m.oldest, 6, 2)::int + 1
  end,
  'owedFeeCount', coalesce(o.owed, 0)
) order by a.rem desc nulls last), '[]'::jsonb)
from apts a
left join unit_months m on m.unit_code = a.unit_code
left join tails t on t.unit_code = a.unit_code
left join owed o on o.unit_code = a.unit_code;
$$;

create or replace function hub_m3_debt_unit(p_project text, p_year text, p_unit text)
returns jsonb
language sql
stable
as $$
with scope as (
  select id, fee_month
  from hub_debts
  where project_id = p_project
    and unit_code = p_unit
    and removed = false
    and prepaid = false
    and (p_year is null or p_year in ('', 'all') or fee_month like p_year || '-%')
),
fees as (
  select f.fee_name, s.fee_month,
         sum(f.receivable)::float8 as rec,
         sum(f.collected)::float8 as col,
         sum(f.remaining)::float8 as rem
  from hub_debt_fees f
  join scope s on s.id = f.debt_id
  where f.fee_name <> ''
  group by f.fee_name, s.fee_month
)
select jsonb_build_object(
  'feeMonthRem', coalesce((
    select jsonb_object_agg(fee_name, months)
    from (
      select fee_name, jsonb_object_agg(fee_month, rem) as months
      from fees
      group by fee_name
    ) grouped
  ), '{}'::jsonb),
  'feeRem', coalesce((
    select jsonb_object_agg(fee_name, rem)
    from (
      select fee_name, sum(rem)::float8 as rem
      from fees
      group by fee_name
    ) totals
  ), '{}'::jsonb),
  'owedFees', coalesce((
    select jsonb_agg(jsonb_build_object(
      'group', fee_name, 'label', fee_name,
      'receivable', rec, 'collected', col, 'remaining', rem
    ) order by rem desc nulls last)
    from (
      select fee_name,
             sum(rec)::float8 as rec,
             sum(col)::float8 as col,
             sum(rem)::float8 as rem
      from fees
      group by fee_name
    ) totals
    where rem > 0
  ), '[]'::jsonb)
);
$$;

revoke all on function hub_m3_debt_overview_kpi(text, text) from public, anon, authenticated;
revoke all on function hub_m3_debt_units(text, text) from public, anon, authenticated;
revoke all on function hub_m3_debt_unit(text, text, text) from public, anon, authenticated;
grant execute on function hub_m3_debt_overview_kpi(text, text) to service_role;
grant execute on function hub_m3_debt_units(text, text) to service_role;
grant execute on function hub_m3_debt_unit(text, text, text) to service_role;

notify pgrst, 'reload schema';
