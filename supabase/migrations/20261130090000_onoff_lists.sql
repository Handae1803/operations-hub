-- Danh mục Lịch ON/OFF theo dự án, có phiên bản và quy trình duyệt (Memo 5.1.1–5.1.3).
-- Bảng cấu hình nháp của bản thử nghiệm (hub_onoff_configs) được giữ nguyên, không còn dùng.
create table if not exists public.hub_onoff_lists (
  id uuid primary key default gen_random_uuid(),
  project_id text not null references public.projects (id),
  version integer not null check (version > 0),
  standard_version text not null,
  standard_hash text not null,
  status text not null check (status in ('draft', 'submitted', 'returned', 'approved', 'superseded')),
  data jsonb not null,
  analysis jsonb,
  needs_site boolean not null default false,
  needs_division boolean not null default false,
  created_at timestamptz not null default now(),
  created_by text not null,
  created_name text not null,
  updated_at timestamptz not null default now(),
  updated_by text not null,
  updated_name text not null,
  submitted_at timestamptz, submitted_by text, submitted_name text,
  site_approved_at timestamptz, site_approved_by text, site_approved_name text,
  dept_approved_at timestamptz, dept_approved_by text, dept_approved_name text,
  division_approved_at timestamptz, division_approved_by text, division_approved_name text,
  returned_at timestamptz, returned_by text, returned_name text, returned_reason text,
  effective_from date,
  timer_confirmed_at timestamptz, timer_confirmed_by text, timer_confirmed_name text, timer_note text,
  unique (project_id, version)
);
-- Mỗi dự án chỉ có một bản đang soạn hoặc đang chờ duyệt.
create unique index if not exists hub_onoff_lists_one_open on public.hub_onoff_lists (project_id) where status in ('draft', 'submitted', 'returned');
create index if not exists hub_onoff_lists_project_version on public.hub_onoff_lists (project_id, version desc);

create table if not exists public.hub_onoff_list_events (
  id bigint generated always as identity primary key,
  list_id uuid not null references public.hub_onoff_lists (id) on delete cascade,
  project_id text not null,
  action text not null,
  actor_id text not null,
  actor_name text not null,
  note text not null default '',
  at timestamptz not null default now()
);
create index if not exists hub_onoff_list_events_list on public.hub_onoff_list_events (list_id, at);

alter table public.hub_onoff_lists enable row level security;
alter table public.hub_onoff_list_events enable row level security;
revoke all on public.hub_onoff_lists, public.hub_onoff_list_events from anon, authenticated;
grant all on public.hub_onoff_lists, public.hub_onoff_list_events to service_role;
grant usage, select on sequence public.hub_onoff_list_events_id_seq to service_role;
