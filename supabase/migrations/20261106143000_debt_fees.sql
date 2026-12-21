-- Fee lines sit under each unit-month. Blank money stays null.
-- The import loads a file only after its row totals match the file total.

alter table hub_debts add column if not exists source text not null default 'hub';
alter table hub_debts add column if not exists source_file text not null default '';

create unique index if not exists hub_debts_live_unit_month_idx
  on hub_debts (project_id, unit_code, fee_month)
  where removed = false;

create table if not exists hub_debt_fees (
  id text primary key,
  debt_id text not null references hub_debts (id) on delete cascade,
  project_id text not null references projects (id),
  fee_month text not null,
  fee_name text not null,
  position integer not null,
  receivable numeric,
  collected numeric,
  remaining numeric
);

create index if not exists hub_debt_fees_debt_idx on hub_debt_fees (debt_id);
create index if not exists hub_debt_fees_project_month_idx on hub_debt_fees (project_id, fee_month);

create table if not exists hub_imports (
  id text primary key,
  project_id text not null references projects (id),
  kind text not null,
  source_file text not null,
  row_count integer not null,
  receivable numeric,
  collected numeric,
  remaining numeric,
  file_receivable numeric,
  file_collected numeric,
  file_remaining numeric,
  note text not null default '',
  created_at timestamptz not null
);

alter table hub_debt_fees enable row level security;
alter table hub_imports enable row level security;

create or replace view hub_debt_months as
select
  project_id,
  fee_month,
  count(*)::integer as line_count,
  sum(receivable) as receivable,
  sum(collected) as collected,
  sum(remaining) as remaining
from hub_debts
where removed = false
  and prepaid = false
group by project_id, fee_month;

alter view hub_debt_months set (security_invoker = true);
revoke all on hub_debt_months from anon, authenticated;
grant select on hub_debt_months to service_role;

notify pgrst, 'reload schema';
