-- Chỉ gửi số lượt và điểm đã quét về màn hình quản trị.
create or replace function public.hub_patrol_scan_summary(p_project text, p_date text)
returns table(point_id text, shift text, scan_count bigint)
language sql stable
set search_path = public, pg_temp
as $$
  select s.point_id, s.shift, count(*) as scan_count
  from public.hub_scans s
  where s.project_id = p_project and s.business_date = p_date
  group by s.point_id, s.shift
$$;

revoke all on function public.hub_patrol_scan_summary(text, text) from public, anon, authenticated;
grant execute on function public.hub_patrol_scan_summary(text, text) to service_role;

create index if not exists hub_scans_day_summary_idx
  on public.hub_scans (project_id, business_date, shift, point_id);
