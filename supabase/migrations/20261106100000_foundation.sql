-- Management Hub foundation. Project rows and work rows only.
-- Debt workbooks stay out until a total-match gate exists.

create table if not exists projects (
  id text primary key,
  name text not null,
  code text not null
);

create table if not exists users (
  id text primary key,
  account text not null unique,
  name text not null,
  audiences text[] not null default '{}'
);

create table if not exists grants (
  user_id text not null references users (id),
  project_id text not null references projects (id),
  audience text not null,
  primary key (user_id, project_id, audience)
);

create table if not exists hub_reports (
  id text primary key,
  project_id text not null references projects (id),
  month text not null,
  status text not null check (status in ('draft', 'locked')),
  locked_at timestamptz,
  snapshot jsonb,
  created_at timestamptz not null,
  created_by text not null,
  created_name text not null,
  unique (project_id, month)
);

create table if not exists hub_report_sections (
  id text primary key,
  report_id text not null references hub_reports (id) on delete cascade,
  title text not null,
  note text not null default '',
  done boolean not null default false,
  position int not null
);

create table if not exists hub_points (
  id text primary key,
  project_id text not null references projects (id),
  code text not null,
  name text not null,
  zone text not null default '',
  floor text not null default '',
  active boolean not null default true,
  created_at timestamptz not null,
  created_by text not null,
  created_name text not null,
  unique (project_id, code)
);

create table if not exists hub_scans (
  id text primary key,
  project_id text not null references projects (id),
  point_id text not null,
  point_code text not null,
  shift text not null check (shift in ('sang', 'dem')),
  business_date text not null,
  submission_id text not null,
  note text not null default '',
  created_at timestamptz not null,
  created_by text not null,
  created_name text not null,
  unique (project_id, submission_id)
);

create table if not exists hub_issues (
  id text primary key,
  project_id text not null references projects (id),
  code text not null,
  title text not null,
  place text not null default '',
  assignee text not null default '',
  due text not null default '',
  status text not null check (status in ('open', 'done')),
  closed_at timestamptz,
  created_at timestamptz not null,
  created_by text not null,
  created_name text not null
);

create table if not exists hub_tickets (
  id text primary key,
  project_id text not null references projects (id),
  unit text not null,
  title text not null,
  body text not null default '',
  priority text not null check (priority in ('thuong', 'cao')),
  status text not null check (status in ('new', 'doing', 'done')),
  assignee text not null default '',
  created_at timestamptz not null,
  created_by text not null,
  created_name text not null
);

create table if not exists hub_ticket_messages (
  id text primary key,
  ticket_id text not null references hub_tickets (id) on delete cascade,
  at timestamptz not null,
  by_id text not null,
  name text not null,
  text text not null,
  internal boolean not null default false
);

create table if not exists hub_debts (
  id text primary key,
  project_id text not null references projects (id),
  unit_code text not null,
  unit_name text not null default '',
  fee_month text not null,
  receivable numeric,
  collected numeric,
  remaining numeric,
  detail text not null default '',
  prepaid boolean not null default false,
  removed boolean not null default false,
  created_at timestamptz not null,
  created_by text not null,
  created_name text not null
);

create table if not exists hub_budgets (
  id text primary key,
  project_id text not null references projects (id),
  code text not null default '',
  name text not null,
  month text not null,
  planned numeric,
  spent numeric,
  note text not null default '',
  status text not null check (status in ('draft', 'approved')),
  created_at timestamptz not null,
  created_by text not null,
  created_name text not null
);

create table if not exists hub_proposals (
  id text primary key,
  project_id text not null references projects (id),
  title text not null,
  amount numeric,
  reason text not null default '',
  status text not null check (status in ('draft', 'submitted', 'approved', 'rejected')),
  created_at timestamptz not null,
  created_by text not null,
  created_name text not null
);

create table if not exists hub_tasks (
  id text primary key,
  project_id text not null references projects (id),
  title text not null,
  detail text not null default '',
  assignee text not null default '',
  due text not null default '',
  status text not null check (status in ('open', 'doing', 'done', 'cancel')),
  created_at timestamptz not null,
  created_by text not null,
  created_name text not null
);

create table if not exists hub_task_comments (
  id text primary key,
  task_id text not null references hub_tasks (id) on delete cascade,
  at timestamptz not null,
  by_id text not null,
  name text not null,
  text text not null
);

create table if not exists hub_events (
  id text primary key,
  project_id text not null references projects (id),
  module_id text not null,
  at timestamptz not null,
  actor_id text not null,
  name text not null,
  title text not null,
  detail text not null default ''
);

create index if not exists hub_reports_project_idx on hub_reports (project_id, month);
create index if not exists hub_report_sections_report_idx on hub_report_sections (report_id, position);
create index if not exists hub_points_project_idx on hub_points (project_id);
create index if not exists hub_scans_project_idx on hub_scans (project_id, business_date);
create index if not exists hub_issues_project_idx on hub_issues (project_id, status);
create index if not exists hub_tickets_project_idx on hub_tickets (project_id);
create index if not exists hub_ticket_messages_ticket_idx on hub_ticket_messages (ticket_id, at);
create index if not exists hub_debts_project_month_idx on hub_debts (project_id, fee_month);
create index if not exists hub_budgets_project_idx on hub_budgets (project_id, month);
create index if not exists hub_proposals_project_idx on hub_proposals (project_id);
create index if not exists hub_tasks_project_idx on hub_tasks (project_id);
create index if not exists hub_task_comments_task_idx on hub_task_comments (task_id, at);
create index if not exists hub_events_project_idx on hub_events (project_id, at desc);

alter table projects enable row level security;
alter table users enable row level security;
alter table grants enable row level security;
alter table hub_reports enable row level security;
alter table hub_report_sections enable row level security;
alter table hub_points enable row level security;
alter table hub_scans enable row level security;
alter table hub_issues enable row level security;
alter table hub_tickets enable row level security;
alter table hub_ticket_messages enable row level security;
alter table hub_debts enable row level security;
alter table hub_budgets enable row level security;
alter table hub_proposals enable row level security;
alter table hub_tasks enable row level security;
alter table hub_task_comments enable row level security;
alter table hub_events enable row level security;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('field-photos', 'field-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

insert into projects (id, name, code) values
  ('sunrise', 'Sunrise Tower', 'PRJ 101'),
  ('lakeview', 'Lakeview', 'PRJ 102'),
  ('maplecourt', 'Maple Court', 'PRJ 103'),
  ('harbor', 'Harbor Point', 'Harbor'),
  ('central', 'Central Plaza', 'Central'),
  ('greenhome', 'Green Home', 'Green Home')
on conflict (id) do update set name = excluded.name, code = excluded.code;

insert into users (id, account, name, audiences) values
  ('u-admin', 'admin', 'Quản trị Hub', array['*']),
  ('u-ops', 'vanhanh', 'Vận hành', array['staff', 'guard']),
  ('u-fin', 'taichinh', 'Tài chính', array['finance']),
  ('u-res', 'cudan', 'Cư dân', array['resident'])
on conflict (id) do update set account = excluded.account, name = excluded.name, audiences = excluded.audiences;

insert into grants (user_id, project_id, audience)
select users.id, projects.id, audience
from users
cross join projects
cross join lateral unnest(users.audiences) as audience
on conflict do nothing;
