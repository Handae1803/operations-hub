create table if not exists public.hub_pms_sync_runs (
  id uuid primary key,
  project_id text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null check (status in ('running','success','failed','skipped')),
  detail jsonb not null default '{}'::jsonb
);
create index if not exists hub_pms_sync_runs_project_time on public.hub_pms_sync_runs(project_id,started_at desc);
create table if not exists public.hub_pms_sync_backups (
  project_id text primary key,
  run_id uuid not null,
  saved_at timestamptz not null default now(),
  payload jsonb not null
);
alter table public.hub_pms_sync_runs enable row level security;
alter table public.hub_pms_sync_backups enable row level security;
revoke all on public.hub_pms_sync_runs, public.hub_pms_sync_backups from anon, authenticated;
grant all on public.hub_pms_sync_runs, public.hub_pms_sync_backups to service_role;
