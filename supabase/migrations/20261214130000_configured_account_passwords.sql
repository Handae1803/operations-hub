create table if not exists public.hub_configured_account_passwords (
  user_id text primary key,
  account text not null,
  password_hash text not null check (password_hash ~ '^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$'),
  updated_by text not null
);

alter table public.hub_configured_account_passwords enable row level security;
revoke all on public.hub_configured_account_passwords from public, anon, authenticated;
grant select, insert, update on public.hub_configured_account_passwords to service_role;

create or replace function public.hub_record_configured_password_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.hub_account_audit (account_id, account, actor_id, changed_fields, after_state)
  values (new.user_id, new.account, new.updated_by, array['password'], '{}'::jsonb);
  return new;
end;
$$;

revoke all on function public.hub_record_configured_password_change() from public, anon, authenticated;
drop trigger if exists hub_configured_password_audit on public.hub_configured_account_passwords;
create trigger hub_configured_password_audit
  after insert or update of password_hash on public.hub_configured_account_passwords
  for each row execute function public.hub_record_configured_password_change();
