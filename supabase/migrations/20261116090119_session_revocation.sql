create table if not exists public.hub_session_controls (
  user_id text primary key,
  account text not null,
  marker uuid not null,
  revoked_at timestamptz not null,
  revoked_by text not null
);

alter table public.hub_session_controls enable row level security;
revoke all on public.hub_session_controls from anon, authenticated;

create or replace function public.hub_record_session_revocation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.hub_account_audit (account_id, account, actor_id, changed_fields, before_state, after_state)
  values (
    new.user_id, new.account, new.revoked_by, array['sessions'],
    null, jsonb_build_object('revokedAt', new.revoked_at)
  );
  return new;
end;
$$;

revoke all on function public.hub_record_session_revocation() from public, anon, authenticated;
drop trigger if exists hub_session_controls_audit on public.hub_session_controls;
create trigger hub_session_controls_audit
  after insert or update on public.hub_session_controls
  for each row execute function public.hub_record_session_revocation();
