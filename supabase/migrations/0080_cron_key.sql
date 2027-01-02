-- The scheduled jobs (0077) get their own key, made up by the database itself, so nobody has to
-- copy CRON_SECRET into Supabase. Server only; it opens nothing but the two LINE cron endpoints.
create table if not exists cron_key (
  one boolean primary key default true check (one),
  key text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  last_used_at timestamptz
);
alter table cron_key enable row level security;
revoke all on cron_key from anon, authenticated;
insert into cron_key (one) values (true) on conflict do nothing;

do $$
declare n int;
begin
  perform cron.schedule('prompost-line-outbox', '*/5 * * * *', $job$
    select net.http_post(url := 'https://prompost.app/api/cron/line-outbox', headers := jsonb_build_object('Authorization', 'Bearer ' || k.key))
    from public.cron_key k
  $job$);
  perform cron.schedule('prompost-line-digest', '5 * * * *', $job$
    select net.http_get(url := 'https://prompost.app/api/cron/line-digest', headers := jsonb_build_object('Authorization', 'Bearer ' || k.key))
    from public.cron_key k
  $job$);
  execute 'select count(*) from cron.job where jobname like ''prompost-%''' into n;
  raise notice 'LINE cron jobs scheduled: %', n;
exception when others then
  raise notice 'LINE cron not set up: %', sqlerrm;
end $$;

notify pgrst, 'reload schema';
