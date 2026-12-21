alter table hub_tasks add column if not exists shared boolean not null default false;

do $$
declare
  item record;
begin
  for item in
    select con.conname
    from pg_constraint as con
    join pg_class as rel on rel.oid = con.conrelid
    where rel.relname = 'hub_scans'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%shift%'
  loop
    execute format('alter table hub_scans drop constraint %I', item.conname);
  end loop;
end $$;

alter table hub_scans drop constraint if exists hub_scans_shift_check;
alter table hub_scans add constraint hub_scans_shift_check check (shift in ('sang', 'chieu', 'dem'));

create table if not exists hub_fee_periods (
  project_id text not null references projects (id),
  fee_month text not null,
  opening numeric,
  receivable numeric,
  collected_in_month numeric,
  prepaid_applied numeric,
  remaining numeric,
  primary key (project_id, fee_month)
);

create table if not exists hub_catalog (
  code text primary key,
  name text not null,
  kind text not null default '',
  group_name text not null default '',
  fast_code text not null default '',
  fund text not null default ''
);

alter table hub_fee_periods enable row level security;
alter table hub_catalog enable row level security;

notify pgrst, 'reload schema';
