-- Số dự kiến đã nạp từ mẫu Excel dự thu / dự chi (sheet Chi tiết dự thu-chi).
create table if not exists hub_cashflow_forecast (
  project_id text not null,
  year int not null check (year between 2020 and 2100),
  month int not null check (month between 1 and 12),
  code text not null,
  amount numeric not null,
  updated_at timestamptz not null default now(),
  updated_by text not null default '',
  primary key (project_id, year, month, code)
);

create index if not exists hub_cashflow_forecast_project_period
  on hub_cashflow_forecast (project_id, year, month);

alter table hub_cashflow_forecast enable row level security;
