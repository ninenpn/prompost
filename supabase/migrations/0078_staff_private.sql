-- Personal details and identity documents of team members, for contracts and payments.
-- Server routes only: the person themself and the owner. Bank fields stay on `staff`.
create table if not exists staff_private (
  staff_id uuid primary key references staff(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  legal_name text not null default '',
  id_number text not null default '',
  birth_date date,
  id_address text not null default '',
  current_address text not null default '',
  emergency_name text not null default '',
  emergency_relation text not null default '',
  emergency_phone text not null default '',
  status text not null default 'draft' check (status in ('draft', 'submitted', 'verified', 'returned')),
  return_reason text not null default '',
  consent_at timestamptz,
  submitted_at timestamptz,
  verified_at timestamptz,
  verified_by uuid references staff(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists staff_documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  staff_id uuid not null references staff(id) on delete cascade,
  kind text not null check (kind in ('id_card', 'bank_book', 'house_reg', 'other')),
  path text not null,
  name text not null default '',
  mime text not null,
  size int not null,
  uploaded_at timestamptz not null default now()
);
create index if not exists staff_documents_staff_idx on staff_documents (staff_id);

-- who opened whose papers
create table if not exists staff_doc_views (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  staff_id uuid not null,
  viewer_id uuid not null,
  doc_id uuid,
  action text not null,
  at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['staff_private', 'staff_documents', 'staff_doc_views'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('drop trigger if exists %I on %I', t || '_ws_immutable', t);
    execute format('create trigger %I before update on %I for each row execute function ws_immutable()', t || '_ws_immutable', t);
  end loop;
end $$;

-- a changed bank account has to be checked again, wherever it was changed from
create or replace function staff_bank_unverifies() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.bank_name, new.bank_account_no, new.bank_account_name) is distinct from (old.bank_name, old.bank_account_no, old.bank_account_name) then
    update staff_private set status = 'draft', updated_at = now() where staff_id = new.id and status in ('submitted', 'verified');
  end if;
  return new;
end $$;
drop trigger if exists staff_bank_unverify on staff;
create trigger staff_bank_unverify after update on staff for each row execute function staff_bank_unverifies();

insert into storage.buckets (id, name, public)
values ('staff-docs', 'staff-docs', false)
on conflict (id) do update set public = false;

notify pgrst, 'reload schema';
