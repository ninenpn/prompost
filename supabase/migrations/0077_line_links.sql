-- Personal LINE notifications through our Official Account: who has linked which chat, one-time
-- link codes, and the queue of messages (so nothing is sent twice and failed sends are retried).
-- Server routes only. Also the per-client switches used by these messages.
alter table clients add column if not exists line_notify boolean not null default false;
alter table clients add column if not exists needs_4k boolean not null default false;

create table if not exists line_links (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  staff_id uuid references staff(id) on delete cascade,
  client_id uuid references clients(id) on delete cascade,
  chat_type text not null check (chat_type in ('user', 'group')),
  chat_id text not null,
  active boolean not null default true,
  linked_at timestamptz not null default now(),
  check ((staff_id is null) <> (client_id is null))
);
create unique index if not exists line_links_staff_key on line_links (workspace_id, staff_id) where active and staff_id is not null;
create unique index if not exists line_links_client_key on line_links (workspace_id, client_id) where active and client_id is not null;
create index if not exists line_links_chat_idx on line_links (chat_id);

create table if not exists line_link_codes (
  code_hash text primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  staff_id uuid references staff(id) on delete cascade,
  client_id uuid references clients(id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  check ((staff_id is null) <> (client_id is null))
);

create table if not exists line_outbox (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  link_id uuid not null references line_links(id) on delete cascade,
  task_id uuid references tasks(id) on delete cascade,
  kind text not null,
  dedupe_key text not null,
  stage_key text not null default '',  -- tasks.stage_at when queued: a message about a stage the clip left is dropped
  body text not null,
  status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'skipped', 'failed')),
  send_after timestamptz not null default now(),
  attempts int not null default 0,
  error text not null default '',
  retry_key uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz,
  unique (workspace_id, dedupe_key)
);
create index if not exists line_outbox_due_idx on line_outbox (send_after) where status in ('queued', 'sending');

do $$
declare t text;
begin
  foreach t in array array['line_links', 'line_link_codes', 'line_outbox'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('drop trigger if exists %I on %I', t || '_ws_immutable', t);
    execute format('create trigger %I before update on %I for each row execute function ws_immutable()', t || '_ws_immutable', t);
  end loop;
end $$;

-- hand out due messages so that two senders never take the same one
create or replace function claim_line_outbox(max_rows int) returns setof line_outbox language sql as $$
  update line_outbox o set status = 'sending', claimed_at = now(), attempts = o.attempts + 1
  where o.id in (
    select id from line_outbox
    where (status = 'queued' and send_after <= now()) or (status = 'sending' and claimed_at < now() - interval '10 minutes')
    order by send_after limit max_rows for update skip locked
  )
  returning o.*;
$$;
revoke all on function claim_line_outbox(int) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function claim_line_outbox(int) to service_role;
  end if;
end $$;

-- every 5 minutes: ask the app to send what is due. The secret comes from Supabase Vault
-- (name "cron_secret", the same value as CRON_SECRET in Vercel); without it nothing is called.
do $$
begin
  create extension if not exists pg_cron;
  create extension if not exists pg_net;
  perform cron.schedule('prompost-line-outbox', '*/5 * * * *', $job$
    select net.http_post(url := 'https://prompost.app/api/cron/line-outbox', headers := jsonb_build_object('Authorization', 'Bearer ' || s.decrypted_secret))
    from vault.decrypted_secrets s where s.name = 'cron_secret'
  $job$);
  perform cron.schedule('prompost-line-digest', '5 * * * *', $job$
    select net.http_get(url := 'https://prompost.app/api/cron/line-digest', headers := jsonb_build_object('Authorization', 'Bearer ' || s.decrypted_secret))
    from vault.decrypted_secrets s where s.name = 'cron_secret'
  $job$);
exception when others then
  raise notice 'LINE cron not set up: %', sqlerrm;
end $$;

notify pgrst, 'reload schema';
