alter table public.hub_tickets
  add column if not exists category text not null default 'Khác';

notify pgrst, 'reload schema';
