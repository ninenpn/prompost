-- Job applications: public forms at /jobs/editor and /jobs/creator write here through a
-- server route (service role). The owner and staff with the "recruit" permission read and
-- manage them in the app (/recruit). Nothing here is exposed to the browser client / proxy.

create table if not exists job_openings (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  role text not null check (role in ('editor', 'creator')),
  is_open boolean not null default true,
  intro text not null default '',              -- shown on the form's first page; '' = built-in text
  updated_at timestamptz not null default now(),
  primary key (workspace_id, role)
);
alter table job_openings enable row level security;
revoke all on job_openings from anon, authenticated;

create table if not exists job_applications (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  ref_no serial,                               -- short number to quote in LINE
  role text not null check (role in ('editor', 'creator')),
  full_name text not null,
  nickname text not null default '',
  age int,
  phone text not null,                         -- normalized 0XXXXXXXXX
  line_id text not null default '',
  line_key text not null default '',           -- lower-case LINE ID without @ / spaces, for duplicate checks
  province text not null default '',
  vehicle text not null default '',
  phone_model text not null default '',
  edit_device text not null default '',
  start_when text not null default '',
  expected_salary text not null default '',
  answers jsonb not null default '{}'::jsonb,  -- step-2 answers per role (see src/lib/jobs.ts)
  consent boolean not null default false,
  utm text not null default '',
  status text not null default 'new' check (status in ('new', 'interview', 'interviewed', 'test', 'hired', 'rejected', 'withdrawn')),
  interview_at timestamptz,
  score int check (score between 1 and 5),
  interview_note text not null default '',
  test_brief_url text not null default '',
  test_result_url text not null default '',
  test_result text not null default '',
  history jsonb not null default '[]'::jsonb,  -- [{at, by, from, to}]
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- one application per person across both roles
create unique index if not exists job_applications_phone_key on job_applications (workspace_id, phone);
create unique index if not exists job_applications_line_key on job_applications (workspace_id, line_key) where line_key <> '';
create index if not exists job_applications_ws_idx on job_applications (workspace_id, role, created_at);
alter table job_applications enable row level security;
revoke all on job_applications from anon, authenticated;
drop trigger if exists job_applications_ws_immutable on job_applications;
create trigger job_applications_ws_immutable before update on job_applications for each row execute function ws_immutable();
