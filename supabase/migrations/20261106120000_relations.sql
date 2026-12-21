-- Shared relations. Company debt files stay out until a total-match gate exists.
-- Existing Hub rows (demo units already saved) are linked. Empty money stays null.

create table if not exists hub_units (
  id text primary key,
  project_id text not null references projects (id),
  code text not null,
  name text not null default '',
  unique (project_id, code)
);

create table if not exists hub_shifts (
  id text primary key,
  project_id text not null references projects (id),
  code text not null,
  name text not null,
  start_label text not null default '',
  end_label text not null default '',
  note text not null default '',
  created_at timestamptz not null,
  created_by text not null,
  created_name text not null,
  unique (project_id, code)
);

create table if not exists hub_routes (
  id text primary key,
  project_id text not null references projects (id),
  name text not null,
  zone text not null default '',
  note text not null default '',
  created_at timestamptz not null,
  created_by text not null,
  created_name text not null,
  unique (project_id, name)
);

create table if not exists hub_route_points (
  route_id text not null references hub_routes (id) on delete cascade,
  point_id text not null references hub_points (id) on delete cascade,
  position int not null,
  primary key (route_id, point_id)
);

create table if not exists hub_settings (
  project_id text not null references projects (id),
  module_id text not null,
  key text not null,
  value text not null default '',
  primary key (project_id, module_id, key)
);

create table if not exists hub_groups (
  id text primary key,
  project_id text not null references projects (id),
  module_id text not null,
  name text not null,
  note text not null default '',
  created_at timestamptz not null,
  created_by text not null,
  created_name text not null,
  unique (project_id, module_id, name)
);

create table if not exists hub_spends (
  id text primary key,
  project_id text not null references projects (id),
  budget_id text references hub_budgets (id),
  name text not null,
  month text not null,
  amount numeric,
  note text not null default '',
  created_at timestamptz not null,
  created_by text not null,
  created_name text not null
);

create table if not exists hub_ops_lines (
  id text primary key,
  project_id text not null references projects (id),
  name text not null,
  month text not null,
  note text not null default '',
  created_at timestamptz not null,
  created_by text not null,
  created_name text not null
);

create table if not exists hub_roster (
  id text primary key,
  project_id text not null references projects (id),
  person text not null,
  group_id text references hub_groups (id) on delete set null,
  group_name text not null default '',
  note text not null default '',
  created_at timestamptz not null,
  created_by text not null,
  created_name text not null
);

alter table hub_debts add column if not exists unit_id text references hub_units (id);
alter table hub_tickets add column if not exists unit_id text references hub_units (id);

insert into hub_units (id, project_id, code, name)
select gen_random_uuid()::text, project_id, unit_code, coalesce(max(nullif(unit_name, '')), '')
from hub_debts
where unit_code <> ''
group by project_id, unit_code
on conflict (project_id, code) do update
  set name = case when hub_units.name = '' then excluded.name else hub_units.name end;

insert into hub_units (id, project_id, code, name)
select gen_random_uuid()::text, project_id, unit, ''
from hub_tickets
where unit <> ''
group by project_id, unit
on conflict (project_id, code) do nothing;

update hub_debts as debt
set unit_id = unit.id
from hub_units as unit
where debt.unit_id is null
  and unit.project_id = debt.project_id
  and unit.code = debt.unit_code;

update hub_tickets as ticket
set unit_id = unit.id
from hub_units as unit
where ticket.unit_id is null
  and unit.project_id = ticket.project_id
  and unit.code = ticket.unit;

insert into hub_shifts (id, project_id, code, name, start_label, end_label, note, created_at, created_by, created_name)
select gen_random_uuid()::text, projects.id, shift.code, shift.name, '', '', '', now(), 'u-admin', 'Quản trị Hub'
from projects
cross join (values ('sang', 'Ca sáng'), ('dem', 'Ca đêm')) as shift(code, name)
on conflict (project_id, code) do nothing;

do $$
begin
  if not exists (
    select 1
    from hub_scans as scan
    left join hub_points as point on point.id = scan.point_id
    where point.id is null
  ) then
    begin
      alter table hub_scans
        add constraint hub_scans_point_fk foreign key (point_id) references hub_points (id);
    exception
      when duplicate_object then null;
    end;
  end if;
end $$;

create index if not exists hub_units_project_idx on hub_units (project_id, code);
create index if not exists hub_shifts_project_idx on hub_shifts (project_id, code);
create index if not exists hub_routes_project_idx on hub_routes (project_id);
create index if not exists hub_route_points_point_idx on hub_route_points (point_id);
create index if not exists hub_groups_project_idx on hub_groups (project_id, module_id);
create index if not exists hub_spends_project_idx on hub_spends (project_id, month);
create index if not exists hub_ops_lines_project_idx on hub_ops_lines (project_id, month);
create index if not exists hub_roster_project_idx on hub_roster (project_id);
create index if not exists hub_debts_unit_idx on hub_debts (unit_id);
create index if not exists hub_tickets_unit_idx on hub_tickets (unit_id);

alter table hub_units enable row level security;
alter table hub_shifts enable row level security;
alter table hub_routes enable row level security;
alter table hub_route_points enable row level security;
alter table hub_settings enable row level security;
alter table hub_groups enable row level security;
alter table hub_spends enable row level security;
alter table hub_ops_lines enable row level security;
alter table hub_roster enable row level security;
