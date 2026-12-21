-- Chạy nhịp kiểm tra tuần tra mỗi 10 phút trong database (pg_cron của Supabase),
-- để cảnh báo vòng thiếu điểm và tự chốt ca kể cả khi không ai mở ứng dụng.
create extension if not exists pg_cron;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'hub-patrol-tick') then
    perform cron.unschedule('hub-patrol-tick');
  end if;
  perform cron.schedule('hub-patrol-tick', '*/10 * * * *', 'select public.hub_patrol_tick()');
end $$;
