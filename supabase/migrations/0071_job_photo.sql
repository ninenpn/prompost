-- Applicant profile photo (resized to a small JPEG in the browser). Private bucket; staff see it through signed links.
alter table job_applications add column if not exists photo_path text not null default '';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('job-photos', 'job-photos', false, 1048576, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
