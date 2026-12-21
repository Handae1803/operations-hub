-- Giao việc đợt 1: một việc nhiều người (chính / phối hợp / theo dõi), tiến độ riêng từng người, giao hàng loạt.
-- Chỉ thêm, không xóa cột cũ: hub_tasks.assignee (người chính) và partners (người phối hợp) vẫn được ghi song song
-- để chuông nhắc, bảng điều khiển và giao diện cũ chạy như trước.

create table if not exists hub_task_people (
  task_id text not null references hub_tasks (id) on delete cascade,
  name text not null,
  user_id text,
  role text not null default 'support' check (role in ('lead', 'support', 'watch')),
  progress smallint not null default 0 check (progress >= 0 and progress <= 100),
  note text not null default '',
  done_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (task_id, name)
);
create index if not exists hub_task_people_name_idx on hub_task_people (name);
alter table hub_task_people enable row level security;

alter table hub_tasks add column if not exists batch_id text;
alter table hub_tasks add column if not exists done_at timestamptz;
alter table hub_tasks add column if not exists updated_at timestamptz;
create index if not exists hub_tasks_batch_idx on hub_tasks (batch_id) where batch_id is not null;

-- Chuyển người nhận cũ: tên đầu trong assignee là người chính, các tên còn lại và partners là người phối hợp.
with parts as (
  select t.id, trim(x.n) as name, x.o,
         coalesce(t.progress, case when t.status = 'done' then 100 else 0 end)::smallint as progress
  from hub_tasks t,
       unnest(string_to_array(coalesce(t.assignee, '') || ',' || coalesce(t.partners, ''), ',')) with ordinality as x(n, o)
  where trim(x.n) <> ''
), firsts as (
  select id, name, min(o) as o, max(progress) as progress from parts group by id, name
)
insert into hub_task_people (task_id, name, role, progress)
select id, name, case when o = min(o) over (partition by id) then 'lead' else 'support' end, progress
from firsts
on conflict (task_id, name) do nothing;
