-- Vận hành hằng ngày của Lịch ON/OFF: lượt kiểm tra và phiếu hư hỏng (Memo 5.2, 5.3).
create table if not exists public.hub_onoff_runs (
  id uuid primary key default gen_random_uuid(),
  project_id text not null references public.projects (id),
  list_id uuid not null references public.hub_onoff_lists (id),
  list_version integer not null,
  round_id text not null,            -- TT1, TT2, TT3, PM hoặc DK (việc định kỳ trong ngày)
  run_date date not null,            -- ngày tuần tra (TT3 gửi sau nửa đêm vẫn tính ngày trước)
  submitted_at timestamptz not null default now(),
  actor_id text not null,
  actor_name text not null,
  timing text not null check (timing in ('on_time', 'late')),
  total integer not null,
  ok integer not null,
  ng integer not null,
  na integer not null,
  ok_codes text[] not null default '{}',
  bulk_ok boolean not null default false,
  note text not null default '',
  unique (project_id, round_id, run_date)
);
create index if not exists hub_onoff_runs_project_date on public.hub_onoff_runs (project_id, run_date desc);

create table if not exists public.hub_onoff_results (
  id bigint generated always as identity primary key,
  run_id uuid not null references public.hub_onoff_runs (id) on delete cascade,
  project_id text not null,
  code text not null,
  item_name text not null,
  result text not null check (result in ('ng', 'na')),
  fault_count integer,
  description text not null,
  photo_key text,
  fault_id uuid
);
create index if not exists hub_onoff_results_run on public.hub_onoff_results (run_id);

create table if not exists public.hub_onoff_faults (
  id uuid primary key default gen_random_uuid(),
  project_id text not null references public.projects (id),
  fault_no text not null,
  code text not null,
  item_name text not null,
  group_id text not null,
  location text not null default '',
  source text not null check (source in ('patrol', 'resident', 'bms', 'maintenance', 'other')),
  priority text not null check (priority in ('A', 'B', 'C')),
  description text not null,
  detected_at timestamptz not null,
  due_at timestamptz not null,
  status text not null check (status in ('new', 'assigned', 'in_progress', 'waiting', 'resolved', 'closed', 'cancelled')),
  department text not null default '',
  assignee text not null default '',
  plan text not null default '',
  action_taken text not null default '',
  photo_before text,
  photo_after text,
  resolved_at timestamptz,
  timing text check (timing in ('on_time', 'late')),
  explanation text not null default '',
  explanation_accepted boolean,
  run_id uuid references public.hub_onoff_runs (id),
  created_at timestamptz not null default now(),
  created_by text not null,
  created_name text not null,
  updated_at timestamptz not null default now(),
  updated_by text not null,
  updated_name text not null,
  closed_at timestamptz,
  closed_name text,
  unique (project_id, fault_no)
);
create index if not exists hub_onoff_faults_open on public.hub_onoff_faults (project_id, status, due_at);
-- Mỗi hạng mục chỉ có một phiếu đang mở; tuần tra KĐ lần sau ghi vào lịch sử phiếu đó.
create unique index if not exists hub_onoff_faults_one_open on public.hub_onoff_faults (project_id, code) where status not in ('resolved', 'closed', 'cancelled');

create table if not exists public.hub_onoff_fault_events (
  id bigint generated always as identity primary key,
  fault_id uuid not null references public.hub_onoff_faults (id) on delete cascade,
  project_id text not null,
  action text not null,
  from_status text,
  to_status text,
  note text not null default '',
  actor_id text not null,
  actor_name text not null,
  at timestamptz not null default now()
);
create index if not exists hub_onoff_fault_events_fault on public.hub_onoff_fault_events (fault_id, at);

alter table public.hub_onoff_runs enable row level security;
alter table public.hub_onoff_results enable row level security;
alter table public.hub_onoff_faults enable row level security;
alter table public.hub_onoff_fault_events enable row level security;
revoke all on public.hub_onoff_runs, public.hub_onoff_results, public.hub_onoff_faults, public.hub_onoff_fault_events from anon, authenticated;
grant all on public.hub_onoff_runs, public.hub_onoff_results, public.hub_onoff_faults, public.hub_onoff_fault_events to service_role;
grant usage, select on sequence public.hub_onoff_results_id_seq, public.hub_onoff_fault_events_id_seq to service_role;
