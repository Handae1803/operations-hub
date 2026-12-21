-- Tuần tra: chống quét giả, giờ ca do máy chủ tính, cảnh báo vòng thiếu,
-- báo sự cố ngay tại điểm và tự chốt ca.

-- 1. Vị trí đã lưu của từng điểm (quản trị đứng tại điểm và bấm "Lưu vị trí hiện tại").
alter table public.hub_points
  add column if not exists lat double precision,
  add column if not exists lng double precision,
  add column if not exists radius_m integer not null default 50,
  add column if not exists located_at timestamptz,
  add column if not exists located_name text not null default '';

do $$ begin
  alter table public.hub_points add constraint hub_points_location_check
    check ((lat is null and lng is null) or (lat between -90 and 90 and lng between -180 and 180));
exception when duplicate_object then null;
end $$;
do $$ begin
  alter table public.hub_points add constraint hub_points_radius_check check (radius_m between 10 and 1000);
exception when duplicate_object then null;
end $$;

-- 2. Độ dài một vòng tuần tra trong ca. Để trống = ca này không theo vòng, không cảnh báo vòng thiếu điểm.
alter table public.hub_shifts
  add column if not exists round_minutes integer;
do $$ begin
  alter table public.hub_shifts add constraint hub_shifts_round_minutes_check
    check (round_minutes is null or round_minutes between 15 and 1440);
exception when duplicate_object then null;
end $$;

-- 3. Lượt quét: giờ quét trên máy, GPS, khoảng cách tới điểm và cờ cảnh báo.
alter table public.hub_scans
  add column if not exists scanned_at timestamptz,
  add column if not exists lat double precision,
  add column if not exists lng double precision,
  add column if not exists accuracy_m real,
  add column if not exists distance_m real,
  add column if not exists flags text[] not null default '{}';

update public.hub_scans set scanned_at = created_at where scanned_at is null;
alter table public.hub_scans alter column scanned_at set default now();
alter table public.hub_scans alter column scanned_at set not null;

-- Lượt "hợp lệ" mới được tính vào độ phủ: không xa điểm, không ngoài ca, giờ máy không sai.
alter table public.hub_scans
  add column if not exists valid boolean
  generated always as (not (flags && array['far', 'out_of_shift', 'time_skew']::text[])) stored;

-- Kiểm tra quét trùng liên tiếp và tính vòng tuần tra theo giờ quét.
create index if not exists hub_scans_owner_point_time_idx
  on public.hub_scans (project_id, created_by, point_id, scanned_at desc);
create index if not exists hub_scans_round_idx
  on public.hub_scans (project_id, business_date, shift, point_id, scanned_at) where valid;

-- 4. Phiếu hiện trường gắn với điểm, lượt quét, mức độ và ảnh.
alter table public.hub_issues
  add column if not exists point_id text references public.hub_points (id),
  add column if not exists scan_submission_id text not null default '',
  add column if not exists severity text not null default '',
  add column if not exists photo_key text;
do $$ begin
  alter table public.hub_issues add constraint hub_issues_severity_check
    check (severity in ('', 'thap', 'trung-binh', 'cao', 'khan'));
exception when duplicate_object then null;
end $$;
do $$ begin
  alter table public.hub_issues add constraint hub_issues_photo_key_check
    check (photo_key is null or photo_key ~ '^[a-z0-9-]+/[0-9a-f-]{36}\.(jpg|png|webp)$');
exception when duplicate_object then null;
end $$;

-- 5. Cảnh báo cho quản lý: vòng tuần tra thiếu điểm, sự cố mức cao.
create table if not exists public.hub_patrol_alerts (
  id uuid primary key default gen_random_uuid(),
  project_id text not null references public.projects (id),
  kind text not null check (kind in ('missed_round', 'issue')),
  ref_id text not null,
  business_date text not null default '',
  shift text not null default '',
  title text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  seen_at timestamptz,
  seen_by text,
  seen_name text not null default '',
  unique (project_id, kind, ref_id)
);
create index if not exists hub_patrol_alerts_open_idx
  on public.hub_patrol_alerts (project_id, created_at desc) where seen_at is null;
alter table public.hub_patrol_alerts enable row level security;
revoke all on public.hub_patrol_alerts from anon, authenticated;

-- 6. Khung giờ của một ca trong một ngày nghiệp vụ (giờ Việt Nam). Ca qua nửa đêm kết thúc hôm sau.
create or replace function public.hub_patrol_shift_window(
  p_date text, p_start text, p_end text,
  out window_start timestamptz, out window_end timestamptz
)
language plpgsql stable
set search_path = public, pg_temp
as $$
begin
  if coalesce(p_start, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
     or coalesce(p_end, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
     or p_date !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    return;
  end if;
  window_start := (p_date || ' ' || p_start)::timestamp at time zone 'Asia/Ho_Chi_Minh';
  window_end := (p_date || ' ' || p_end)::timestamp at time zone 'Asia/Ho_Chi_Minh';
  if window_end <= window_start then
    window_end := window_end + interval '1 day';
  end if;
end;
$$;
revoke all on function public.hub_patrol_shift_window(text, text, text) from public, anon, authenticated;
grant execute on function public.hub_patrol_shift_window(text, text, text) to service_role;

-- 7. Chốt ca: chỉ sau giờ kết thúc ca (nếu ca có giờ); chỉ tính lượt hợp lệ là đã phủ.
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
  v_start text;
  v_end text;
  v_window_end timestamptz;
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

  select name, start_label, end_label into v_shift_name, v_start, v_end
  from public.hub_shifts
  where project_id = p_project and code = p_shift;
  if v_shift_name is null then
    raise exception 'INVALID_PATROL_SHIFT';
  end if;

  select w.window_end into v_window_end from public.hub_patrol_shift_window(p_date, v_start, v_end) w;
  if v_window_end is not null and now() < v_window_end then
    raise exception 'PATROL_SHIFT_NOT_ENDED';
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
    where project_id = p_project and business_date = p_date and shift = p_shift and valid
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

-- 8. Số liệu ngày cho màn hình quản trị: thêm số lượt hợp lệ.
drop function if exists public.hub_patrol_scan_summary(text, text);
create function public.hub_patrol_scan_summary(p_project text, p_date text)
returns table(point_id text, shift text, scan_count bigint, valid_count bigint)
language sql stable
set search_path = public, pg_temp
as $$
  select s.point_id, s.shift, count(*) as scan_count, count(*) filter (where s.valid) as valid_count
  from public.hub_scans s
  where s.project_id = p_project and s.business_date = p_date
  group by s.point_id, s.shift
$$;
revoke all on function public.hub_patrol_scan_summary(text, text) from public, anon, authenticated;
grant execute on function public.hub_patrol_scan_summary(text, text) to service_role;

-- 9. Nhịp kiểm tra định kỳ: tạo cảnh báo vòng thiếu điểm và tự chốt ca.
--    Chỉ ca có đặt giờ và độ dài vòng. Vòng kết thúc quá 15 phút mà còn điểm chưa có lượt hợp lệ thì cảnh báo.
--    Chỉ xét vòng kết thúc trong 6 giờ gần nhất để không dồn cảnh báo cũ.
--    Ca có giờ: tự chốt sau giờ kết thúc 2 giờ. Ca chưa có giờ: tự chốt ngày hôm kia.
create or replace function public.hub_patrol_tick(p_project text default null)
returns integer
language plpgsql
set search_path = public, pg_temp
as $$
declare
  r record;
  v_now timestamptz := now();
  v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  d date;
  ws timestamptz;
  we timestamptz;
  rs timestamptz;
  re timestamptz;
  step interval;
  v_expected integer;
  v_missing text[];
  v_rows integer;
  n integer := 0;
begin
  for r in
    select s.project_id, s.code, s.name, s.start_label, s.end_label, s.round_minutes
    from public.hub_shifts s
    where p_project is null or s.project_id = p_project
  loop
    select count(*) into v_expected from public.hub_points p where p.project_id = r.project_id and p.active;
    foreach d in array array[v_today - 1, v_today] loop
      select w.window_start, w.window_end into ws, we
      from public.hub_patrol_shift_window(d::text, r.start_label, r.end_label) w;
      if ws is null then
        continue;
      end if;
      if v_now > we + interval '2 hours' then
        perform public.hub_close_patrol_shift(r.project_id, d::text, r.code, 'system', 'Tự động chốt');
      end if;
      if v_expected = 0 or coalesce(r.round_minutes, 0) = 0 then
        continue;
      end if;
      step := make_interval(mins => r.round_minutes);
      rs := ws;
      while rs < we loop
        re := least(rs + step, we);
        exit when v_now < re + interval '15 minutes';
        if v_now - re <= interval '6 hours' then
          v_missing := array(
            select p.code from public.hub_points p
            where p.project_id = r.project_id and p.active
              and not exists (
                select 1 from public.hub_scans s
                where s.project_id = r.project_id and s.business_date = d::text and s.shift = r.code
                  and s.point_id = p.id and s.valid and s.scanned_at >= rs and s.scanned_at < re
              )
            order by p.code
          );
          if cardinality(v_missing) > 0 then
            insert into public.hub_patrol_alerts (project_id, kind, ref_id, business_date, shift, title, detail)
            values (
              r.project_id, 'missed_round',
              d::text || '|' || r.code || '|' || to_char(rs at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI"Z"'),
              d::text, r.code,
              format('%s: thiếu %s/%s điểm (%s–%s)', r.name, cardinality(v_missing), v_expected,
                to_char(rs at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI'), to_char(re at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI')),
              jsonb_build_object('roundStart', rs, 'roundEnd', re, 'missing', to_jsonb(v_missing[1:50]),
                'missingCount', cardinality(v_missing), 'expectedCount', v_expected)
            ) on conflict do nothing;
            get diagnostics v_rows = row_count;
            n := n + v_rows;
          end if;
        end if;
        rs := re;
      end loop;
    end loop;
  end loop;

  for r in
    select distinct s.project_id, s.shift
    from public.hub_scans s
    join public.hub_shifts h on h.project_id = s.project_id and h.code = s.shift
    where s.business_date = (v_today - 2)::text
      and (p_project is null or s.project_id = p_project)
      and (select w.window_start from public.hub_patrol_shift_window(s.business_date, h.start_label, h.end_label) w) is null
      and not exists (
        select 1 from public.hub_patrol_snapshots x
        where x.project_id = s.project_id and x.business_date = s.business_date and x.shift = s.shift
      )
  loop
    perform public.hub_close_patrol_shift(r.project_id, (v_today - 2)::text, r.shift, 'system', 'Tự động chốt');
  end loop;
  return n;
end;
$$;
revoke all on function public.hub_patrol_tick(text) from public, anon, authenticated;
grant execute on function public.hub_patrol_tick(text) to service_role;
