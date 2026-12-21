-- Tờ trình (giai đoạn 1): bản nháp tờ trình lập trên Hub theo 6 mẫu 01A / 01B / 02 (đầy đủ, rút gọn).
-- Nội dung điền nằm trong data (jsonb); các cột còn lại để liệt kê và tìm kiếm.
create table if not exists public.hub_totrinh (
  id uuid primary key default gen_random_uuid(),
  project_id text not null,
  form_code text not null check (form_code in ('01A-D', '01A-R', '01B-D', '01B-R', '02-D', '02-R')),
  ref_no text not null default '',
  subject text not null default '',
  amount numeric,
  status text not null default 'draft' check (status in ('draft', 'done')),
  urgent boolean not null default false,
  data jsonb not null default '{}'::jsonb,
  created_by text not null,
  created_name text not null,
  created_at timestamptz not null default now(),
  updated_by text not null,
  updated_name text not null,
  updated_at timestamptz not null default now()
);
create index if not exists hub_totrinh_project on public.hub_totrinh (project_id, updated_at desc);

alter table public.hub_totrinh enable row level security;
revoke all on public.hub_totrinh from anon, authenticated;
grant all on public.hub_totrinh to service_role;
