-- When a clip arrived at its current stage (sent to the client, sent back for changes,
-- approved), so the team can see what is running late. Set by the database on every change
-- of stage. Clips already in a stage get the best date we have, marked as approximate.
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tasks' and column_name = 'stage_at') then
    alter table tasks add column stage_at timestamptz;
    alter table tasks add column stage_at_approx boolean not null default false;
    -- last time the clip was touched: the real date is this or earlier
    update tasks set stage_at = updated_at, stage_at_approx = true where type in ('pending', 'approved', 'edit') and updated_at is not null;
  end if;
end $$;

create or replace function set_task_stage_at() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' or new.type is distinct from old.type or new.revision_count > old.revision_count then
    new.stage_at := now();
    new.stage_at_approx := false;
  end if;
  return new;
end $$;
drop trigger if exists tasks_stage_at on tasks;
create trigger tasks_stage_at before insert or update on tasks for each row execute function set_task_stage_at();
