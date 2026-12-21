-- Tải lịch sử quét của một nhân viên trong một dự án, mới nhất trước.
create index if not exists hub_scans_owner_history_idx
  on public.hub_scans (project_id, created_by, created_at desc, id desc);
