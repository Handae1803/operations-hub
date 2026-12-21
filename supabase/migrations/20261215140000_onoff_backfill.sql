-- Cập nhật bù khi hệ thống gặp sự cố (Memo 5.2.3): lượt gửi trong 12 giờ sau hạn, ghi chú "Cập nhật bù – sự cố hệ thống";
-- BM xác nhận thì lượt được tính đúng giờ.
alter table public.hub_onoff_runs
  add column if not exists backfill boolean not null default false,
  add column if not exists backfill_confirmed_at timestamptz,
  add column if not exists backfill_confirmed_by text,
  add column if not exists backfill_confirmed_name text;

create index if not exists hub_onoff_runs_backfill_waiting on public.hub_onoff_runs (project_id, run_date) where backfill and backfill_confirmed_at is null;
