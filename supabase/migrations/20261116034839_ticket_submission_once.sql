alter table public.hub_tickets
  add column if not exists submission_id uuid;

create unique index if not exists hub_tickets_submission_once
  on public.hub_tickets (project_id, created_by, submission_id)
  where submission_id is not null;
