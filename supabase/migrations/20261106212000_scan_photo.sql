alter table hub_scans add column if not exists photo_key text;

alter table hub_scans drop constraint if exists hub_scans_photo_key_check;
alter table hub_scans add constraint hub_scans_photo_key_check
  check (photo_key is null or photo_key ~ '^[a-z0-9-]+/[0-9a-f-]{36}\.(jpg|png|webp)$');
