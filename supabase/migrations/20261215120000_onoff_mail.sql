-- Email tự động của Lịch ON/OFF (Memo 5.2.2, 5.3, 6.2): người nhận theo dự án, nhật ký chống gửi trùng,
-- và nhịp gọi máy chủ mỗi 10 phút bằng pg_cron + pg_net.
-- Khóa bí mật của nhịp gọi nằm trong Supabase Vault (tên hub_onoff_notify_secret), không ghi trong tệp này;
-- chưa có khóa thì nhịp chạy không gọi gì.

create table if not exists public.hub_onoff_mail_recipients (
  project_id text primary key,
  bm text[] not null default '{}',
  security text[] not null default '{}',
  engineer text[] not null default '{}',
  division text[] not null default '{}',
  updated_at timestamptz not null default now(),
  updated_by text not null,
  updated_name text not null
);

create table if not exists public.hub_onoff_mail_log (
  key text primary key,
  project_id text not null,
  kind text not null check (kind in ('daily', 'kpi', 'missed', 'fault_a', 'overdue', 'late24')),
  subject text not null default '',
  recipients text[] not null default '{}',
  status text not null check (status in ('sending', 'sent', 'failed')),
  attempts int not null default 1,
  last_error text,
  sent_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists hub_onoff_mail_log_project on public.hub_onoff_mail_log (project_id, updated_at desc);

alter table public.hub_onoff_mail_recipients enable row level security;
alter table public.hub_onoff_mail_log enable row level security;
revoke all on public.hub_onoff_mail_recipients, public.hub_onoff_mail_log from anon, authenticated;
grant all on public.hub_onoff_mail_recipients, public.hub_onoff_mail_log to service_role;

create extension if not exists pg_net;
create extension if not exists pg_cron;

create or replace function public.hub_onoff_mail_ping()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  secret text;
begin
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'hub_onoff_notify_secret' limit 1;
  if secret is null or secret = '' then
    return;
  end if;
  perform net.http_get(
    url := 'https://ops-hub.example.com/api/onoff/notify',
    headers := jsonb_build_object('Authorization', 'Bearer ' || secret),
    timeout_milliseconds := 60000
  );
end $$;
revoke all on function public.hub_onoff_mail_ping() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'hub-onoff-mail') then
    perform cron.unschedule('hub-onoff-mail');
  end if;
  perform cron.schedule('hub-onoff-mail', '*/10 * * * *', 'select public.hub_onoff_mail_ping()');
end $$;
