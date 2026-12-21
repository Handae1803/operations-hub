alter table hub_tasks add column if not exists parent_id text references hub_tasks (id);
alter table hub_tasks add column if not exists partners text not null default '';
alter table hub_tasks add column if not exists priority text not null default '';
alter table hub_tasks add column if not exists team text not null default '';
alter table hub_tasks add column if not exists staff_note text not null default '';
alter table hub_tasks add column if not exists manager_note text not null default '';
alter table hub_tasks add column if not exists progress smallint;

alter table hub_tasks drop constraint if exists hub_tasks_status_check;
alter table hub_tasks add constraint hub_tasks_status_check check (status in ('open', 'doing', 'done', 'cancel', 'pause'));
alter table hub_tasks drop constraint if exists hub_tasks_progress_check;
alter table hub_tasks add constraint hub_tasks_progress_check check (progress is null or (progress >= 0 and progress <= 100));

create index if not exists hub_tasks_parent_idx on hub_tasks (parent_id);
