alter table hub_import_batches drop constraint if exists hub_import_batches_kind_check;
alter table hub_import_batches add constraint hub_import_batches_kind_check check (kind in ('budget', 'spend', 'debt'));
