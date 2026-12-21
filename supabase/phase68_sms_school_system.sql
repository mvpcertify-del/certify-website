-- =====================================================================
-- Certify.cx School Management System: ONE-TIME SETUP (run once in the Supabase SQL editor)
-- Creates the separate schema "sms". It does not change or read any existing Certify.cx table.
-- Do not run twice. It also makes the Supabase API serve the "sms" schema.
-- =====================================================================

-- =====================================================================
-- Certify.cx CMS - 0001 schema
-- Multi-tenant (one row in `schools` per school). Every business table
-- carries school_id; RLS (0002) scopes every query to the caller's school.
-- Money: every amount is stored as TWO parts (USD part + LBP part) because
-- Lebanese schools bill in both. The parts are settled independently.
-- =====================================================================

create schema if not exists sms;
set search_path = sms, public, extensions;

-- Same roles Supabase gives "public": the API roles can reach the schema, RLS decides the rows.
grant usage on schema sms to anon, authenticated, service_role;
alter default privileges in schema sms grant all on tables to anon, authenticated, service_role;
alter default privileges in schema sms grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema sms grant all on functions to anon, authenticated, service_role;

create extension if not exists pgcrypto with schema extensions;

create type user_role as enum (
  'super_admin', 'school_admin', 'accountant', 'registrar', 'quality_manager',
  'teacher', 'parent', 'student', 'driver'
);

-- ---------------------------------------------------------------- tenants
create table schools (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_ar text,
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  country text not null default 'LB',
  timezone text not null default 'Asia/Beirut',
  default_locale text not null default 'en' check (default_locale in ('en','ar','fr')),
  lbp_rate numeric(14,2) not null default 89500,        -- LBP per 1 USD, admin-maintained
  pass_mark numeric(5,2) not null default 50,
  logo_path text,
  address text,
  phone text,
  email text,
  settings jsonb not null default '{}'::jsonb,           -- nssf rates, mehe code, branding, feature flags
  created_at timestamptz not null default now()
);

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  school_id uuid references schools(id) on delete cascade,
  role user_role not null,
  full_name text not null,
  full_name_ar text,
  email text,
  phone text,
  whatsapp text,
  locale text not null default 'en' check (locale in ('en','ar','fr')),
  avatar_path text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index on profiles(school_id, role);

-- ----------------------------------------------------------- academic core
create table academic_years (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  name text not null,
  starts_on date not null,
  ends_on date not null,
  is_current boolean not null default false,
  check (ends_on > starts_on)
);
create unique index on academic_years(school_id) where is_current;

create table terms (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  academic_year_id uuid not null references academic_years(id) on delete cascade,
  name text not null,
  starts_on date not null,
  ends_on date not null,
  check (ends_on > starts_on)
);

create table grade_levels (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  name text not null,
  name_ar text,
  ord int not null default 0
);

create table classes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  academic_year_id uuid references academic_years(id) on delete set null,
  grade_level_id uuid references grade_levels(id) on delete set null,
  name text not null,
  homeroom_teacher_id uuid,                              -- fk added after teachers
  capacity int not null default 30
);
create index on classes(school_id);

create table subjects (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  name text not null,
  name_ar text,
  code text
);

create table teachers (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  profile_id uuid unique references profiles(id) on delete set null,
  full_name text not null,
  employee_no text,
  phone text,
  email text,
  hire_date date,
  qualification text,
  status text not null default 'active' check (status in ('active','on_leave','left'))
);
create table teacher_compensation (                       -- kept apart from teachers: salaries are not visible to parents/teachers
  teacher_id uuid primary key references teachers(id) on delete cascade,
  school_id uuid not null references schools(id) on delete cascade,
  base_salary_usd numeric(12,2) not null default 0,
  base_salary_lbp numeric(16,0) not null default 0
);
create index on teachers(school_id);
alter table classes add constraint classes_homeroom_fk foreign key (homeroom_teacher_id) references teachers(id) on delete set null;

create table class_subjects (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  class_id uuid not null references classes(id) on delete cascade,
  subject_id uuid not null references subjects(id) on delete cascade,
  teacher_id uuid references teachers(id) on delete set null,
  weekly_periods int not null default 3,
  unique (class_id, subject_id)
);

create table timetable_slots (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  class_id uuid not null references classes(id) on delete cascade,
  subject_id uuid not null references subjects(id) on delete cascade,
  teacher_id uuid references teachers(id) on delete set null,
  weekday int not null check (weekday between 1 and 7),   -- 1 = Monday
  starts_at time not null,
  ends_at time not null,
  room text,
  check (ends_at > starts_at)
);
create index on timetable_slots(school_id, class_id, weekday);
-- a teacher cannot be in two places, a class cannot have two lessons at once
create extension if not exists btree_gist with schema extensions;
alter table timetable_slots add constraint no_class_overlap exclude using gist (
  class_id with =, weekday with =, tsrange(('2000-01-01'::date + starts_at), ('2000-01-01'::date + ends_at)) with &&
);
alter table timetable_slots add constraint no_teacher_overlap exclude using gist (
  teacher_id with =, weekday with =, tsrange(('2000-01-01'::date + starts_at), ('2000-01-01'::date + ends_at)) with &&
) where (teacher_id is not null);

-- ------------------------------------------------- bus (declared before students)
create table bus_routes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  name text not null,
  monthly_fee_usd numeric(10,2) not null default 0
);
create table bus_stops (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  route_id uuid not null references bus_routes(id) on delete cascade,
  name text not null,
  lat double precision not null,
  lng double precision not null,
  ord int not null default 0
);

-- --------------------------------------------------------- people: students
create table students (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  profile_id uuid unique references profiles(id) on delete set null,   -- student login (optional)
  student_no text,
  first_name text not null,
  last_name text not null,
  first_name_ar text,
  last_name_ar text,
  dob date,
  gender text check (gender in ('male','female')),
  class_id uuid references classes(id) on delete set null,
  grade_level_id uuid references grade_levels(id) on delete set null,
  bus_stop_id uuid references bus_stops(id) on delete set null,
  status text not null default 'active' check (status in ('active','graduated','withdrawn','suspended')),
  medical_notes text,
  enrolled_on date default current_date,
  created_at timestamptz not null default now()
);
create index on students(school_id, class_id);
create unique index on students(school_id, student_no) where student_no is not null;

create table guardians (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  profile_id uuid unique references profiles(id) on delete set null,
  full_name text not null,
  phone text,
  whatsapp text,
  email text,
  locale text not null default 'ar' check (locale in ('en','ar','fr')),
  occupation text
);
create index on guardians(school_id);

create table student_guardians (
  student_id uuid not null references students(id) on delete cascade,
  guardian_id uuid not null references guardians(id) on delete cascade,
  school_id uuid not null references schools(id) on delete cascade,
  relation text not null default 'parent',
  is_primary boolean not null default false,
  can_pay boolean not null default true,
  primary key (student_id, guardian_id)
);

create table admissions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  applicant_name text not null,
  dob date,
  gender text check (gender in ('male','female')),
  grade_level_id uuid references grade_levels(id) on delete set null,
  previous_school text,
  guardian_name text not null,
  guardian_phone text not null,
  guardian_email text,
  guardian_locale text not null default 'ar',
  notes text,
  status text not null default 'new' check (status in ('new','review','interview','accepted','rejected','enrolled')),
  interview_at timestamptz,
  score numeric(5,2),
  student_id uuid references students(id) on delete set null,
  last_touched_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index on admissions(school_id, status);

-- ---------------------------------------------------------------- attendance
create table attendance (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  student_id uuid not null references students(id) on delete cascade,
  class_id uuid references classes(id) on delete set null,
  date date not null default current_date,
  status text not null check (status in ('present','absent','late','excused')),
  note text,
  marked_by uuid references profiles(id) on delete set null,
  marked_at timestamptz not null default now(),
  unique (student_id, date)
);
create index on attendance(school_id, date);
create index on attendance(class_id, date);

create table teacher_leaves (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  teacher_id uuid not null references teachers(id) on delete cascade,
  from_date date not null,
  to_date date not null,
  reason text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  substitute_teacher_id uuid references teachers(id) on delete set null,
  created_at timestamptz not null default now(),
  check (to_date >= from_date)
);

-- --------------------------------------------------------- learning / grading
create table assignments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  class_subject_id uuid not null references class_subjects(id) on delete cascade,
  title text not null,
  description text,
  due_at timestamptz not null,
  max_score numeric(6,2) not null default 100 check (max_score > 0),
  file_path text,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on assignments(school_id, class_subject_id);

create table submissions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  assignment_id uuid not null references assignments(id) on delete cascade,
  student_id uuid not null references students(id) on delete cascade,
  content text,
  file_path text,
  submitted_at timestamptz not null default now(),
  score numeric(6,2),
  feedback text,
  graded_at timestamptz,
  unique (assignment_id, student_id)
);

create table exams (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  class_subject_id uuid not null references class_subjects(id) on delete cascade,
  term_id uuid references terms(id) on delete set null,
  name text not null,
  exam_date date,
  max_score numeric(6,2) not null default 100 check (max_score > 0),
  weight numeric(5,2) not null default 1
);
create index on exams(school_id, class_subject_id);

create table results (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  exam_id uuid not null references exams(id) on delete cascade,
  student_id uuid not null references students(id) on delete cascade,
  score numeric(6,2),
  remarks text,
  entered_by uuid references profiles(id) on delete set null,
  unique (exam_id, student_id)
);
create index on results(student_id);

create table report_cards (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  student_id uuid not null references students(id) on delete cascade,
  term_id uuid not null references terms(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,               -- computed snapshot (subjects, averages, rank, attendance)
  teacher_comment text,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  unique (student_id, term_id)
);

create table certificates (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  student_id uuid not null references students(id) on delete cascade,
  kind text not null check (kind in ('enrollment','good_conduct','transfer','graduation','attendance','other')),
  number text,
  issued_on date not null default current_date,
  issued_by uuid references profiles(id) on delete set null,
  notes text
);

-- ------------------------------------------------------------------- finance
create table fee_structures (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  academic_year_id uuid references academic_years(id) on delete set null,
  grade_level_id uuid references grade_levels(id) on delete set null,
  name text not null,
  amount_usd numeric(12,2) not null default 0,
  amount_lbp numeric(16,0) not null default 0,
  installments int not null default 1 check (installments between 1 and 12),
  first_due_on date,
  interval_days int not null default 30
);

create sequence invoice_seq start 1000;
create sequence receipt_seq start 1000;

create table invoices (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  number text not null default ('INV-' || to_char(now(),'YY') || '-' || nextval('invoice_seq')),
  student_id uuid not null references students(id) on delete cascade,
  fee_structure_id uuid references fee_structures(id) on delete set null,
  title text not null,
  installment_no int not null default 1,
  due_on date not null,
  amount_usd numeric(12,2) not null default 0 check (amount_usd >= 0),
  amount_lbp numeric(16,0) not null default 0 check (amount_lbp >= 0),
  discount_usd numeric(12,2) not null default 0,
  paid_usd numeric(12,2) not null default 0,
  paid_lbp numeric(16,0) not null default 0,
  status text not null default 'open' check (status in ('draft','open','partial','paid','overdue','void')),
  notes text,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on invoices(school_id, status, due_on);
create index on invoices(student_id);
create unique index on invoices(school_id, number);

create table payments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  invoice_id uuid not null references invoices(id) on delete cascade,
  receipt_no text not null default ('RCT-' || to_char(now(),'YY') || '-' || nextval('receipt_seq')),
  currency text not null check (currency in ('USD','LBP')),
  amount numeric(16,2) not null check (amount > 0),
  method text not null default 'cash' check (method in ('cash','card','omt','whish','bank','online','cheque')),
  reference text,
  provider_ref text unique,                               -- e.g. Stripe payment_intent id (idempotency)
  received_at timestamptz not null default now(),
  recorded_by uuid references profiles(id) on delete set null,
  voided_at timestamptz,
  void_reason text
);
create index on payments(invoice_id);
create index on payments(school_id, received_at);

create table parent_committee_funds (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  kind text not null check (kind in ('income','expense')),
  title text not null,
  amount_usd numeric(12,2) not null default 0,
  amount_lbp numeric(16,0) not null default 0,
  entry_date date not null default current_date,
  note text
);

create table payroll (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  teacher_id uuid not null references teachers(id) on delete cascade,
  month date not null,                                    -- first day of month
  gross_usd numeric(12,2) not null default 0,
  gross_lbp numeric(16,0) not null default 0,
  nssf_employee_usd numeric(12,2) not null default 0,
  nssf_employee_lbp numeric(16,0) not null default 0,
  nssf_employer_usd numeric(12,2) not null default 0,
  nssf_employer_lbp numeric(16,0) not null default 0,
  deductions_usd numeric(12,2) not null default 0,
  net_usd numeric(12,2) not null default 0,
  net_lbp numeric(16,0) not null default 0,
  status text not null default 'draft' check (status in ('draft','approved','paid')),
  unique (teacher_id, month)
);

-- ------------------------------------------------------------- transport
create table vehicles (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  plate text not null,
  capacity int not null default 30,
  driver_profile_id uuid references profiles(id) on delete set null,
  route_id uuid references bus_routes(id) on delete set null,
  insurance_expires_on date
);

create table bus_trips (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  route_id uuid not null references bus_routes(id) on delete cascade,
  vehicle_id uuid references vehicles(id) on delete set null,
  trip_date date not null default current_date,
  direction text not null default 'am' check (direction in ('am','pm')),
  status text not null default 'scheduled' check (status in ('scheduled','started','ended','cancelled')),
  started_at timestamptz,
  ended_at timestamptz
);
create index on bus_trips(school_id, trip_date);

create table bus_positions (
  id bigint generated always as identity primary key,
  school_id uuid not null references schools(id) on delete cascade,
  trip_id uuid not null references bus_trips(id) on delete cascade,
  lat double precision not null,
  lng double precision not null,
  speed_kmh real,
  recorded_at timestamptz not null default now()
);
create index on bus_positions(trip_id, recorded_at desc);

create table bus_stop_alerts (                            -- idempotency for "bus is near" alerts
  trip_id uuid not null references bus_trips(id) on delete cascade,
  stop_id uuid not null references bus_stops(id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (trip_id, stop_id)
);

-- ---------------------------------------------------------- communication
create table announcements (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  title text not null,
  body text not null,
  audience text not null default 'all' check (audience in ('all','parents','teachers','students','class')),
  class_id uuid references classes(id) on delete cascade,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table conversations (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  subject text not null,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table conversation_members (
  conversation_id uuid not null references conversations(id) on delete cascade,
  profile_id uuid not null references profiles(id) on delete cascade,
  school_id uuid not null references schools(id) on delete cascade,
  last_read_at timestamptz,
  primary key (conversation_id, profile_id)
);
create table messages (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  conversation_id uuid not null references conversations(id) on delete cascade,
  sender_id uuid not null references profiles(id) on delete cascade,
  body text not null check (length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index on messages(conversation_id, created_at);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  profile_id uuid not null references profiles(id) on delete cascade,
  title text not null,
  body text,
  link text,
  dedupe_key text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on notifications(profile_id, created_at desc);
create unique index on notifications(profile_id, dedupe_key);

-- ---------------------------------------------------------------- automation
create table automation_rules (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  key text not null,
  name text not null,
  description text,
  kind text not null check (kind in ('event','schedule')),
  enabled boolean not null default true,
  requires_approval boolean not null default false,
  config jsonb not null default '{}'::jsonb,
  unique (school_id, key)
);

create table automation_runs (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  rule_key text not null,
  run_date date not null default current_date,
  status text not null default 'ok' check (status in ('ok','error','skipped')),
  affected int not null default 0,
  details jsonb,
  ran_at timestamptz not null default now()
);
create index on automation_runs(school_id, rule_key, run_date);
-- a scheduled job can only be claimed once per school per day (engine inserts first, runs second)
create unique index automation_runs_schedule_once on automation_runs (school_id, rule_key, run_date) where (details->>'source') = 'schedule';

create table events (
  id bigint generated always as identity primary key,
  school_id uuid not null references schools(id) on delete cascade,
  type text not null,
  payload jsonb not null default '{}'::jsonb,
  attempts int not null default 0,
  last_error text,
  processed_at timestamptz,
  created_at timestamptz not null default now()
);
create index on events(processed_at) where processed_at is null;

create table outbox (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  channel text not null check (channel in ('whatsapp','email','sms')),
  to_address text not null,
  template text not null,
  locale text not null default 'en',
  vars jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','sent','failed','skipped','delivered','read')),
  attempts int not null default 0,
  last_error text,
  provider_id text,
  dedupe_key text,
  scheduled_at timestamptz not null default now(),
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index on outbox(school_id, dedupe_key);          -- NULLs are distinct, so only keyed rows are de-duplicated
create index on outbox(status, scheduled_at);
create index on outbox(provider_id) where provider_id is not null;

create table approvals (                                  -- "you approve what matters"
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  kind text not null,                                     -- discount | leave_substitute | overdue_action | admission_accept ...
  title text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_at timestamptz not null default now(),
  decided_by uuid references profiles(id) on delete set null,
  decided_at timestamptz,
  dedupe_key text
);
create unique index on approvals(school_id, dedupe_key);

-- ------------------------------------------------------------- ISO 9001 QMS
create table quality_documents (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  code text not null,
  title text not null,
  version text not null default '1.0',
  status text not null default 'draft' check (status in ('draft','approved','obsolete')),
  owner text,
  file_path text,
  approved_on date,
  review_due_on date
);
create table quality_audits (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  title text not null,
  scope text,
  auditor text,
  scheduled_on date not null,
  status text not null default 'planned' check (status in ('planned','in_progress','completed')),
  findings text
);
create table complaints (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  from_name text not null,
  from_contact text,
  channel text not null default 'office' check (channel in ('office','whatsapp','web','phone','email')),
  subject text not null,
  details text,
  status text not null default 'open' check (status in ('open','investigating','resolved','closed')),
  resolution text,
  sla_due_on date,
  created_at timestamptz not null default now()
);
create table capa (                                       -- corrective & preventive actions
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  source text not null default 'audit' check (source in ('audit','complaint','incident','management_review','other')),
  title text not null,
  description text,
  root_cause text,
  action text,
  owner text,
  due_on date,
  status text not null default 'open' check (status in ('open','in_progress','verified','closed')),
  closed_on date
);

-- --------------------------------------------------------------- audit trail
create table audit_log (
  id bigint generated always as identity primary key,
  school_id uuid,
  actor_id uuid,
  action text not null,
  table_name text not null,
  row_id text,
  old_data jsonb,
  new_data jsonb,
  at timestamptz not null default now()
);
create index on audit_log(school_id, at desc);
create index on audit_log(table_name, row_id);


set search_path = sms, public, extensions;

-- =====================================================================
-- Certify.cx CMS - 0002 helper functions, business logic, triggers, RLS
-- =====================================================================

-- ------------------------------------------------------------- identity helpers
create or replace function is_service() returns boolean language sql stable as $$
  select coalesce(auth.role(), '') = 'service_role'
$$;

create or replace function auth_school_id() returns uuid
language sql stable security definer set search_path = sms, public, extensions as $$
  select school_id from profiles where id = auth.uid() and active
$$;

create or replace function has_role(variadic roles text[]) returns boolean
language sql stable security definer set search_path = sms, public, extensions as $$
  select exists (select 1 from profiles where id = auth.uid() and active and role::text = any(roles))
$$;

create or replace function is_admin() returns boolean
language sql stable as $$ select has_role('super_admin', 'school_admin') $$;

create or replace function my_teacher_id() returns uuid
language sql stable security definer set search_path = sms, public, extensions as $$
  select id from teachers where profile_id = auth.uid()
$$;

create or replace function my_child_ids() returns setof uuid          -- students the caller is a guardian of
language sql stable security definer set search_path = sms, public, extensions as $$
  select sg.student_id from student_guardians sg
  join guardians g on g.id = sg.guardian_id where g.profile_id = auth.uid()
$$;

create or replace function my_self_ids() returns setof uuid           -- the caller's own student record
language sql stable security definer set search_path = sms, public, extensions as $$
  select id from students where profile_id = auth.uid()
$$;

create or replace function my_student_ids() returns setof uuid
language sql stable security definer set search_path = sms, public, extensions as $$
  select * from my_child_ids() union select * from my_self_ids()
$$;

create or replace function my_class_subject_ids() returns setof uuid   -- teacher's teaching assignments
language sql stable security definer set search_path = sms, public, extensions as $$
  select id from class_subjects where teacher_id = my_teacher_id()
$$;

create or replace function my_class_ids() returns setof uuid           -- classes a teacher teaches or is homeroom of
language sql stable security definer set search_path = sms, public, extensions as $$
  select class_id from class_subjects where teacher_id = my_teacher_id()
  union select id from classes where homeroom_teacher_id = my_teacher_id()
$$;

create or replace function my_children_class_ids() returns setof uuid
language sql stable security definer set search_path = sms, public, extensions as $$
  select class_id from students where id in (select my_student_ids()) and class_id is not null
$$;

create or replace function my_children_route_ids() returns setof uuid
language sql stable security definer set search_path = sms, public, extensions as $$
  select bs.route_id from bus_stops bs join students s on s.bus_stop_id = bs.id
  where s.id in (select my_student_ids())
$$;

create or replace function can_see_announcement(p_school uuid, p_audience text, p_class uuid) returns boolean
language sql stable security definer set search_path = sms, public, extensions as $$
  select p_school = auth_school_id() and (
    is_admin() or has_role('registrar','accountant','quality_manager') or
    p_audience = 'all' or
    (p_audience = 'parents'  and has_role('parent')) or
    (p_audience = 'teachers' and has_role('teacher')) or
    (p_audience = 'students' and has_role('student')) or
    (p_audience = 'class' and (p_class in (select my_class_ids()) or p_class in (select my_children_class_ids())))
  )
$$;

-- minimal, safe directory of people in my school (no phones / emails)
create view directory as
  select id, school_id, full_name, full_name_ar, role from profiles
  where school_id = auth_school_id() and active;
grant select on directory to authenticated;

-- --------------------------------------------------------------- events + audit
create or replace function emit_event(p_school uuid, p_type text, p_payload jsonb) returns void
language sql security definer set search_path = sms, public, extensions as $$
  insert into events (school_id, type, payload) values (p_school, p_type, p_payload)
$$;

create or replace function trg_audit() returns trigger
language plpgsql security definer set search_path = sms, public, extensions as $$
declare j jsonb;
begin
  j := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  insert into audit_log (school_id, actor_id, action, table_name, row_id, old_data, new_data)
  values (nullif(j->>'school_id','')::uuid, auth.uid(), tg_op, tg_table_name, j->>'id',
          case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
          case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end);
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['students','guardians','invoices','payments','results','admissions',
                           'fee_structures','automation_rules','report_cards','profiles','teachers','certificates',
                           'payroll','approvals','schools','capa','complaints']
  loop
    if to_regclass('sms.' || t) is not null then
      execute format('create trigger audit_%1$s after insert or update or delete on %1$I for each row execute function trg_audit()', t);
    end if;
  end loop;
end $$;

-- ------------------------------------------------------------ guard triggers
create or replace function trg_guard_profile() returns trigger
language plpgsql security definer set search_path = sms, public, extensions as $$
begin
  if auth.uid() is null or is_service() or is_admin() then return new; end if;
  if new.role is distinct from old.role or new.school_id is distinct from old.school_id or new.active is distinct from old.active then
    raise exception 'You cannot change role, school or active flag' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger guard_profile before update on profiles for each row execute function trg_guard_profile();

create or replace function trg_guard_submission() returns trigger
language plpgsql security definer set search_path = sms, public, extensions as $$
begin
  if has_role('student') then                 -- students may submit work but never grade themselves
    if tg_op = 'INSERT' then
      new.score := null; new.feedback := null; new.graded_at := null;
    else
      new.score := old.score; new.feedback := old.feedback; new.graded_at := old.graded_at;
      new.student_id := old.student_id; new.assignment_id := old.assignment_id;
    end if;
    new.submitted_at := now();
  elsif tg_op = 'UPDATE' and new.score is distinct from old.score then
    new.graded_at := now();
  end if;
  return new;
end $$;
create trigger guard_submission before insert or update on submissions for each row execute function trg_guard_submission();

create or replace function trg_touch_admission() returns trigger language plpgsql as $$
begin new.last_touched_at := now(); return new; end $$;
create trigger touch_admission before update on admissions for each row execute function trg_touch_admission();

-- ----------------------------------------------------------- money / invoices
-- Each invoice has a USD part and an LBP part. Payments settle the matching part.
create or replace function recompute_invoice(p_invoice uuid) returns void
language plpgsql security definer set search_path = sms, public, extensions as $$
declare inv invoices%rowtype; pu numeric; pl numeric; due_usd numeric; st text;
begin
  select * into inv from invoices where id = p_invoice;
  if not found then return; end if;
  select coalesce(sum(amount) filter (where currency = 'USD'), 0), coalesce(sum(amount) filter (where currency = 'LBP'), 0)
    into pu, pl from payments where invoice_id = p_invoice and voided_at is null;
  due_usd := greatest(inv.amount_usd - inv.discount_usd, 0);
  if inv.status = 'void' then st := 'void';
  elsif inv.status = 'draft' then st := 'draft';
  elsif pu >= due_usd and pl >= inv.amount_lbp then st := 'paid';
  elsif pu > 0 or pl > 0 then st := case when inv.due_on < current_date then 'overdue' else 'partial' end;
  elsif inv.due_on < current_date then st := 'overdue';
  else st := 'open'; end if;
  update invoices set paid_usd = pu, paid_lbp = pl, status = st where id = p_invoice;
end $$;

create or replace function trg_payment_guard() returns trigger
language plpgsql security definer set search_path = sms, public, extensions as $$
declare inv invoices%rowtype; remaining numeric;
begin
  select * into inv from invoices where id = new.invoice_id;
  if not found then raise exception 'Invoice not found'; end if;
  if inv.school_id <> new.school_id then raise exception 'School mismatch'; end if;
  if inv.status in ('void','draft') then raise exception 'Invoice is %', inv.status; end if;
  if new.currency = 'USD' then
    remaining := greatest(inv.amount_usd - inv.discount_usd, 0) - inv.paid_usd;
  else
    remaining := inv.amount_lbp - inv.paid_lbp;
  end if;
  if tg_op = 'INSERT' and new.amount > remaining + 0.005 then
    raise exception 'Payment of % % exceeds the remaining % % on this invoice', new.amount, new.currency, remaining, new.currency;
  end if;
  return new;
end $$;
create trigger payment_guard before insert on payments for each row execute function trg_payment_guard();

create or replace function trg_payment_after() returns trigger
language plpgsql security definer set search_path = sms, public, extensions as $$
begin
  perform recompute_invoice(new.invoice_id);
  if tg_op = 'INSERT' then
    perform emit_event(new.school_id, 'payment.received', jsonb_build_object('payment_id', new.id, 'invoice_id', new.invoice_id));
  end if;
  return new;
end $$;
create trigger payment_after after insert or update of voided_at on payments for each row execute function trg_payment_after();

create or replace function trg_invoice_after() returns trigger
language plpgsql security definer set search_path = sms, public, extensions as $$
begin
  if tg_op = 'INSERT' and new.status = 'open' then
    perform emit_event(new.school_id, 'invoice.created', jsonb_build_object('invoice_id', new.id, 'student_id', new.student_id));
  end if;
  if tg_op = 'UPDATE' and new.discount_usd is distinct from old.discount_usd then
    perform recompute_invoice(new.id);
  end if;
  return null;
end $$;
create trigger invoice_after after insert or update of discount_usd on invoices for each row execute function trg_invoice_after();

create or replace function mark_overdue_invoices() returns int
language plpgsql security definer set search_path = sms, public, extensions as $$
declare n int;
begin
  update invoices set status = 'overdue'
   where status in ('open','partial') and due_on < current_date;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function generate_invoices(p_fee uuid, p_students uuid[]) returns int
language plpgsql security definer set search_path = sms, public, extensions as $$
declare f fee_structures%rowtype; sid uuid; i int; n int := 0; part_usd numeric; part_lbp numeric; due date; usd_left numeric; lbp_left numeric;
begin
  select * into f from fee_structures where id = p_fee;
  if not found then raise exception 'Fee structure not found'; end if;
  if not (is_service() or ((is_admin() or has_role('accountant')) and f.school_id = auth_school_id())) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  foreach sid in array p_students loop
    perform 1 from students where id = sid and school_id = f.school_id;
    if not found then continue; end if;
    usd_left := f.amount_usd; lbp_left := f.amount_lbp;
    for i in 1..f.installments loop
      if i < f.installments then
        part_usd := round(f.amount_usd / f.installments, 2);
        part_lbp := round(f.amount_lbp / f.installments, 0);
      else
        part_usd := usd_left; part_lbp := lbp_left;       -- last installment absorbs rounding
      end if;
      usd_left := usd_left - part_usd; lbp_left := lbp_left - part_lbp;
      due := coalesce(f.first_due_on, current_date) + ((i - 1) * f.interval_days);
      if not exists (select 1 from invoices where student_id = sid and fee_structure_id = f.id and installment_no = i) then
        insert into invoices (school_id, student_id, fee_structure_id, title, installment_no, due_on, amount_usd, amount_lbp, created_by)
        values (f.school_id, sid, f.id, f.name || case when f.installments > 1 then ' (' || i || '/' || f.installments || ')' else '' end,
                i, due, part_usd, part_lbp, auth.uid());
        n := n + 1;
      end if;
    end loop;
  end loop;
  return n;
end $$;

-- ------------------------------------------------------------------ admissions
create or replace function enroll_admission(p_admission uuid, p_class uuid) returns uuid
language plpgsql security definer set search_path = sms, public, extensions as $$
declare a admissions%rowtype; c classes%rowtype; sid uuid; gid uuid; fn text; ln text;
begin
  select * into a from admissions where id = p_admission;
  if not found then raise exception 'Admission not found'; end if;
  if not (is_service() or ((is_admin() or has_role('registrar')) and a.school_id = auth_school_id())) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if a.status not in ('accepted') then raise exception 'Only accepted applications can be enrolled'; end if;
  if a.student_id is not null then return a.student_id; end if;
  select * into c from classes where id = p_class and school_id = a.school_id;
  if not found then raise exception 'Class not found'; end if;
  fn := split_part(a.applicant_name, ' ', 1);
  ln := nullif(trim(substr(a.applicant_name, length(fn) + 1)), '');
  insert into students (school_id, first_name, last_name, dob, gender, class_id, grade_level_id, student_no)
  values (a.school_id, fn, coalesce(ln, fn), a.dob, a.gender, p_class, coalesce(c.grade_level_id, a.grade_level_id),
          'S' || to_char(now(), 'YY') || lpad((floor(random() * 99999))::text, 5, '0'))
  returning id into sid;
  insert into guardians (school_id, full_name, phone, whatsapp, email, locale)
  values (a.school_id, a.guardian_name, a.guardian_phone, a.guardian_phone, a.guardian_email, a.guardian_locale)
  returning id into gid;
  insert into student_guardians (student_id, guardian_id, school_id, relation, is_primary)
  values (sid, gid, a.school_id, 'parent', true);
  update admissions set status = 'enrolled', student_id = sid where id = a.id;
  return sid;
end $$;

-- --------------------------------------------------------------- report cards
create or replace function generate_report_cards(p_term uuid, p_class uuid) returns int
language plpgsql security definer set search_path = sms, public, extensions as $$
declare t terms%rowtype; c classes%rowtype; n int;
begin
  select * into t from terms where id = p_term;
  select * into c from classes where id = p_class;
  if t.id is null or c.id is null or t.school_id <> c.school_id then raise exception 'Term/class not found'; end if;
  if not (is_service() or ((is_admin() or has_role('registrar')) and c.school_id = auth_school_id())) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  with subj as (
    select r.student_id, s.name as subject_name,
           round(sum(r.score / e.max_score * 100 * e.weight) / nullif(sum(e.weight), 0), 2) as pct
    from results r
    join exams e on e.id = r.exam_id
    join class_subjects cs on cs.id = e.class_subject_id
    join subjects s on s.id = cs.subject_id
    where e.term_id = p_term and cs.class_id = p_class and r.score is not null
    group by r.student_id, s.name
  ), overall as (
    select student_id, round(avg(pct), 2) as overall_pct, rank() over (order by avg(pct) desc) as rnk
    from subj group by student_id
  ), att as (
    select a.student_id,
           round(100.0 * count(*) filter (where a.status in ('present','late','excused')) / nullif(count(*), 0), 1) as att_pct,
           count(*) filter (where a.status = 'absent') as absences
    from attendance a where a.date between t.starts_on and t.ends_on group by a.student_id
  )
  insert into report_cards (school_id, student_id, term_id, data)
  select st.school_id, st.id, p_term,
         jsonb_build_object(
           'subjects', coalesce((select jsonb_agg(jsonb_build_object('subject', sj.subject_name, 'pct', sj.pct) order by sj.subject_name)
                                 from subj sj where sj.student_id = st.id), '[]'::jsonb),
           'overall_pct', o.overall_pct, 'rank', o.rnk,
           'class_size', (select count(*) from students x where x.class_id = p_class and x.status = 'active'),
           'attendance_pct', a.att_pct, 'absences', coalesce(a.absences, 0),
           'pass_mark', (select pass_mark from schools where id = st.school_id),
           'generated_at', now())
  from students st
  left join overall o on o.student_id = st.id
  left join att a on a.student_id = st.id
  where st.class_id = p_class and st.status = 'active'
  on conflict (student_id, term_id) do update set data = excluded.data
  where report_cards.published_at is null;               -- never overwrite a published card
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function publish_report_cards(p_term uuid, p_class uuid) returns int
language plpgsql security definer set search_path = sms, public, extensions as $$
declare n int; sid uuid;
begin
  select school_id into sid from classes where id = p_class;
  if not (is_service() or ((is_admin() or has_role('registrar')) and sid = auth_school_id())) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update report_cards rc set published_at = now()
   from students s
   where rc.student_id = s.id and s.class_id = p_class and rc.term_id = p_term and rc.published_at is null;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function trg_report_card_event() returns trigger
language plpgsql security definer set search_path = sms, public, extensions as $$
begin
  if new.published_at is not null and (tg_op = 'INSERT' or old.published_at is null) then
    perform emit_event(new.school_id, 'report_card.published', jsonb_build_object('report_card_id', new.id, 'student_id', new.student_id, 'term_id', new.term_id));
  end if;
  return new;
end $$;
create trigger report_card_event after insert or update of published_at on report_cards for each row execute function trg_report_card_event();

-- ------------------------------------------------------------ other event triggers
create or replace function trg_attendance_event() returns trigger
language plpgsql security definer set search_path = sms, public, extensions as $$
begin
  if new.status in ('absent','late') and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    perform emit_event(new.school_id, 'attendance.' || new.status,
      jsonb_build_object('student_id', new.student_id, 'date', new.date, 'class_id', new.class_id));
  end if;
  return new;
end $$;
create trigger attendance_event after insert or update of status on attendance for each row execute function trg_attendance_event();

create or replace function trg_admission_event() returns trigger
language plpgsql security definer set search_path = sms, public, extensions as $$
begin
  if tg_op = 'INSERT' then
    perform emit_event(new.school_id, 'admission.submitted', jsonb_build_object('admission_id', new.id));
  elsif new.status is distinct from old.status then
    perform emit_event(new.school_id, 'admission.status_changed', jsonb_build_object('admission_id', new.id, 'status', new.status));
  end if;
  return new;
end $$;
create trigger admission_event after insert or update of status on admissions for each row execute function trg_admission_event();

create or replace function trg_simple_event() returns trigger
language plpgsql security definer set search_path = sms, public, extensions as $$
declare ev text := tg_argv[0]; idcol text := tg_argv[1];
begin
  perform emit_event(new.school_id, ev, jsonb_build_object(idcol, to_jsonb(new)->>'id'));
  return new;
end $$;
create trigger leave_event after insert on teacher_leaves for each row execute function trg_simple_event('leave.requested', 'leave_id');
create trigger complaint_event after insert on complaints for each row execute function trg_simple_event('complaint.received', 'complaint_id');
create trigger assignment_event after insert on assignments for each row execute function trg_simple_event('assignment.created', 'assignment_id');
create trigger announcement_event after insert on announcements for each row execute function trg_simple_event('announcement.published', 'announcement_id');

create or replace function trg_submission_graded() returns trigger
language plpgsql security definer set search_path = sms, public, extensions as $$
begin
  if new.score is not null and (tg_op = 'INSERT' or old.score is distinct from new.score) and not has_role('student') then
    perform emit_event(new.school_id, 'submission.graded', jsonb_build_object('submission_id', new.id));
  end if;
  return new;
end $$;
create trigger submission_graded after insert or update of score on submissions for each row execute function trg_submission_graded();

create or replace function trg_result_event() returns trigger
language plpgsql security definer set search_path = sms, public, extensions as $$
begin
  if new.score is not null and (tg_op = 'INSERT' or old.score is distinct from new.score) then
    perform emit_event(new.school_id, 'result.entered', jsonb_build_object('result_id', new.id));
  end if;
  return new;
end $$;
create trigger result_event after insert or update of score on results for each row execute function trg_result_event();

create or replace function trg_trip_event() returns trigger
language plpgsql security definer set search_path = sms, public, extensions as $$
begin
  if new.status is distinct from old.status and new.status in ('started','ended') then
    perform emit_event(new.school_id, 'bus.trip_' || new.status, jsonb_build_object('trip_id', new.id, 'route_id', new.route_id));
  end if;
  return new;
end $$;
create trigger trip_event after update of status on bus_trips for each row execute function trg_trip_event();

-- ------------------------------------------------------------------ messaging RPC
create or replace function start_conversation(p_subject text, p_members uuid[], p_first_message text) returns uuid
language plpgsql security definer set search_path = sms, public, extensions as $$
declare me profiles%rowtype; cid uuid; m uuid; r text;
begin
  select * into me from profiles where id = auth.uid() and active;
  if not found then raise exception 'forbidden' using errcode = '42501'; end if;
  if coalesce(length(trim(p_first_message)), 0) = 0 then raise exception 'Message is empty'; end if;
  foreach m in array p_members loop
    select role::text into r from profiles where id = m and school_id = me.school_id and active;
    if r is null then raise exception 'Recipient not found in your school'; end if;
    if me.role in ('parent','student') and r in ('parent','student','driver') then
      raise exception 'Parents and students can message school staff only';
    end if;
  end loop;
  insert into conversations (school_id, subject, created_by) values (me.school_id, left(p_subject, 200), me.id) returning id into cid;
  insert into conversation_members (conversation_id, profile_id, school_id) values (cid, me.id, me.school_id);
  foreach m in array p_members loop
    if m <> me.id then insert into conversation_members (conversation_id, profile_id, school_id) values (cid, m, me.school_id); end if;
  end loop;
  insert into messages (school_id, conversation_id, sender_id, body) values (me.school_id, cid, me.id, left(p_first_message, 4000));
  return cid;
end $$;

create or replace function is_conversation_member(p_conv uuid) returns boolean
language sql stable security definer set search_path = sms, public, extensions as $$
  select exists (select 1 from conversation_members where conversation_id = p_conv and profile_id = auth.uid())
$$;

-- ------------------------------------------------------------- dashboard stats
create or replace function dashboard_stats() returns jsonb
language plpgsql stable set search_path = sms, public, extensions as $$
declare sid uuid := auth_school_id(); res jsonb; m0 date := date_trunc('month', current_date)::date;
begin
  select jsonb_build_object(
    'students', (select count(*) from students where school_id = sid and status = 'active'),
    'teachers', (select count(*) from teachers where school_id = sid and status = 'active'),
    'classes', (select count(*) from classes where school_id = sid),
    'attendance_today_pct', (select round(100.0 * count(*) filter (where status in ('present','late')) / nullif(count(*), 0), 1)
                              from attendance where school_id = sid and date = current_date),
    'marked_today', (select count(*) from attendance where school_id = sid and date = current_date),
    'absent_today', (select count(*) from attendance where school_id = sid and date = current_date and status = 'absent'),
    'collected_usd_month', (select coalesce(sum(amount), 0) from payments p where p.school_id = sid and p.currency = 'USD' and p.voided_at is null and p.received_at >= m0),
    'collected_lbp_month', (select coalesce(sum(amount), 0) from payments p where p.school_id = sid and p.currency = 'LBP' and p.voided_at is null and p.received_at >= m0),
    'outstanding_usd', (select coalesce(sum(greatest(amount_usd - discount_usd, 0) - paid_usd), 0) from invoices where school_id = sid and status in ('open','partial','overdue')),
    'outstanding_lbp', (select coalesce(sum(amount_lbp - paid_lbp), 0) from invoices where school_id = sid and status in ('open','partial','overdue')),
    'overdue_count', (select count(*) from invoices where school_id = sid and status = 'overdue'),
    'invoice_status', (select coalesce(jsonb_object_agg(status, c), '{}'::jsonb) from (select status, count(*) c from invoices where school_id = sid group by status) x),
    'open_admissions', (select count(*) from admissions where school_id = sid and status in ('new','review','interview')),
    'open_complaints', (select count(*) from complaints where school_id = sid and status in ('open','investigating')),
    'open_capa', (select count(*) from capa where school_id = sid and status in ('open','in_progress')),
    'pending_approvals', (select count(*) from approvals where school_id = sid and status = 'pending'),
    'week', (select coalesce(jsonb_agg(jsonb_build_object('date', d, 'pct', pct) order by d), '[]'::jsonb) from (
               select gs::date as d,
                      (select round(100.0 * count(*) filter (where a.status in ('present','late')) / nullif(count(*), 0), 1)
                       from attendance a where a.school_id = sid and a.date = gs::date) as pct
               from generate_series(current_date - 6, current_date, interval '1 day') gs) w)
  ) into res;
  return res;
end $$;


-- stats for the principal's morning digest (called by the automation engine with the service role)
create or replace function digest_stats(p_school uuid, p_date date) returns jsonb
language sql stable security definer set search_path = sms, public, extensions as $$
  select jsonb_build_object(
    'present', (select count(*) from attendance where school_id = p_school and date = p_date and status in ('present','late')),
    'absent', (select count(*) from attendance where school_id = p_school and date = p_date and status = 'absent'),
    'collected_usd', (select coalesce(sum(amount), 0) from payments where school_id = p_school and currency = 'USD' and voided_at is null and received_at::date = p_date),
    'collected_lbp', (select coalesce(sum(amount), 0) from payments where school_id = p_school and currency = 'LBP' and voided_at is null and received_at::date = p_date),
    'overdue', (select count(*) from invoices where school_id = p_school and status = 'overdue'),
    'new_admissions', (select count(*) from admissions where school_id = p_school and created_at::date >= p_date),
    'approvals', (select count(*) from approvals where school_id = p_school and status = 'pending'))
$$;
revoke all on function digest_stats(uuid, date) from public, anon, authenticated;

-- ------------------------------------------------------- default automation rules
create or replace function seed_default_rules(p_school uuid) returns void
language plpgsql security definer set search_path = sms, public, extensions as $$
begin
  insert into automation_rules (school_id, key, name, description, kind, config, requires_approval) values
   (p_school,'absence_alert','Absence alert to parents','When a student is marked absent, tell the guardians on WhatsApp and in the app.','event','{}',false),
   (p_school,'late_alert','Late arrival alert','When a student is marked late, tell the guardians.','event','{}',false),
   (p_school,'attendance_not_marked','Attendance reminder to teachers','If a class has no attendance by the cut-off time, remind the homeroom teacher.','schedule','{"at":"09:30"}',false),
   (p_school,'consecutive_absence','Repeated absence escalation','Alert admin and guardians when a student is absent several days in a row.','schedule','{"at":"10:00","days":3}',false),
   (p_school,'invoice_created','New invoice notice','Send the invoice to the guardians as soon as it is issued.','event','{}',false),
   (p_school,'fee_reminder_before','Fee reminder before due date','Remind guardians a few days before an installment is due.','schedule','{"at":"09:00","days_before":3}',false),
   (p_school,'fee_due_today','Fee due today','Remind guardians on the due date.','schedule','{"at":"09:00"}',false),
   (p_school,'fee_overdue_ladder','Overdue fee ladder','Remind at 7, 14 and 30 days overdue. At 30 days a decision is sent to the admin.','schedule','{"at":"09:30","steps":[7,14,30]}',true),
   (p_school,'payment_receipt','Payment receipt','Send a receipt to the guardians when a payment is recorded.','event','{}',false),
   (p_school,'admission_ack','Admission acknowledgement','Confirm to the family and alert the registrar when an application arrives.','event','{}',false),
   (p_school,'admission_followup','Admission follow-up','Alert the registrar when an application has not been touched for 2 days.','schedule','{"at":"09:00","hours":48}',false),
   (p_school,'admission_status','Admission decision notice','Tell the family when the application status changes.','event','{}',false),
   (p_school,'report_card_published','Report card ready','Tell guardians when a report card is published.','event','{}',false),
   (p_school,'assignment_created','New assignment notice','Tell students and guardians about a new assignment.','event','{}',false),
   (p_school,'assignment_due_tomorrow','Assignment due tomorrow','Remind students of homework due tomorrow.','schedule','{"at":"16:00"}',false),
   (p_school,'missing_submissions','Missing submissions to teacher','After the deadline, list students who did not submit.','schedule','{"at":"08:00"}',false),
   (p_school,'grade_posted','Grade posted notice','Tell the student and guardians when a teacher grades an assignment.','event','{}',false),
   (p_school,'low_grade_alert','Low grade alert','When a score is below the pass mark, alert guardians and the homeroom teacher.','event','{"below_pct":50}',false),
   (p_school,'leave_substitute','Teacher leave and substitute','On a leave request, find free teachers and ask the admin to approve a substitute.','event','{}',true),
   (p_school,'bus_trip_started','Bus left notice','Tell guardians that the bus has started its route.','event','{}',false),
   (p_school,'bus_near_stop','Bus is near the stop','Alert guardians when the bus is close to their child''s stop.','event','{"meters":600}',false),
   (p_school,'announcement_published','Announcement broadcast','Send announcements to the chosen audience.','event','{}',false),
   (p_school,'complaint_received','Complaint received','Confirm to the sender and alert the quality manager; escalate when the SLA is missed.','event','{"sla_days":5}',false),
   (p_school,'quality_reviews_due','Quality reviews due','Alert the quality manager about documents due for review, overdue CAPA and upcoming audits.','schedule','{"at":"08:30","days_ahead":30}',false),
   (p_school,'birthday_greeting','Birthday greetings','Send a birthday message to the guardians.','schedule','{"at":"08:00"}',false),
   (p_school,'daily_digest','Daily digest for the principal','Morning summary: attendance, fees, admissions, approvals.','schedule','{"at":"07:30"}',false),
   (p_school,'overdue_status_sync','Overdue status sync','Mark unpaid invoices as overdue after the due date.','schedule','{"at":"00:10"}',false)
  on conflict (school_id, key) do nothing;
end $$;

create or replace function trg_school_defaults() returns trigger
language plpgsql security definer set search_path = sms, public, extensions as $$
begin perform seed_default_rules(new.id); return new; end $$;
create trigger school_defaults after insert on schools for each row execute function trg_school_defaults();

-- ------------------------------------------------------------------------- RLS
do $$
declare t text;
begin
  -- 1) turn RLS on everywhere
  foreach t in array array[
    'schools','profiles','academic_years','terms','grade_levels','classes','subjects','teachers','teacher_compensation',
    'class_subjects','timetable_slots','bus_routes','bus_stops','students','guardians','student_guardians','admissions',
    'attendance','teacher_leaves','assignments','submissions','exams','results','report_cards','certificates',
    'fee_structures','invoices','payments','parent_committee_funds','payroll','vehicles','bus_trips','bus_positions',
    'bus_stop_alerts','announcements','conversations','conversation_members','messages','notifications',
    'automation_rules','automation_runs','events','outbox','approvals','quality_documents','quality_audits',
    'complaints','capa','audit_log']
  loop
    execute format('alter table %I enable row level security', t);
  end loop;

  -- 2) admins: full access inside their school (every table that has school_id)
  foreach t in array array[
    'academic_years','terms','grade_levels','classes','subjects','teachers','teacher_compensation','class_subjects',
    'timetable_slots','bus_routes','bus_stops','students','guardians','student_guardians','admissions','attendance',
    'teacher_leaves','assignments','submissions','exams','results','report_cards','certificates','fee_structures',
    'invoices','payments','parent_committee_funds','payroll','vehicles','bus_trips','bus_positions','announcements',
    'conversations','conversation_members','messages','notifications','automation_rules','automation_runs','events',
    'outbox','approvals','quality_documents','quality_audits','complaints','capa']
  loop
    execute format($f$create policy admin_all on %I for all
      using (is_admin() and school_id = auth_school_id())
      with check (is_admin() and school_id = auth_school_id())$f$, t);
  end loop;

  -- 3) everybody in the school can read the shared academic structure
  foreach t in array array['academic_years','terms','grade_levels','classes','subjects','teachers','class_subjects',
                           'timetable_slots','bus_routes','bus_stops']
  loop
    execute format('create policy school_read on %I for select using (school_id = auth_school_id())', t);
  end loop;

  -- 4) role groups with full write access to their own area
  -- registrar
  foreach t in array array['students','guardians','student_guardians','admissions','certificates','report_cards']
  loop
    execute format($f$create policy registrar_all on %I for all
      using (has_role('registrar') and school_id = auth_school_id())
      with check (has_role('registrar') and school_id = auth_school_id())$f$, t);
  end loop;
  -- accountant
  foreach t in array array['fee_structures','invoices','payments','parent_committee_funds','payroll','teacher_compensation']
  loop
    execute format($f$create policy accountant_all on %I for all
      using (has_role('accountant') and school_id = auth_school_id())
      with check (has_role('accountant') and school_id = auth_school_id())$f$, t);
  end loop;
  -- quality manager
  foreach t in array array['quality_documents','quality_audits','complaints','capa']
  loop
    execute format($f$create policy quality_all on %I for all
      using (has_role('quality_manager') and school_id = auth_school_id())
      with check (has_role('quality_manager') and school_id = auth_school_id())$f$, t);
  end loop;
  -- office roles can read students/guardians (billing, quality)
  foreach t in array array['students','guardians','student_guardians','attendance']
  loop
    execute format($f$create policy office_read on %I for select
      using (has_role('accountant','registrar','quality_manager') and school_id = auth_school_id())$f$, t);
  end loop;
end $$;

-- schools
create policy school_self_read on schools for select using (id = auth_school_id());
create policy school_admin_update on schools for update using (is_admin() and id = auth_school_id()) with check (is_admin() and id = auth_school_id());

-- profiles
create policy profile_self_read on profiles for select using (id = auth.uid());
create policy profile_self_update on profiles for update using (id = auth.uid()) with check (id = auth.uid());
create policy profile_admin_read on profiles for select using (is_admin() and school_id = auth_school_id());
create policy profile_admin_write on profiles for update using (is_admin() and school_id = auth_school_id()) with check (is_admin() and school_id = auth_school_id());
create policy profile_office_read on profiles for select using (has_role('registrar','accountant','quality_manager') and school_id = auth_school_id());

-- teachers (own row write of contact data; read is school_read)
create policy teacher_self_update on teachers for update using (profile_id = auth.uid()) with check (profile_id = auth.uid());
create policy teacher_comp_self on teacher_compensation for select using (teacher_id = my_teacher_id());

-- students / guardians: teacher + family scopes
create policy teacher_read_students on students for select using (has_role('teacher') and class_id in (select my_class_ids()));
create policy family_read_students on students for select using (id in (select my_student_ids()));
create policy teacher_read_sg on student_guardians for select using (has_role('teacher') and student_id in (select id from students where class_id in (select my_class_ids())));
create policy family_read_sg on student_guardians for select using (student_id in (select my_student_ids()));
create policy teacher_read_guardians on guardians for select using (has_role('teacher') and id in (select guardian_id from student_guardians where student_id in (select id from students where class_id in (select my_class_ids()))));
create policy family_read_guardians on guardians for select using (profile_id = auth.uid());
create policy guardian_self_update on guardians for update using (profile_id = auth.uid()) with check (profile_id = auth.uid());

-- attendance
create policy teacher_attendance_read on attendance for select using (has_role('teacher') and class_id in (select my_class_ids()));
create policy teacher_attendance_ins on attendance for insert with check (has_role('teacher') and school_id = auth_school_id() and class_id in (select my_class_ids()));
create policy teacher_attendance_upd on attendance for update using (has_role('teacher') and class_id in (select my_class_ids())) with check (has_role('teacher') and class_id in (select my_class_ids()));
create policy family_attendance_read on attendance for select using (student_id in (select my_student_ids()));

-- leaves
create policy teacher_leave_read on teacher_leaves for select using (teacher_id = my_teacher_id());
create policy teacher_leave_ins on teacher_leaves for insert with check (teacher_id = my_teacher_id() and school_id = auth_school_id() and status = 'pending');

-- assignments / submissions
create policy teacher_assignments on assignments for all
  using (has_role('teacher') and class_subject_id in (select my_class_subject_ids()))
  with check (has_role('teacher') and school_id = auth_school_id() and class_subject_id in (select my_class_subject_ids()));
create policy family_assignments_read on assignments for select
  using (class_subject_id in (select id from class_subjects where class_id in (select my_children_class_ids())));
create policy teacher_submissions on submissions for all
  using (has_role('teacher') and assignment_id in (select id from assignments where class_subject_id in (select my_class_subject_ids())))
  with check (has_role('teacher') and assignment_id in (select id from assignments where class_subject_id in (select my_class_subject_ids())));
create policy family_submissions_read on submissions for select using (student_id in (select my_student_ids()));
create policy student_submissions_ins on submissions for insert with check (student_id in (select my_self_ids()) and school_id = auth_school_id());
create policy student_submissions_upd on submissions for update using (student_id in (select my_self_ids())) with check (student_id in (select my_self_ids()));

-- exams / results / report cards
create policy teacher_exams on exams for all
  using (has_role('teacher') and class_subject_id in (select my_class_subject_ids()))
  with check (has_role('teacher') and school_id = auth_school_id() and class_subject_id in (select my_class_subject_ids()));
create policy family_exams_read on exams for select
  using (class_subject_id in (select id from class_subjects where class_id in (select my_children_class_ids())));
create policy teacher_results on results for all
  using (has_role('teacher') and exam_id in (select id from exams where class_subject_id in (select my_class_subject_ids())))
  with check (has_role('teacher') and school_id = auth_school_id() and exam_id in (select id from exams where class_subject_id in (select my_class_subject_ids())));
create policy family_results_read on results for select using (student_id in (select my_student_ids()));
create policy teacher_report_cards on report_cards for select using (has_role('teacher') and student_id in (select id from students where class_id in (select my_class_ids())));
create policy family_report_cards on report_cards for select using (published_at is not null and student_id in (select my_student_ids()));
create policy family_certificates on certificates for select using (student_id in (select my_student_ids()));

-- finance: guardians only (students do not see fees)
create policy guardian_invoices on invoices for select using (student_id in (select my_child_ids()));
create policy guardian_payments on payments for select using (invoice_id in (select id from invoices where student_id in (select my_child_ids())));
create policy committee_read on parent_committee_funds for select using (school_id = auth_school_id());   -- transparency for parents

-- transport
create policy driver_vehicles on vehicles for select using (driver_profile_id = auth.uid());
create policy driver_trips_read on bus_trips for select using (vehicle_id in (select id from vehicles where driver_profile_id = auth.uid()));
create policy driver_trips_upd on bus_trips for update using (vehicle_id in (select id from vehicles where driver_profile_id = auth.uid()))
  with check (vehicle_id in (select id from vehicles where driver_profile_id = auth.uid()));
create policy family_trips_read on bus_trips for select using (route_id in (select my_children_route_ids()));
create policy driver_positions_ins on bus_positions for insert
  with check (trip_id in (select id from bus_trips where vehicle_id in (select id from vehicles where driver_profile_id = auth.uid())));
create policy family_positions_read on bus_positions for select
  using (trip_id in (select id from bus_trips where route_id in (select my_children_route_ids())));
create policy staff_vehicles_read on vehicles for select using (has_role('teacher','accountant','registrar') and school_id = auth_school_id());

-- announcements
create policy announcements_read on announcements for select using (can_see_announcement(school_id, audience, class_id));
create policy teacher_announcements_ins on announcements for insert
  with check (has_role('teacher') and school_id = auth_school_id() and audience in ('class','students','parents') and (audience <> 'class' or class_id in (select my_class_ids())));

-- messaging
create policy conv_member_read on conversations for select using (is_conversation_member(id));
create policy members_read on conversation_members for select using (is_conversation_member(conversation_id));
create policy members_update_own on conversation_members for update using (profile_id = auth.uid()) with check (profile_id = auth.uid());
create policy messages_read on messages for select using (is_conversation_member(conversation_id));
create policy messages_ins on messages for insert with check (sender_id = auth.uid() and is_conversation_member(conversation_id) and school_id = auth_school_id());

-- notifications: own only
create policy notif_own_read on notifications for select using (profile_id = auth.uid());
create policy notif_own_update on notifications for update using (profile_id = auth.uid()) with check (profile_id = auth.uid());

-- approvals / quality extras
create policy quality_read_all_roles on quality_documents for select using (school_id = auth_school_id() and status = 'approved');

-- audit log: admins read only
create policy audit_admin_read on audit_log for select using (is_admin() and school_id = auth_school_id());

-- RPC execution rights: lock down service-only helpers
revoke all on function mark_overdue_invoices() from public, anon, authenticated;
revoke all on function recompute_invoice(uuid) from public, anon, authenticated;
revoke all on function emit_event(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function seed_default_rules(uuid) from public, anon, authenticated;


set search_path = sms, public, extensions;

-- =====================================================================
-- Certify.cx CMS - 0003 storage buckets + realtime
-- File paths are always  <school_id>/<anything>  so policies can scope by folder.
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('sms-documents',   'sms-documents', false, 10485760, array['application/pdf','image/png','image/jpeg','application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
  ('sms-submissions', 'sms-submissions', false, 10485760, array['application/pdf','image/png','image/jpeg','application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
  ('sms-avatars',     'sms-avatars',     false, 2097152,  array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

-- read: anyone of the same school; write: documents -> staff, submissions -> students/teachers, avatars -> any member
create policy "sms school members read files" on storage.objects for select to authenticated
  using (bucket_id in ('sms-documents','sms-submissions','sms-avatars') and (storage.foldername(name))[1] = auth_school_id()::text);

create policy "sms staff write documents" on storage.objects for insert to authenticated
  with check (bucket_id = 'sms-documents' and (storage.foldername(name))[1] = auth_school_id()::text
              and has_role('super_admin','school_admin','registrar','accountant','quality_manager','teacher'));

create policy "sms students write submissions" on storage.objects for insert to authenticated
  with check (bucket_id = 'sms-submissions' and (storage.foldername(name))[1] = auth_school_id()::text
              and has_role('student','teacher','super_admin','school_admin'));

create policy "sms members write avatars" on storage.objects for insert to authenticated
  with check (bucket_id = 'sms-avatars' and (storage.foldername(name))[1] = auth_school_id()::text);

create policy "sms admins delete files" on storage.objects for delete to authenticated
  using (bucket_id in ('sms-documents','sms-submissions','sms-avatars') and (storage.foldername(name))[1] = auth_school_id()::text and is_admin());

-- Realtime (live bus map, in-app notifications, chat). RLS still applies to every subscriber.
do $$
declare t text;
begin
  foreach t in array array['bus_positions','notifications','messages'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'sms' and tablename = t) then
      execute format('alter publication supabase_realtime add table sms.%I', t);
    end if;
  end loop;
end $$;

-- Let the Supabase API (PostgREST) serve the "sms" schema, keeping the schemas that are already exposed.
do $$
declare cur text;
begin
  select coalesce((select option_value from pg_options_to_table((select rolconfig from pg_roles where rolname = 'authenticator'))
                    where option_name = 'pgrst.db_schemas'), 'public, graphql_public') into cur;
  if cur !~ '(^|,)\s*sms\s*(,|$)' then
    execute format('alter role authenticator set pgrst.db_schemas = %L', cur || ', sms');
  end if;
end $$;
notify pgrst, 'reload config';
notify pgrst, 'reload schema';
