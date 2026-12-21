-- Tờ trình đợt 1: thông tin dùng để tự điền (theo dự án và chung công ty) và số tờ trình tự cấp.

create table if not exists hub_totrinh_settings (
  scope text primary key, -- 'company' hoặc mã dự án
  data jsonb not null default '{}'::jsonb,
  updated_by text not null default '',
  updated_name text not null default '',
  updated_at timestamptz not null default now()
);

alter table hub_totrinh_settings enable row level security;
revoke all on hub_totrinh_settings from anon, authenticated;
grant select, insert, update, delete on hub_totrinh_settings to service_role;

-- Số thứ tự tờ trình trong năm của từng dự án; không trùng.
alter table hub_totrinh add column if not exists ref_year integer;
alter table hub_totrinh add column if not exists seq integer;
create unique index if not exists hub_totrinh_seq_unique on hub_totrinh (project_id, ref_year, seq) where seq is not null;

notify pgrst, 'reload schema';
