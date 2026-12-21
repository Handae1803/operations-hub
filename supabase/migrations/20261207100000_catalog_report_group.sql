-- Report group and change note from the official budget catalog (sheet Danh mục mã, columns H and K).
alter table hub_catalog add column if not exists report_group text not null default '';
alter table hub_catalog add column if not exists change_note text not null default '';

notify pgrst, 'reload schema';
