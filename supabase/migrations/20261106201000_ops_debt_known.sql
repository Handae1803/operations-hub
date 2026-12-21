-- Keep a fee in the operations report when receivable exists.
-- Collected and remaining follow the debt header: a blank header stays blank,
-- even when a fee line was stored as 0.

create or replace function hub_m3_ops_debt_open(p_project text, p_year text)
returns jsonb
language sql
stable
as $$
  select coalesce(jsonb_agg(to_jsonb(line)), '[]'::jsonb)
  from (
    select
      d.unit_code as "ApartmentCode",
      coalesce(nullif(d.unit_name, ''), d.unit_code) as "ApartmentName",
      substring(d.fee_month, 6, 2) || '/' || substring(d.fee_month, 1, 4) as "FeeMonth",
      '' as "Block",
      fees.payload as "FeesJson"
    from hub_debts d
    join lateral (
      select jsonb_object_agg(
        fee.fee_name,
        jsonb_build_object(
          'group', fee.fee_name,
          'label', fee.fee_name,
          'receivable', fee.receivable,
          'collected', fee.collected,
          'remaining', fee.remaining
        )
      ) as payload
      from (
        select
          f.fee_name,
          sum(f.receivable) as receivable,
          case when d.collected is null then null else sum(f.collected) end as collected,
          case when d.remaining is null then null else sum(f.remaining) end as remaining
        from hub_debt_fees f
        where f.debt_id = d.id
        group by f.fee_name
      ) fee
      where fee.receivable is not null
    ) fees on fees.payload is not null
    where d.removed = false
      and d.prepaid = false
      and d.project_id = p_project
      and d.fee_month like p_year || '-%'
  ) line;
$$;

revoke all on function hub_m3_ops_debt_open(text, text) from public, anon, authenticated;
grant execute on function hub_m3_ops_debt_open(text, text) to service_role;

notify pgrst, 'reload schema';
