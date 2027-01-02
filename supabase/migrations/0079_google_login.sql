-- A Google account linked to a login, as a second way in. Matched by Google's permanent id only,
-- never by e-mail. Server routes only.
create table if not exists account_google (
  account_id uuid primary key references accounts(id) on delete cascade,
  google_sub text not null unique,
  email text not null default '',
  linked_at timestamptz not null default now()
);
alter table account_google enable row level security;
revoke all on account_google from anon, authenticated;
notify pgrst, 'reload schema';
