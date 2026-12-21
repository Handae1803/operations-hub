create table if not exists public.hub_patrol_snapshots (
  project_id text not null references public.projects (id),
  business_date text not null,
  shift text not null,
  shift_name text not null,
  points jsonb not null default '[]'::jsonb,
  routes jsonb not null default '[]'::jsonb,
  covered_point_ids jsonb not null default '[]'::jsonb,
  scan_count integer not null default 0,
  closed_at timestamptz not null default now(),
  closed_by text not null,
  closed_name text not null,
  primary key (project_id, business_date, shift)
);

alter table public.hub_patrol_snapshots enable row level security;
revoke all on public.hub_patrol_snapshots from anon, authenticated;

create or replace function public.hub_close_patrol_shift(
  p_project text, p_date text, p_shift text, p_actor text, p_actor_name text
) returns boolean
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_points jsonb;
  v_routes jsonb;
  v_covered jsonb;
  v_scan_count integer;
  v_inserted integer;
  v_shift_name text;
begin
  if p_date !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
     or to_char(to_date(p_date, 'YYYY-MM-DD'), 'YYYY-MM-DD') <> p_date
     or p_date > (now() at time zone 'Asia/Ho_Chi_Minh')::date::text then
    raise exception 'INVALID_PATROL_DATE';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_project || '|' || p_date || '|' || p_shift, 0));
  if exists (
    select 1 from public.hub_patrol_snapshots
    where project_id = p_project and business_date = p_date and shift = p_shift
  ) then
    return false;
  end if;

  select name into v_shift_name from public.hub_shifts
  where project_id = p_project and code = p_shift;
  if v_shift_name is null then
    raise exception 'INVALID_PATROL_SHIFT';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'code', p.code, 'name', p.name,
    'zone', p.zone, 'floor', p.floor, 'active', true
  ) order by p.code, p.id), '[]'::jsonb)
  into v_points
  from public.hub_points p
  where p.project_id = p_project and p.active;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'name', r.name,
    'pointIds', (
      select coalesce(jsonb_agg(rp.point_id order by rp.position, rp.point_id), '[]'::jsonb)
      from public.hub_route_points rp
      where rp.route_id = r.id
    )
  ) order by r.name, r.id), '[]'::jsonb)
  into v_routes
  from public.hub_routes r
  where r.project_id = p_project;

  select coalesce(jsonb_agg(x.point_id order by x.point_id), '[]'::jsonb)
  into v_covered
  from (
    select distinct point_id
    from public.hub_scans
    where project_id = p_project and business_date = p_date and shift = p_shift
  ) x;

  select count(*) into v_scan_count
  from public.hub_scans
  where project_id = p_project and business_date = p_date and shift = p_shift;

  insert into public.hub_patrol_snapshots (
    project_id, business_date, shift, shift_name, points, routes,
    covered_point_ids, scan_count, closed_by, closed_name
  ) values (
    p_project, p_date, p_shift, v_shift_name, v_points, v_routes,
    v_covered, v_scan_count, p_actor, p_actor_name
  ) on conflict do nothing;
  get diagnostics v_inserted = row_count;
  return v_inserted = 1;
end;
$$;

revoke all on function public.hub_close_patrol_shift(text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.hub_close_patrol_shift(text, text, text, text, text) to service_role;

create or replace function public.hub_reject_closed_patrol_scan()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.project_id || '|' || new.business_date || '|' || new.shift, 0));
  if exists (
    select 1 from public.hub_patrol_snapshots
    where project_id = new.project_id
      and business_date = new.business_date
      and shift = new.shift
  ) then
    raise exception 'PATROL_SHIFT_CLOSED';
  end if;
  return new;
end;
$$;

drop trigger if exists hub_scans_closed_guard on public.hub_scans;
create trigger hub_scans_closed_guard
  before insert on public.hub_scans
  for each row execute function public.hub_reject_closed_patrol_scan();
