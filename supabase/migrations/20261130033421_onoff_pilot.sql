create table if not exists public.hub_onoff_configs (
  project_id text primary key,
  standard_hash text not null,
  config jsonb not null,
  revision integer not null default 1,
  updated_at timestamptz not null default now(),
  updated_by text not null,
  updated_name text not null
);
create table if not exists public.hub_onoff_config_history (
  id bigint generated always as identity primary key,
  project_id text not null,
  revision integer not null,
  snapshot jsonb not null,
  saved_at timestamptz not null default now(),
  unique(project_id,revision)
);
alter table public.hub_onoff_configs enable row level security;
alter table public.hub_onoff_config_history enable row level security;
revoke all on public.hub_onoff_configs,public.hub_onoff_config_history from anon,authenticated;
grant all on public.hub_onoff_configs,public.hub_onoff_config_history to service_role;
grant usage,select on sequence public.hub_onoff_config_history_id_seq to service_role;

create or replace function public.hub_save_onoff_config(p_project text,p_hash text,p_config jsonb,p_revision integer,p_actor text,p_name text)
returns jsonb language plpgsql security invoker set search_path=public as $$
declare old public.hub_onoff_configs; saved public.hub_onoff_configs;
begin
  perform pg_advisory_xact_lock(hashtextextended('onoff-config:'||p_project,0));
  select * into old from public.hub_onoff_configs where project_id=p_project for update;
  if coalesce(old.revision,0)<>p_revision then raise exception 'Cấu hình đã được người khác thay đổi. Tải lại trước khi lưu.';end if;
  if old.project_id is not null then
    insert into public.hub_onoff_config_history(project_id,revision,snapshot) values(p_project,old.revision,to_jsonb(old));
  end if;
  insert into public.hub_onoff_configs(project_id,standard_hash,config,revision,updated_by,updated_name)
    values(p_project,p_hash,p_config,p_revision+1,p_actor,p_name)
  on conflict(project_id) do update set standard_hash=excluded.standard_hash,config=excluded.config,revision=excluded.revision,updated_at=clock_timestamp(),updated_by=excluded.updated_by,updated_name=excluded.updated_name
  returning * into saved;
  return to_jsonb(saved);
end; $$;
revoke all on function public.hub_save_onoff_config(text,text,jsonb,integer,text,text) from public,anon,authenticated;
grant execute on function public.hub_save_onoff_config(text,text,jsonb,integer,text,text) to service_role;
