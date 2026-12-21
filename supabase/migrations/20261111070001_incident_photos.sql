insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('incident-photos', 'incident-photos', false, 10485760, array['image/jpeg','image/png'])
on conflict (id) do nothing;

create table public.hub_incident_photos (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null,
  project_id text not null,
  storage_key text not null unique,
  file_name text not null,
  mime_type text not null check (mime_type in ('image/jpeg','image/png')),
  caption text not null default '',
  uploaded_by text not null,
  uploaded_at timestamptz not null default now(),
  foreign key (incident_id, project_id) references public.hub_incidents(id, project_id) on delete cascade
);
create index hub_incident_photos_scope_idx on public.hub_incident_photos (project_id, incident_id, uploaded_at);
alter table public.hub_incident_photos enable row level security;
revoke all on public.hub_incident_photos from anon, authenticated;
grant select, insert on public.hub_incident_photos to service_role;

create or replace function public.hub_incident_snapshot_photos() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  new.snapshot := jsonb_set(new.snapshot, '{photos}', coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'caption', p.caption, 'key', p.storage_key) order by p.uploaded_at)
    from public.hub_incident_photos p
    where p.incident_id = new.incident_id and p.project_id = new.project_id
  ), '[]'::jsonb), true);
  return new;
end $$;
revoke all on function public.hub_incident_snapshot_photos() from public, anon, authenticated;
create trigger hub_incident_snapshot_photos_before_insert
before insert on public.hub_incident_versions
for each row execute function public.hub_incident_snapshot_photos();
