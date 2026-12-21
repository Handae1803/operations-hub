create table if not exists public.hub_account_audit (
  id uuid primary key default gen_random_uuid(),
  account_id text not null,
  account text not null,
  at timestamptz not null default now(),
  actor_id text not null,
  changed_fields text[] not null,
  before_state jsonb,
  after_state jsonb not null
);

create index if not exists hub_account_audit_account_idx on public.hub_account_audit (account_id, at desc);
alter table public.hub_account_audit enable row level security;
revoke all on public.hub_account_audit from anon, authenticated;

create or replace function public.hub_record_managed_account_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_fields text[] := '{}'::text[];
  v_before jsonb := null;
begin
  if tg_op = 'INSERT' then
    v_fields := array['created'];
  else
    v_before := jsonb_build_object('active', old.active, 'audiences', old.audiences, 'grants', old.grants);
    if old.active is distinct from new.active then v_fields := array_append(v_fields, 'active'); end if;
    if old.password_hash is distinct from new.password_hash then v_fields := array_append(v_fields, 'password'); end if;
    if old.audiences is distinct from new.audiences then v_fields := array_append(v_fields, 'audiences'); end if;
    if old.grants is distinct from new.grants then v_fields := array_append(v_fields, 'grants'); end if;
    if array_length(v_fields, 1) is null then return new; end if;
  end if;
  insert into public.hub_account_audit (account_id, account, actor_id, changed_fields, before_state, after_state)
  values (
    new.id, new.account, new.updated_by, v_fields,
    v_before,
    jsonb_build_object('active', new.active, 'audiences', new.audiences, 'grants', new.grants)
  );
  return new;
end;
$$;

revoke all on function public.hub_record_managed_account_change() from public, anon, authenticated;
drop trigger if exists hub_managed_accounts_audit on public.hub_managed_accounts;
create trigger hub_managed_accounts_audit
  after insert or update on public.hub_managed_accounts
  for each row execute function public.hub_record_managed_account_change();
