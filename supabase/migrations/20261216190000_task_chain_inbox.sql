-- Giao việc: mẫu việc thường làm (tag), chuỗi người làm → kiểm sát (tùy chọn) → người báo cáo, hộp thư.
-- Chỉ thêm bảng / cột / giá trị cho phép; không xóa dữ liệu.

-- 1. Mẫu việc thường làm. project_id trống = dùng cho mọi dự án.
create table if not exists hub_task_templates (
  id text primary key,
  project_id text references projects (id),
  name text not null,
  title text not null default '',
  detail text not null default '',
  days smallint not null default 7 check (days >= 0 and days <= 365),
  priority text not null default '',
  active boolean not null default true,
  created_by text not null default '',
  created_name text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists hub_task_templates_project_idx on hub_task_templates (project_id);
alter table hub_task_templates enable row level security;

insert into hub_task_templates (id, project_id, name, title, detail, days, priority, created_name) values
  ('tpl-project', null, 'Quản lý dự án', 'Quản lý dự án', '', 30, '🟡 Trung bình', 'Hệ thống'),
  ('tpl-budget', null, 'Tạo ngân sách', 'Lập ngân sách', 'Lập ngân sách theo mẫu trên Hub, gửi người báo cáo kiểm tra trước khi trình duyệt.', 7, '🔴 Cao', 'Hệ thống'),
  ('tpl-report', null, 'Báo cáo tháng', 'Báo cáo vận hành tháng', '', 5, '🟡 Trung bình', 'Hệ thống'),
  ('tpl-check', null, 'Kiểm tra định kỳ', 'Kiểm tra định kỳ', '', 3, '🟡 Trung bình', 'Hệ thống')
on conflict (id) do nothing;

-- 2. Việc nhớ tag và bước duyệt đang chờ ('' = người giao duyệt, 'supervisor' = chờ kiểm sát, 'reporter' = chờ người báo cáo).
alter table hub_tasks add column if not exists tag text not null default '';
alter table hub_tasks add column if not exists template_id text;
alter table hub_tasks add column if not exists review_stage text not null default '';
alter table hub_tasks drop constraint if exists hub_tasks_review_stage_check;
alter table hub_tasks add constraint hub_tasks_review_stage_check check (review_stage in ('', 'supervisor', 'reporter'));

-- 3. Thêm vai trò kiểm sát và người báo cáo cho người của việc.
alter table hub_task_people drop constraint if exists hub_task_people_role_check;
alter table hub_task_people add constraint hub_task_people_role_check check (role in ('lead', 'support', 'watch', 'supervisor', 'reporter'));

-- 4. Hộp thư: thông báo gửi tới từng người (theo tên, như người nhận việc).
create table if not exists hub_inbox (
  id text primary key,
  project_id text not null references projects (id),
  recipient text not null,
  kind text not null check (kind in ('assign', 'review', 'done', 'return', 'comment', 'notify')),
  task_id text references hub_tasks (id) on delete cascade,
  from_name text not null default '',
  title text not null,
  body text not null default '',
  at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists hub_inbox_recipient_idx on hub_inbox (recipient, at desc);
alter table hub_inbox enable row level security;

-- 5. Tin nhắn riêng giữa hai người. thread = hai tên xếp theo thứ tự, nối bằng ký tự xuống dòng.
create table if not exists hub_messages (
  id text primary key,
  thread text not null,
  from_id text not null,
  from_name text not null,
  to_name text not null,
  body text not null,
  at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists hub_messages_thread_idx on hub_messages (thread, at desc);
create index if not exists hub_messages_unread_idx on hub_messages (to_name) where read_at is null;
alter table hub_messages enable row level security;
