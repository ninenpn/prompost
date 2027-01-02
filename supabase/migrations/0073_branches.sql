-- Branches (สาขา) and the client's own status.
--
--   * a client belongs to one branch (or none); a staff member belongs to one branch, or none = sees
--     every branch (head office). Nothing is assigned here, so nobody's view changes until the owner does.
--   * every row that hangs off a client carries the client's branch_id, kept by the database, so the
--     /api/sb proxy and the server routes can limit a branch's staff with one plain filter — the same
--     way workspace_id works.
--   * clients.lifecycle: '' = worked out from the clips; otherwise set by hand
--     (active / finished = one package only, done / ended = did not renew)

create table if not exists branches (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create unique index if not exists branches_ws_name_key on branches (workspace_id, lower(trim(name)));
alter table branches enable row level security;
revoke all on branches from anon, authenticated;
drop trigger if exists branches_ws_immutable on branches;
create trigger branches_ws_immutable before update on branches for each row execute function ws_immutable();

-- no "on delete set null": a staff member who lost their branch would suddenly see every client.
-- A branch can be deleted only once nobody and nothing is in it.
alter table staff add column if not exists branch_id uuid references branches(id);
alter table clients add column if not exists branch_id uuid references branches(id);
create index if not exists clients_branch_idx on clients (branch_id);
create index if not exists staff_branch_idx on staff (branch_id);

alter table clients add column if not exists lifecycle text not null default '';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'clients_lifecycle_check') then
    alter table clients add constraint clients_lifecycle_check check (lifecycle in ('', 'active', 'finished', 'ended'));
  end if;
end $$;

-- a branch must be in the same workspace as the row (rebuild the reference checks, as in 0064)
do $$
declare
  t record;
begin
  for t in
    select c.conrelid::regclass::text as tbl,
           string_agg(format('%L,%L,%L', c.confrelid::regclass::text, a.attname, fa.attname), ',') as pairs
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    join pg_attribute fa on fa.attrelid = c.confrelid and fa.attnum = c.confkey[1]
    where c.contype = 'f'
      and array_length(c.conkey, 1) = 1
      and c.connamespace = 'public'::regnamespace
      and a.attname <> 'workspace_id'
      and c.conrelid::regclass::text in ('clients', 'staff')
      and exists (select 1 from information_schema.columns x where x.table_schema = 'public' and x.table_name = c.confrelid::regclass::text and x.column_name = 'workspace_id')
    group by c.conrelid
  loop
    execute format('drop trigger if exists %I on %I', t.tbl || '_ws_refs', t.tbl);
    execute format('create trigger %I before insert or update on %I for each row execute function ws_check_refs(%s)', t.tbl || '_ws_refs', t.tbl, t.pairs);
  end loop;
end $$;

-- Moving a client to another branch must also move its signed contracts and its entries in locked
-- months: branch_id is bookkeeping, not part of what was signed or closed.
create or replace function contracts_block_signed_changes() returns trigger
language plpgsql as $$
begin
  if old.status = 'signed' then
    if tg_op = 'UPDATE'
       and (to_jsonb(new) - 'estamp_ref' - 'pdf_path' - 'branch_id') = (to_jsonb(old) - 'estamp_ref' - 'pdf_path' - 'branch_id') then
      return new;
    end if;
    raise exception 'a signed contract cannot be changed or deleted';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create or replace function accounting_month_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare
  ws uuid;
  d date;
begin
  if tg_op = 'UPDATE' and (to_jsonb(new) - 'branch_id') = (to_jsonb(old) - 'branch_id') then
    return new;
  end if;
  if tg_op in ('UPDATE', 'DELETE') then
    ws := old.workspace_id; d := old.occurred_at;
    if ws is not null and exists (select 1 from accounting_locks l where l.workspace_id = ws and l.month = to_char(d, 'YYYY-MM') and (l.unlocked_until is null or l.unlocked_until < now())) then
      raise exception 'MONTH_LOCKED:%', to_char(d, 'YYYY-MM');
    end if;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    ws := new.workspace_id; d := new.occurred_at;
    if ws is not null and exists (select 1 from accounting_locks l where l.workspace_id = ws and l.month = to_char(d, 'YYYY-MM') and (l.unlocked_until is null or l.unlocked_until < now())) then
      raise exception 'MONTH_LOCKED:%', to_char(d, 'YYYY-MM');
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

-- a row takes its client's branch; without a client (a general expense, a team note) it keeps its own
create or replace function branch_from_client() returns trigger language plpgsql as $$
begin
  if tg_table_name = 'task_revisions' then
    select branch_id into new.branch_id from tasks where id = new.task_id;
  elsif new.client_id is not null then
    select branch_id into new.branch_id from clients where id = new.client_id;
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  for t in select unnest(array['ai_runs','client_ci','client_context','client_notes','client_packages','contracts','invoices',
    'notes','queues','quotations','receipts','round_files','tasks','task_revisions','transactions']) loop
    execute format('alter table %I add column if not exists branch_id uuid', t);
    execute format('drop trigger if exists %I on %I', t || '_branch', t);
    execute format('create trigger %I before insert or update on %I for each row execute function branch_from_client()', t || '_branch', t);
  end loop;
end $$;

create or replace function clients_move_branch() returns trigger language plpgsql as $$
declare t text;
begin
  foreach t in array array['ai_runs','client_ci','client_context','client_notes','client_packages','contracts','invoices',
    'notes','queues','quotations','receipts','round_files','tasks','transactions'] loop
    execute format('update %I set branch_id = $1 where client_id = $2', t) using new.branch_id, new.id;
  end loop;
  update task_revisions set branch_id = new.branch_id where task_id in (select id from tasks where client_id = new.id);
  return null;
end $$;
drop trigger if exists clients_move_branch on clients;
create trigger clients_move_branch after update of branch_id on clients
  for each row when (old.branch_id is distinct from new.branch_id) execute function clients_move_branch();

create or replace function tasks_move_revisions() returns trigger language plpgsql as $$
begin
  update task_revisions set branch_id = new.branch_id where task_id = new.id;
  return null;
end $$;
drop trigger if exists tasks_move_revisions on tasks;
create trigger tasks_move_revisions after update of client_id on tasks
  for each row when (old.client_id is distinct from new.client_id) execute function tasks_move_revisions();

notify pgrst, 'reload schema';
