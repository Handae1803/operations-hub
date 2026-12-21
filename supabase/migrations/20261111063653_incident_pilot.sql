-- Pilot incident reports are a separate record from the short patrol issue.
-- Hub routes use a server-only Supabase key and enforce project permissions before calling these functions.
create table if not exists public.hub_incident_counters (
  project_id text not null references public.projects(id),
  report_year integer not null,
  last_number integer not null check (last_number > 0),
  primary key (project_id, report_year)
);

create table if not exists public.hub_incidents (
  id uuid primary key default gen_random_uuid(),
  project_id text not null references public.projects(id),
  report_no text not null unique,
  report_year integer not null,
  report_number integer not null,
  title text not null,
  category text not null default '',
  severity text not null default 'Cấp 3',
  occurred_at timestamptz,
  location text not null default '',
  summary text not null default '',
  impact text not null default '',
  immediate_action text not null default '',
  linked_issue_id text references public.hub_issues(id) on delete set null,
  status text not null default 'draft' check (status in ('draft','pending','changes_requested','approved')),
  current_version integer not null default 0,
  approved_version integer,
  created_by text not null,
  created_name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by text,
  reviewed_name text,
  review_note text not null default '',
  unique (project_id, report_year, report_number)
);
create index if not exists hub_incidents_scope_idx on public.hub_incidents (project_id, updated_at desc);
create index if not exists hub_incidents_queue_idx on public.hub_incidents (project_id, status, submitted_at desc);

create table if not exists public.hub_incident_versions (
  incident_id uuid not null references public.hub_incidents(id) on delete cascade,
  project_id text not null references public.projects(id),
  version integer not null check (version > 0),
  snapshot jsonb not null,
  submitted_by text not null,
  submitted_name text not null,
  submitted_at timestamptz not null default now(),
  decision text not null default 'pending' check (decision in ('pending','approved','changes_requested')),
  decided_by text,
  decided_name text,
  decided_at timestamptz,
  decision_note text not null default '',
  primary key (incident_id, version)
);
create index if not exists hub_incident_versions_project_idx on public.hub_incident_versions (project_id, incident_id, version desc);

create table if not exists public.hub_incident_events (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.hub_incidents(id) on delete cascade,
  project_id text not null references public.projects(id),
  event text not null,
  version integer,
  actor_id text not null,
  actor_name text not null,
  note text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists hub_incident_events_scope_idx on public.hub_incident_events (project_id, incident_id, created_at desc);

alter table public.hub_incident_counters enable row level security;
alter table public.hub_incidents enable row level security;
alter table public.hub_incident_versions enable row level security;
alter table public.hub_incident_events enable row level security;
revoke all on public.hub_incident_counters, public.hub_incidents, public.hub_incident_versions, public.hub_incident_events from anon, authenticated;
grant select, insert, update on public.hub_incident_counters, public.hub_incidents, public.hub_incident_versions, public.hub_incident_events to service_role;

create or replace function public.hub_incident_create(
  p_project text, p_title text, p_actor text, p_actor_name text,
  p_category text, p_severity text, p_occurred_at timestamptz, p_location text,
  p_summary text, p_impact text, p_immediate_action text, p_linked_issue text
) returns public.hub_incidents
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_year integer := extract(year from now() at time zone 'Asia/Ho_Chi_Minh');
  v_number integer;
  v_row public.hub_incidents;
begin
  if nullif(trim(p_title), '') is null or length(p_title) > 200 then raise exception 'Tiêu đề không hợp lệ'; end if;
  if p_linked_issue is not null and not exists (
    select 1 from public.hub_issues where id = p_linked_issue and project_id = p_project
  ) then raise exception 'Phiếu hiện trường không thuộc dự án'; end if;
  insert into public.hub_incident_counters (project_id, report_year, last_number)
  values (p_project, v_year, 1)
  on conflict (project_id, report_year) do update
    set last_number = public.hub_incident_counters.last_number + 1
  returning last_number into v_number;
  insert into public.hub_incidents (
    project_id, report_no, report_year, report_number, title, category, severity,
    occurred_at, location, summary, impact, immediate_action, linked_issue_id, created_by, created_name
  ) values (
    p_project, 'SC-' || upper(p_project) || '-' || v_year || '-' || lpad(v_number::text, greatest(3, length(v_number::text)), '0'),
    v_year, v_number, trim(p_title), coalesce(p_category,''), p_severity,
    p_occurred_at, coalesce(p_location,''), coalesce(p_summary,''), coalesce(p_impact,''),
    coalesce(p_immediate_action,''), p_linked_issue, p_actor, p_actor_name
  ) returning * into v_row;
  insert into public.hub_incident_events (incident_id, project_id, event, actor_id, actor_name)
  values (v_row.id, p_project, 'created', p_actor, p_actor_name);
  return v_row;
end $$;

create or replace function public.hub_incident_submit(
  p_id uuid, p_project text, p_actor text, p_actor_name text
) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_row public.hub_incidents;
  v_version integer;
begin
  select * into v_row from public.hub_incidents where id = p_id and project_id = p_project for update;
  if not found then raise exception 'Không tìm thấy hồ sơ'; end if;
  if v_row.status not in ('draft','changes_requested') then raise exception 'Hồ sơ không ở trạng thái gửi duyệt'; end if;
  if nullif(trim(v_row.summary), '') is null or v_row.occurred_at is null or nullif(trim(v_row.location), '') is null then
    raise exception 'Cần thời điểm, vị trí và diễn biến trước khi gửi duyệt';
  end if;
  v_version := v_row.current_version + 1;
  insert into public.hub_incident_versions (
    incident_id, project_id, version, snapshot, submitted_by, submitted_name
  ) values (
    v_row.id, p_project, v_version,
    jsonb_build_object('report_no', v_row.report_no, 'title', v_row.title, 'category', v_row.category,
      'severity', v_row.severity, 'occurred_at', v_row.occurred_at, 'location', v_row.location,
      'summary', v_row.summary, 'impact', v_row.impact, 'immediate_action', v_row.immediate_action,
      'linked_issue_id', v_row.linked_issue_id),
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

create or replace function public.hub_incident_review(
  p_id uuid, p_project text, p_actor text, p_actor_name text,
  p_decision text, p_note text default ''
) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_row public.hub_incidents;
  v_status text;
begin
  select * into v_row from public.hub_incidents where id = p_id and project_id = p_project for update;
  if not found then raise exception 'Không tìm thấy hồ sơ'; end if;
  if v_row.status <> 'pending' then raise exception 'Hồ sơ không chờ duyệt'; end if;
  if v_row.created_by = p_actor then raise exception 'Không được tự duyệt hồ sơ của mình'; end if;
  if p_decision not in ('approved','changes_requested') then raise exception 'Quyết định không hợp lệ'; end if;
  if p_decision = 'changes_requested' and nullif(trim(p_note), '') is null then raise exception 'Cần ghi lý do trả lại'; end if;
  v_status := p_decision;
  update public.hub_incident_versions set decision = v_status, decided_by = p_actor,
    decided_name = p_actor_name, decided_at = now(), decision_note = left(coalesce(p_note,''), 2000)
  where incident_id = p_id and version = v_row.current_version and decision = 'pending';
  if not found then raise exception 'Không tìm thấy phiên bản chờ duyệt'; end if;
  update public.hub_incidents set status = v_status, approved_version = case when v_status = 'approved' then current_version else approved_version end,
    reviewed_by = p_actor, reviewed_name = p_actor_name, reviewed_at = now(),
    review_note = left(coalesce(p_note,''), 2000), updated_at = now()
  where id = p_id;
  insert into public.hub_incident_events (incident_id, project_id, event, version, actor_id, actor_name, note)
  values (p_id, p_project, v_status, v_row.current_version, p_actor, p_actor_name, left(coalesce(p_note,''), 2000));
  return v_status;
end $$;

revoke all on function public.hub_incident_create(text,text,text,text,text,text,timestamptz,text,text,text,text,text) from public, anon, authenticated;
revoke all on function public.hub_incident_submit(uuid,text,text,text) from public, anon, authenticated;
revoke all on function public.hub_incident_review(uuid,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.hub_incident_create(text,text,text,text,text,text,timestamptz,text,text,text,text,text) to service_role;
grant execute on function public.hub_incident_submit(uuid,text,text,text) to service_role;
grant execute on function public.hub_incident_review(uuid,text,text,text,text,text) to service_role;
