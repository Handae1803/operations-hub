-- One project and one year, aggregated in the database.
-- The operations report needs fee splits, not the raw spreadsheet and not every debt row in the system.

create or replace function hub_m3_ops_debt(p_project text, p_year text)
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
          fee_name,
          sum(receivable) as receivable,
          sum(collected) as collected,
          sum(remaining) as remaining
        from hub_debt_fees
        where debt_id = d.id
        group by fee_name
      ) fee
      where fee.receivable is not null
        and fee.collected is not null
        and fee.remaining is not null
    ) fees on fees.payload is not null
    where d.removed = false
      and d.prepaid = false
      and d.project_id = p_project
      and d.fee_month like p_year || '-%'
  ) line;
$$;

revoke all on function hub_m3_ops_debt(text, text) from public, anon, authenticated;
grant execute on function hub_m3_ops_debt(text, text) to service_role;

notify pgrst, 'reload schema';
