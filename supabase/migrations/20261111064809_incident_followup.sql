-- Internal incident analysis and corrective actions remain scoped to the incident's project.
alter table public.hub_incidents add constraint hub_incidents_id_project_unique unique (id, project_id);

create table public.hub_incident_analyses (
  incident_id uuid primary key,
  project_id text not null,
  status text not null default 'draft' check (status in ('draft','submitted')),
  content jsonb not null default '{}'::jsonb check (jsonb_typeof(content) = 'object'),
  created_by text not null,
  created_name text not null,
  updated_at timestamptz not null default now(),
  submitted_by text,
  submitted_name text,
  submitted_at timestamptz,
  foreign key (incident_id, project_id) references public.hub_incidents(id, project_id) on delete cascade
);
create index hub_incident_analyses_scope_idx on public.hub_incident_analyses (project_id, status);

create table public.hub_incident_actions (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null,
  project_id text not null,
  action text not null check (length(trim(action)) between 1 and 1000),
  action_type text not null default 'Khắc phục' check (action_type in ('Khắc phục','Phòng ngừa')),
  owner_name text not null,
  due_date date not null,
  estimated_cost numeric(15,2) check (estimated_cost is null or estimated_cost >= 0),
  status text not null default 'open' check (status in ('open','completed')),
  completion_note text not null default '',
  completed_on date,
  completed_by text,
  created_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (incident_id, project_id) references public.hub_incidents(id, project_id) on delete cascade
);
create index hub_incident_actions_scope_idx on public.hub_incident_actions (project_id, incident_id, created_at, id);
create index hub_incident_actions_due_idx on public.hub_incident_actions (project_id, status, due_date);

alter table public.hub_incident_analyses enable row level security;
alter table public.hub_incident_actions enable row level security;
revoke all on public.hub_incident_analyses, public.hub_incident_actions from anon, authenticated;
grant select, insert, update on public.hub_incident_analyses, public.hub_incident_actions to service_role;
