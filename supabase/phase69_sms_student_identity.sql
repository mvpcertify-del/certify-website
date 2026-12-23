set search_path = sms, public, extensions;

-- Student identity documents: ID number, birth certificate, parents' family record (ikhraj qaid), passport.
-- Kept apart from students so that only the school office (not teachers, parents or students) can read them.
create table if not exists student_identity (
  student_id uuid primary key references students(id) on delete cascade,
  school_id uuid not null references schools(id) on delete cascade,
  national_id text,
  birth_cert_no text,
  birth_cert_path text,
  family_record_no text,
  family_record_path text,
  passport_no text,
  passport_path text,
  updated_at timestamptz not null default now()
);
alter table student_identity enable row level security;

drop policy if exists office_student_identity on student_identity;
create policy office_student_identity on student_identity for all to authenticated
  using (school_id = auth_school_id() and has_role('super_admin','school_admin','registrar'))
  with check (school_id = auth_school_id() and has_role('super_admin','school_admin','registrar')
              and exists (select 1 from students s where s.id = student_id and s.school_id = auth_school_id()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('sms-identity', 'sms-identity', false, 10485760, array['application/pdf','image/png','image/jpeg'])
on conflict (id) do nothing;

drop policy if exists "sms office identity files" on storage.objects;
create policy "sms office identity files" on storage.objects for all to authenticated
  using (bucket_id = 'sms-identity' and (storage.foldername(name))[1] = auth_school_id()::text and has_role('super_admin','school_admin','registrar'))
  with check (bucket_id = 'sms-identity' and (storage.foldername(name))[1] = auth_school_id()::text and has_role('super_admin','school_admin','registrar'));
