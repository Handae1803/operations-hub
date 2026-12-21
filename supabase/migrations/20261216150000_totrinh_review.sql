-- Tờ trình: duyệt / trả lại. "done" giữ nghĩa là đã trình, đang chờ duyệt.
alter table public.hub_totrinh drop constraint if exists hub_totrinh_status_check;
alter table public.hub_totrinh add constraint hub_totrinh_status_check check (status in ('draft', 'done', 'approved', 'rejected'));
alter table public.hub_totrinh add column if not exists reviewed_by text;
alter table public.hub_totrinh add column if not exists reviewed_name text;
alter table public.hub_totrinh add column if not exists reviewed_at timestamptz;
alter table public.hub_totrinh add column if not exists review_note text;
