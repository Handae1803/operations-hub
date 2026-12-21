create table if not exists hub_debt_locks (
  id text primary key,
  project_id text not null references projects (id),
  fee_month text not null,
  created_at timestamptz not null,
  created_by text not null,
  created_name text not null,
  unique (project_id, fee_month)
);

alter table hub_debt_locks enable row level security;
