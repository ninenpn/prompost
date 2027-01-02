-- ค้นหาไอเดีย (/research): one row per search, channel report or content plan. The page queues a job;
-- a worker on another machine (it needs ffmpeg / Whisper, which Vercel can't run) claims it through
-- /api/ai/research and sends the result back. Server routes only (service role), like job_applications.
create table if not exists research_jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  client_id uuid references clients(id) on delete set null,
  created_by uuid references staff(id) on delete set null,
  kind text not null check (kind in ('search', 'channel', 'plan')),
  title text not null,
  brief jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed', 'cancelled')),
  progress jsonb not null default '[]'::jsonb,   -- [{step, label, state, note, secs}]
  summary jsonb not null default '{}'::jsonb,    -- {headline, clips, covers}: what the list shows without loading result
  result jsonb,
  error text not null default '',
  starred boolean not null default false,
  started_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()  -- also the worker's heartbeat while running
);
create index if not exists research_jobs_ws_idx on research_jobs (workspace_id, created_at desc);
create index if not exists research_jobs_active_idx on research_jobs (created_at) where status in ('queued', 'running');
alter table research_jobs enable row level security;
revoke all on research_jobs from anon, authenticated;

drop trigger if exists research_jobs_ws_immutable on research_jobs;
create trigger research_jobs_ws_immutable before update on research_jobs for each row execute function ws_immutable();
drop trigger if exists research_jobs_ws_parent on research_jobs;
create trigger research_jobs_ws_parent before insert or update on research_jobs
  for each row execute function ws_from_parent('clients', 'client_id', 'staff', 'created_by');

-- frame sheets of the analysed clips; staff see them through signed links
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('research', 'research', false, 3145728, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
