create table if not exists hub_import_batches (
  id text primary key,
  kind text not null check (kind in ('budget', 'spend')),
  status text not null check (status in ('open', 'rolled_back')),
  fingerprint text not null,
  summary text not null,
  inserted jsonb not null default '[]'::jsonb,
  backups jsonb not null default '[]'::jsonb,
  source jsonb not null default '{}'::jsonb,
  created_at timestamptz not null,
  created_by text not null,
  created_name text not null
);

alter table hub_import_batches enable row level security;
