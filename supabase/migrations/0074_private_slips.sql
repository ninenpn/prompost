-- Transaction slips: private. The app opens them through /api/slips (login + ledger permission,
-- short-lived link); the old public addresses stop working. The policies were already dropped on the
-- live database by supabase/lockdown, this covers a database built from the migrations alone.
update storage.buckets set public = false where id = 'slips';
drop policy if exists "slips open read" on storage.objects;
drop policy if exists "slips open insert" on storage.objects;
