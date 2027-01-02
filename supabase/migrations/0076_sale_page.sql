-- The public price page (/pricing): each branch (สาขา) has its own monthly package prices and
-- details, and visitors leave a phone number so the team can call back. Both are read and
-- written through server routes only.
alter table branches add column if not exists sale_visible boolean not null default false;
alter table branches add column if not exists sale_price_20 int check (sale_price_20 > 0);
alter table branches add column if not exists sale_price_30 int check (sale_price_30 > 0);
alter table branches add column if not exists sale_info text not null default '';

-- the areas we serve today; only when the owner has not created any branch yet
insert into branches (workspace_id, name, sort_order, sale_visible)
select w.id, a.name, a.n, true
from workspaces w
cross join (values ('กรุงเทพ', 1), ('ชลบุรี', 2), ('พัทยา', 3), ('ขอนแก่น', 4), ('โคราช', 5)) as a(name, n)
where w.id = '00000000-0000-4000-8000-000000000001'
  and not exists (select 1 from branches b where b.workspace_id = w.id);

create table if not exists sale_leads (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  area_id uuid references branches(id) on delete set null,
  area_name text not null default '',
  name text not null,
  business_name text not null default '',
  phone text not null,
  line_id text not null default '',
  package int not null default 0 check (package in (0, 20, 30)),
  business_type text not null default '',
  call_time text not null default '',
  consent boolean not null default false,
  status text not null default 'new' check (status in ('new', 'contacted', 'won', 'lost')),
  admin_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists sale_leads_ws_idx on sale_leads (workspace_id, created_at desc);
alter table sale_leads enable row level security;
revoke all on sale_leads from anon, authenticated;
drop trigger if exists sale_leads_ws_immutable on sale_leads;
create trigger sale_leads_ws_immutable before update on sale_leads for each row execute function ws_immutable();

notify pgrst, 'reload schema';
