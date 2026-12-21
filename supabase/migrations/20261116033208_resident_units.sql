-- Resident accounts are managed by the Hub. This table grants access to
-- existing project units without exposing the account configuration.
create table if not exists public.hub_resident_units (
  project_id text not null references public.projects (id) on delete cascade,
  user_id text not null,
  unit_id text not null references public.hub_units (id) on delete cascade,
  assigned_at timestamptz not null default now(),
  assigned_by text not null,
  primary key (project_id, user_id, unit_id)
);

create index if not exists hub_resident_units_user_idx
  on public.hub_resident_units (user_id, project_id);

alter table public.hub_resident_units enable row level security;
revoke all on public.hub_resident_units from public, anon, authenticated;

notify pgrst, 'reload schema';
