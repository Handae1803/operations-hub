-- Cấp vai trò dùng chung; quyền nghiệp vụ tại dự án vẫn nằm trong grants.
create table public.hub_role_assignments (
  user_id text primary key check (length(user_id) between 1 and 200),
  role_level text not null check (role_level in ('ADMIN','R3','R2','R1')),
  version uuid not null default gen_random_uuid(),
  updated_at timestamptz not null default now(),
  updated_by text not null
);
create table public.hub_role_audit (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  previous_role text,
  role_level text not null,
  actor_id text not null,
  at timestamptz not null default now()
);
create index hub_role_audit_at_idx on public.hub_role_audit (at desc);
alter table public.hub_role_assignments enable row level security;
alter table public.hub_role_audit enable row level security;
revoke all on public.hub_role_assignments, public.hub_role_audit from public, anon, authenticated;
grant select, insert, update on public.hub_role_assignments to service_role;
grant select, insert on public.hub_role_audit to service_role;

create function public.hub_set_role_level(p_user_id text, p_role_level text, p_actor_id text, p_expected_version uuid)
returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  v_current public.hub_role_assignments;
  v_result public.hub_role_assignments;
begin
  if p_role_level is null or p_role_level not in ('ADMIN','R3','R2','R1') or coalesce(length(p_user_id),0) not between 1 and 200 or coalesce(length(p_actor_id),0) not between 1 and 200 then
    raise exception 'invalid_role_assignment';
  end if;
  if p_user_id = p_actor_id and p_role_level <> 'ADMIN' then
    raise exception 'cannot_demote_self';
  end if;
  -- Serialize role changes so two administrators cannot demote each other concurrently.
  perform pg_catalog.pg_advisory_xact_lock(73126, 1);
  if exists (select 1 from public.hub_role_assignments where user_id = p_actor_id and role_level <> 'ADMIN') then
    return jsonb_build_object('forbidden',true);
  end if;
  select * into v_current from public.hub_role_assignments where user_id = p_user_id for update;
  if v_current.version is distinct from p_expected_version then
    return jsonb_build_object('conflict',true);
  end if;
  if v_current.role_level = p_role_level then return jsonb_build_object('ok',true,'unchanged',true); end if;
  insert into public.hub_role_assignments (user_id,role_level,updated_by)
  values (p_user_id,p_role_level,p_actor_id)
  on conflict (user_id) do update set role_level=excluded.role_level, version=gen_random_uuid(), updated_at=now(), updated_by=excluded.updated_by
  returning * into v_result;
  insert into public.hub_role_audit (user_id,previous_role,role_level,actor_id)
  values (p_user_id,v_current.role_level,p_role_level,p_actor_id);
  return jsonb_build_object('ok',true,'version',v_result.version);
end;
$$;
revoke all on function public.hub_set_role_level(text,text,text,uuid) from public, anon, authenticated;
grant execute on function public.hub_set_role_level(text,text,text,uuid) to service_role;
