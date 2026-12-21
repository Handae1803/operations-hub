-- Loại của từng dòng ngân sách / số dự kiến: 'DOANH THU' (dự thu) hoặc 'CHI PHÍ' (dự chi), để tính dòng tiền
-- (thu – chi) thẳng trên database mà không phải nối danh mục. Giá trị lấy từ hub_catalog.kind theo mã, do trigger
-- tự điền khi thêm hoặc đổi mã; ứng dụng không phải ghi cột này. Mã không có trong danh mục để trống (null).

alter table public.hub_budgets add column if not exists kind text;
alter table public.hub_cashflow_forecast add column if not exists kind text;

alter table public.hub_budgets drop constraint if exists hub_budgets_kind_check;
alter table public.hub_budgets add constraint hub_budgets_kind_check check (kind is null or kind in ('DOANH THU', 'CHI PHÍ'));
alter table public.hub_cashflow_forecast drop constraint if exists hub_cashflow_forecast_kind_check;
alter table public.hub_cashflow_forecast add constraint hub_cashflow_forecast_kind_check check (kind is null or kind in ('DOANH THU', 'CHI PHÍ'));

create or replace function public.hub_fill_budget_kind()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  select c.kind into new.kind from public.hub_catalog c where c.code = new.code;
  return new;
end;
$$;
revoke all on function public.hub_fill_budget_kind() from public, anon, authenticated;

drop trigger if exists hub_budgets_fill_kind on public.hub_budgets;
create trigger hub_budgets_fill_kind before insert or update of code on public.hub_budgets
  for each row execute function public.hub_fill_budget_kind();
drop trigger if exists hub_cashflow_forecast_fill_kind on public.hub_cashflow_forecast;
create trigger hub_cashflow_forecast_fill_kind before insert or update of code on public.hub_cashflow_forecast
  for each row execute function public.hub_fill_budget_kind();

-- Điền cho dòng đã có.
update public.hub_budgets b set kind = c.kind from public.hub_catalog c where c.code = b.code and b.kind is distinct from c.kind;
update public.hub_cashflow_forecast f set kind = c.kind from public.hub_catalog c where c.code = f.code and f.kind is distinct from c.kind;

create index if not exists hub_budgets_project_kind_idx on public.hub_budgets (project_id, kind);
