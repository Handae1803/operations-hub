-- Atomic replace of forecast months: delete listed months then insert rows in one transaction.
create or replace function hub_replace_cashflow_forecast(
  p_project_id text,
  p_months jsonb,
  p_rows jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  item jsonb;
  y int;
  m int;
  inserted int := 0;
begin
  if p_project_id is null or length(trim(p_project_id)) = 0 then
    raise exception 'missing project';
  end if;
  if p_months is null or jsonb_typeof(p_months) <> 'array' or jsonb_array_length(p_months) = 0 then
    raise exception 'missing months';
  end if;

  for item in select value from jsonb_array_elements(p_months)
  loop
    y := (item->>'year')::int;
    m := (item->>'month')::int;
    if y is null or m is null or m < 1 or m > 12 then
      raise exception 'invalid month';
    end if;
    delete from hub_cashflow_forecast
    where project_id = p_project_id and year = y and month = m;
  end loop;

  if p_rows is not null and jsonb_typeof(p_rows) = 'array' and jsonb_array_length(p_rows) > 0 then
    insert into hub_cashflow_forecast (project_id, year, month, code, amount, updated_at, updated_by)
    select
      p_project_id,
      (row->>'year')::int,
      (row->>'month')::int,
      upper(trim(row->>'code')),
      (row->>'amount')::numeric,
      coalesce((row->>'updated_at')::timestamptz, now()),
      coalesce(row->>'updated_by', '')
    from jsonb_array_elements(p_rows) as row
    where coalesce(trim(row->>'code'), '') <> ''
      and (row->>'amount') is not null;
    get diagnostics inserted = row_count;
  end if;

  return jsonb_build_object('ok', true, 'inserted', inserted);
end;
$$;

revoke all on function hub_replace_cashflow_forecast(text, jsonb, jsonb) from public;
grant execute on function hub_replace_cashflow_forecast(text, jsonb, jsonb) to service_role;
