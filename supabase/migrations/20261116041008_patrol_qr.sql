alter table public.hub_points
  add column if not exists qr_token uuid not null default gen_random_uuid();

create unique index if not exists hub_points_qr_token_unique
  on public.hub_points (qr_token);

alter table public.hub_scans
  add column if not exists scan_method text not null default 'manual';

alter table public.hub_scans
  add column if not exists manual_reason text not null default '';

do $$ begin
  alter table public.hub_scans
    add constraint hub_scans_method_check check (scan_method in ('qr', 'manual'));
exception when duplicate_object then null;
end $$;
