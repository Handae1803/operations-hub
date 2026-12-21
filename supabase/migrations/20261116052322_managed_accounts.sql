create table if not exists public.hub_managed_accounts (
  id text primary key,
  account text not null unique,
  name text not null,
  password_hash text not null,
  active boolean not null default true,
  audiences text[] not null,
  grants jsonb not null,
  created_at timestamptz not null default now(),
  created_by text not null,
  updated_at timestamptz not null default now(),
  updated_by text not null,
  constraint hub_managed_account_format check (account ~ '^[a-z0-9][a-z0-9._-]{2,59}$'),
  constraint hub_managed_password_format check (password_hash ~ '^scrypt[$][a-f0-9]{32}[$][a-f0-9]{128}$'),
  constraint hub_managed_grants_array check (jsonb_typeof(grants) = 'array')
);

alter table public.hub_managed_accounts enable row level security;
revoke all on public.hub_managed_accounts from anon, authenticated;
create unique index if not exists hub_managed_accounts_name_unique on public.hub_managed_accounts (lower(name));
