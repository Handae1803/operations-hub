alter table public.hub_incidents
  add column if not exists m01_details jsonb not null default '{}'::jsonb;

alter table public.hub_incidents
  add constraint hub_incidents_m01_details_object check (jsonb_typeof(m01_details) = 'object');

create or replace function public.hub_incident_create_v2(
  p_project text, p_title text, p_actor text, p_actor_name text,
  p_category text, p_severity text, p_occurred_at timestamptz, p_location text,
  p_summary text, p_impact text, p_immediate_action text, p_linked_issue text,
  p_m01_details jsonb
) returns public.hub_incidents
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_row public.hub_incidents;
begin
  if jsonb_typeof(p_m01_details) <> 'object' then raise exception 'Nội dung Mẫu 01 không hợp lệ'; end if;
  v_row := public.hub_incident_create(p_project, p_title, p_actor, p_actor_name,
    p_category, p_severity, p_occurred_at, p_location, p_summary, p_impact,
    p_immediate_action, p_linked_issue);
  update public.hub_incidents set m01_details = p_m01_details where id = v_row.id returning * into v_row;
  return v_row;
end $$;

revoke all on function public.hub_incident_create_v2(text,text,text,text,text,text,timestamptz,text,text,text,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.hub_incident_create_v2(text,text,text,text,text,text,timestamptz,text,text,text,text,text,jsonb) to service_role;

create or replace function public.hub_incident_submit(
  p_id uuid, p_project text, p_actor text, p_actor_name text
) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_row public.hub_incidents;
  v_version integer;
  v_details jsonb;
begin
  select * into v_row from public.hub_incidents where id = p_id and project_id = p_project for update;
  if not found then raise exception 'Không tìm thấy hồ sơ'; end if;
  if v_row.status not in ('draft','changes_requested') then raise exception 'Hồ sơ không ở trạng thái gửi duyệt'; end if;
  if nullif(trim(v_row.summary), '') is null or v_row.occurred_at is null or nullif(trim(v_row.location), '') is null or nullif(trim(v_row.category), '') is null then
    raise exception 'Cần nhóm, thời điểm, vị trí và diễn biến trước khi gửi duyệt';
  end if;
  v_details := v_row.m01_details;
  if coalesce(v_details->>'recipient','') not in ('Ban Quản trị','Chủ đầu tư','Ban Quản trị và Chủ đầu tư')
    or nullif(trim(coalesce(v_details->>'detectedAt','')), '') is null
    or nullif(trim(coalesce(v_details->>'relatedObjects','')), '') is null
    or coalesce(v_details->>'injury','') not in ('Có','Không')
    or nullif(trim(coalesce(v_details->>'cause','')), '') is null
    or nullif(trim(coalesce(v_details->>'preparerTitle','')), '') is null
    or nullif(trim(coalesce(v_details->>'managerName','')), '') is null then
    raise exception 'Cần hoàn thành các ô bắt buộc của Mẫu 01 trước khi gửi duyệt';
  end if;
  v_version := v_row.current_version + 1;
  insert into public.hub_incident_versions (
    incident_id, project_id, version, snapshot, submitted_by, submitted_name
  ) values (
    v_row.id, p_project, v_version,
    jsonb_build_object('report_no', v_row.report_no, 'title', v_row.title, 'category', v_row.category,
      'severity', v_row.severity, 'occurred_at', v_row.occurred_at, 'location', v_row.location,
      'summary', v_row.summary, 'impact', v_row.impact, 'immediate_action', v_row.immediate_action,
      'linked_issue_id', v_row.linked_issue_id, 'm01_details', v_details),
    p_actor, p_actor_name
  );
  update public.hub_incidents set status = 'pending', current_version = v_version,
    submitted_at = now(), reviewed_at = null, reviewed_by = null, reviewed_name = null,
    review_note = '', updated_at = now()
  where id = p_id;
  insert into public.hub_incident_events (incident_id, project_id, event, version, actor_id, actor_name)
  values (p_id, p_project, 'submitted', v_version, p_actor, p_actor_name);
  return v_version;
end $$;
