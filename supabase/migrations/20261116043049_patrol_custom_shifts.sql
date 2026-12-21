alter table public.hub_scans drop constraint if exists hub_scans_shift_check;
alter table public.hub_scans
  add constraint hub_scans_shift_check check (shift ~ '^[a-z0-9-]{1,40}$');
