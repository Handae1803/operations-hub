alter table hub_budgets add column if not exists t1 numeric;
alter table hub_budgets add column if not exists t2 numeric;
alter table hub_budgets add column if not exists t3 numeric;
alter table hub_budgets add column if not exists t4 numeric;
alter table hub_budgets add column if not exists t5 numeric;
alter table hub_budgets add column if not exists t6 numeric;
alter table hub_budgets add column if not exists t7 numeric;
alter table hub_budgets add column if not exists t8 numeric;
alter table hub_budgets add column if not exists t9 numeric;
alter table hub_budgets add column if not exists t10 numeric;
alter table hub_budgets add column if not exists t11 numeric;
alter table hub_budgets add column if not exists t12 numeric;
alter table hub_budgets add column if not exists carry numeric;
alter table hub_budgets add column if not exists budget_type text not null default '';
alter table hub_budgets add column if not exists sheet_project text not null default '';
alter table hub_budgets drop constraint if exists hub_budgets_status_check;
alter table hub_budgets add constraint hub_budgets_status_check check (status in ('draft', 'approved', 'deleted'));

alter table hub_spends add column if not exists code text not null default '';
alter table hub_spends add column if not exists status text not null default 'Pending';
alter table hub_spends add column if not exists sheet_project text not null default '';
alter table hub_spends add column if not exists detail text not null default '';

create or replace function hub_m3_debt_overview(p_project text, p_year text)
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
         sum(f.collected)::float8 as col,
         sum(f.remaining)::float8 as rem
  from hub_debt_fees f
  join scope s on s.id = f.debt_id
  where f.fee_name <> ''
  group by f.fee_name
),
heat_rows as (
  select s.fee_month, f.fee_name, sum(f.remaining)::float8 as rem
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
  select unit_code, jsonb_object_agg(fee_name, rem) as fees
  from (
    select s.unit_code, f.fee_name, sum(f.remaining)::float8 as rem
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
  'collected', (select sum(col) from months),
  'remaining', (select sum(rem) from months),
  'rowCount', (select coalesce(sum(n), 0) from months),
  'aptCount', (select count(*) from apts),
  'debtors', (select count(*) from apts where coalesce(rem, 0) > 0),
  'monthsAsc', coalesce((select jsonb_agg(fee_month order by fee_month) from months), '[]'::jsonb),
  'monthMap', coalesce((
    select jsonb_object_agg(fee_month, jsonb_build_object('rec', rec, 'col', col, 'rem', rem, 'n', n))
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
      select fee_month, jsonb_object_agg(fee_name, coalesce(rem, 0)) as groups
      from heat_rows
      group by fee_month
    ) h
  ), '{}'::jsonb),
  'aptList', coalesce((
    select jsonb_agg(jsonb_build_object(
      'aptKey', a.unit_code,
      'ApartmentCode', a.unit_code,
      'ApartmentName', a.unit_name,
      'receivable', a.rec,
      'collected', a.col,
      'remaining', a.rem,
      'rate', case when a.rec > 0 then a.col / a.rec else 0 end,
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

revoke all on function hub_m3_debt_overview(text, text) from public, anon, authenticated;
grant execute on function hub_m3_debt_overview(text, text) to service_role;

notify pgrst, 'reload schema';
