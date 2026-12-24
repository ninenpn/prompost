-- Event evaluation forms (public at /feedback/<event>, opened from a QR code). Questions live in
-- src/lib/feedback.ts. Written and read only through server routes (service role), like job_applications,
-- but in its own tables so it can move out of the recruiting page later.

create table if not exists event_forms (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  event text not null,
  is_open boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (workspace_id, event)
);
alter table event_forms enable row level security;
revoke all on event_forms from anon, authenticated;

create table if not exists event_feedback (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  event text not null,
  client_key uuid not null,                    -- made in the browser: a retry on bad signal can't save twice
  name text not null default '',               -- optional
  team text not null default '',               -- optional
  answers jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create unique index if not exists event_feedback_client_key on event_feedback (workspace_id, event, client_key);
create index if not exists event_feedback_ws_idx on event_feedback (workspace_id, event, created_at);
alter table event_feedback enable row level security;
revoke all on event_feedback from anon, authenticated;
drop trigger if exists event_feedback_ws_immutable on event_feedback;
create trigger event_feedback_ws_immutable before update on event_feedback for each row execute function ws_immutable();
