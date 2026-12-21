-- Budget code catalog with parent/child codes (mã mẹ / mã con).
-- Group rows (is_group = true) have no parent; detailed codes point to their group in parent_code.
-- A group may also carry budget lines directly when the catalog lists it as a detailed code too (e.g. ER).
alter table hub_catalog add column if not exists parent_code text not null default '';
alter table hub_catalog add column if not exists name_en text not null default '';
alter table hub_catalog add column if not exists is_group boolean not null default false;
alter table hub_catalog add column if not exists sort_order integer not null default 0;
create index if not exists hub_catalog_parent_idx on hub_catalog (parent_code);

notify pgrst, 'reload schema';
