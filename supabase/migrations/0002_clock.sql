-- The clock: reminders, no-show alerts and expired offers. It wakes the server only when there is something to do,
-- which keeps a free project well inside its limits.
create extension if not exists pg_cron;
create extension if not exists pg_net;

create function private.wake() returns void language plpgsql security definer set search_path = '' as $$
declare tz text; n timestamp; base text; k text; begin
  select coalesce((select value ->> 'timezone' from public.settings where key = 'general' limit 1), 'Asia/Kolkata') into tz;
  n := now() at time zone tz;
  if exists (select 1 from public.notices where push = 'pending' and created_at between now() - interval '1 day' and now() - interval '1 minute')
    or exists (select 1 from public.offers where status = 'offered')
    or exists (select 1 from public.sessions s join public.exams e on e.id = s.exam_id where e.status = 'published' and s.status = 'scheduled' and s.date = n::date
               and n between s.date + s.start_time - interval '4 hours' and s.date + s.end_time)
    or (extract(minute from n)::int % 15 < 5 and exists (select 1 from public.sessions s join public.exams e on e.id = s.exam_id where e.status = 'published' and s.status = 'scheduled' and s.date >= n::date))
  then
    select value into base from public.app_secrets where key = 'api_url';
    select value into k from public.app_secrets where key = 'clock_key';
    if base is not null then
      perform net.http_post(url := base, body := '{"action":"tick"}'::jsonb, headers := jsonb_build_object('content-type', 'application/json', 'x-clock-key', k), timeout_milliseconds := 30000);
    end if;
  end if;
end $$;
revoke execute on function private.wake() from public, anon, authenticated;
insert into public.app_secrets (key, value) values ('api_url', 'https://xojsjyzyrcgqgrysjnbg.supabase.co/functions/v1/api');
select cron.schedule('exam-duty-clock', '*/5 * * * *', 'select private.wake()');
-- Keep the scheduler's own log small.
select cron.schedule('exam-duty-tidy', '17 3 * * *', $$delete from cron.job_run_details where end_time < now() - interval '3 days'$$);
