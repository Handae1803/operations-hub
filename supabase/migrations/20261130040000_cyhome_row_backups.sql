create table if not exists public.hub_pms_backup_debts (like public.hub_debts including defaults);
create table if not exists public.hub_pms_backup_fees (like public.hub_debt_fees including defaults);
create index if not exists hub_pms_backup_debts_project on public.hub_pms_backup_debts(project_id);
create index if not exists hub_pms_backup_fees_project on public.hub_pms_backup_fees(project_id);
alter table public.hub_pms_backup_debts enable row level security;
alter table public.hub_pms_backup_fees enable row level security;
revoke all on public.hub_pms_backup_debts, public.hub_pms_backup_fees from anon, authenticated;
grant all on public.hub_pms_backup_debts, public.hub_pms_backup_fees to service_role;
