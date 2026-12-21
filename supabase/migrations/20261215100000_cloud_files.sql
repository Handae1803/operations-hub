-- Theo dõi file đã chép lên bộ lưu trữ đám mây: ảnh lượt quét, ảnh điểm bất thường, mã QR điểm.
-- Kho chính vẫn là Supabase Storage; bảng này chỉ ghi nhận bản sao để không chép lại và để thử lại khi lỗi.
create table if not exists public.hub_cloud_files (
  source text primary key,              -- scan:<id> | issue:<id> | qr:<point id>:<qr token>
  project_id text not null,
  kind text not null check (kind in ('scan', 'issue', 'qr')),
  target_path text not null,
  status text not null check (status in ('done', 'failed')),
  attempts integer not null default 1,
  last_error text,
  web_url text,
  updated_at timestamptz not null default now()
);

create index if not exists hub_cloud_files_failed on public.hub_cloud_files (updated_at) where status = 'failed';

alter table public.hub_cloud_files enable row level security;
revoke all on public.hub_cloud_files from anon, authenticated;
