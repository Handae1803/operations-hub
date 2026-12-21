create table if not exists public.hub_first_login (
  email text primary key check (email = lower(email) and char_length(email) <= 254),
  user_id text not null unique,
  account text not null,
  initial_fingerprint text not null,
  sent_at timestamptz,
  challenge_hash text,
  challenge_expires_at timestamptz,
  grant_hash text,
  grant_expires_at timestamptz,
  completed_at timestamptz
);

alter table public.hub_first_login enable row level security;
revoke all on public.hub_first_login from public, anon, authenticated;
grant select, insert, update on public.hub_first_login to service_role;

create or replace function public.hub_register_first_login()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.active and new.account ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    insert into public.hub_first_login (email, user_id, account, initial_fingerprint)
    values (lower(new.account), new.id, new.account, encode(sha256(convert_to(new.password_hash, 'UTF8')), 'hex'))
    on conflict do nothing;
  end if;
  return new;
end;
$$;

revoke all on function public.hub_register_first_login() from public, anon, authenticated;
drop trigger if exists hub_register_managed_first_login on public.hub_managed_accounts;
create trigger hub_register_managed_first_login
  after insert on public.hub_managed_accounts
  for each row execute function public.hub_register_first_login();
