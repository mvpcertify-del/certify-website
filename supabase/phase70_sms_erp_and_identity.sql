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

set search_path = sms, public, extensions;

-- ERP module for the school system. Only the school admin and accountant of the same school can use these tables.
create table if not exists erp_accounts (
  code text not null, name text not null,
  type text not null check (type in ('asset','liability','equity','income','expense')),
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (school_id, code)
);
create table if not exists erp_suppliers (
  name text not null, contact_person text, phone text, email text, tax_no text, notes text,
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists erp_expenses (
  spent_on date not null default current_date, description text not null,
  account_id uuid references erp_accounts(id) on delete set null,
  supplier_id uuid references erp_suppliers(id) on delete set null,
  currency text not null check (currency in ('USD','LBP')),
  amount numeric(16,2) not null check (amount >= 0),
  status text not null default 'unpaid' check (status in ('unpaid','paid')),
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists erp_purchase_orders (
  po_no text not null, ordered_on date not null default current_date,
  supplier_id uuid references erp_suppliers(id) on delete restrict,
  items text not null,
  currency text not null check (currency in ('USD','LBP')),
  total numeric(16,2) not null check (total >= 0),
  status text not null default 'draft' check (status in ('draft','ordered','received','cancelled')),
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (school_id, po_no)
);
create table if not exists erp_inventory (
  name text not null, category text, quantity numeric(12,2) not null default 0, unit text,
  reorder_level numeric(12,2) not null default 0, unit_cost_usd numeric(12,2) not null default 0, location text,
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists erp_assets (
  tag text not null, name text not null, category text, bought_on date, cost_usd numeric(14,2) not null default 0,
  life_years int, location text, condition text not null default 'good' check (condition in ('good','needs_repair','retired')),
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (school_id, tag)
);

alter table erp_accounts enable row level security;
drop policy if exists finance_erp_accounts on erp_accounts;
create policy finance_erp_accounts on erp_accounts for all to authenticated
  using (school_id = auth_school_id() and has_role('super_admin','school_admin','accountant'))
  with check (school_id = auth_school_id() and has_role('super_admin','school_admin','accountant'));

alter table erp_suppliers enable row level security;
drop policy if exists finance_erp_suppliers on erp_suppliers;
create policy finance_erp_suppliers on erp_suppliers for all to authenticated
  using (school_id = auth_school_id() and has_role('super_admin','school_admin','accountant'))
  with check (school_id = auth_school_id() and has_role('super_admin','school_admin','accountant'));

alter table erp_expenses enable row level security;
drop policy if exists finance_erp_expenses on erp_expenses;
create policy finance_erp_expenses on erp_expenses for all to authenticated
  using (school_id = auth_school_id() and has_role('super_admin','school_admin','accountant'))
  with check (school_id = auth_school_id() and has_role('super_admin','school_admin','accountant') and (account_id is null or exists (select 1 from erp_accounts x where x.id = account_id and x.school_id = auth_school_id())) and (supplier_id is null or exists (select 1 from erp_suppliers x where x.id = supplier_id and x.school_id = auth_school_id())));

alter table erp_purchase_orders enable row level security;
drop policy if exists finance_erp_purchase_orders on erp_purchase_orders;
create policy finance_erp_purchase_orders on erp_purchase_orders for all to authenticated
  using (school_id = auth_school_id() and has_role('super_admin','school_admin','accountant'))
  with check (school_id = auth_school_id() and has_role('super_admin','school_admin','accountant') and (supplier_id is null or exists (select 1 from erp_suppliers x where x.id = supplier_id and x.school_id = auth_school_id())));

alter table erp_inventory enable row level security;
drop policy if exists finance_erp_inventory on erp_inventory;
create policy finance_erp_inventory on erp_inventory for all to authenticated
  using (school_id = auth_school_id() and has_role('super_admin','school_admin','accountant'))
  with check (school_id = auth_school_id() and has_role('super_admin','school_admin','accountant'));

alter table erp_assets enable row level security;
drop policy if exists finance_erp_assets on erp_assets;
create policy finance_erp_assets on erp_assets for all to authenticated
  using (school_id = auth_school_id() and has_role('super_admin','school_admin','accountant'))
  with check (school_id = auth_school_id() and has_role('super_admin','school_admin','accountant'));

-- Sample rows for the demo school only, so the screens are not empty. Each table is filled only if it has no rows yet.
do $$
declare s uuid; sup uuid; acc uuid;
begin
  select id into s from schools where slug = 'test-school';
  if s is null then return; end if;
  if not exists (select 1 from erp_accounts where school_id = s) then
    insert into erp_accounts (school_id, code, name, type) values
      (s,'1000','Cash and bank','asset'), (s,'2000','Payables to suppliers','liability'), (s,'4000','Tuition fees','income'),
      (s,'5000','Salaries','expense'), (s,'5100','Utilities and generator fuel','expense'), (s,'5200','Supplies','expense');
  end if;
  if not exists (select 1 from erp_suppliers where school_id = s) then
    insert into erp_suppliers (school_id, name, phone) values (s,'Demo Stationery Co.','01000000'), (s,'Demo Fuel Supplier','01000001');
  end if;
  select id into sup from erp_suppliers where school_id = s order by name desc limit 1;
  select id into acc from erp_accounts where school_id = s and code = '5200';
  if not exists (select 1 from erp_expenses where school_id = s) then
    insert into erp_expenses (school_id, description, account_id, supplier_id, currency, amount, status) values
      (s,'Classroom supplies', acc, sup, 'USD', 240, 'paid'), (s,'Printer toner', acc, sup, 'USD', 95, 'unpaid');
  end if;
  if not exists (select 1 from erp_purchase_orders where school_id = s) then
    insert into erp_purchase_orders (school_id, po_no, supplier_id, items, currency, total, status) values
      (s,'PO-001', sup, '50 boxes of markers', 'USD', 180, 'received'), (s,'PO-002', sup, '20 reams of A4 paper', 'USD', 110, 'ordered');
  end if;
  if not exists (select 1 from erp_inventory where school_id = s) then
    insert into erp_inventory (school_id, name, category, quantity, unit, reorder_level, unit_cost_usd) values
      (s,'A4 paper','Stationery',8,'ream',10,5.5), (s,'Whiteboard markers','Stationery',60,'box',15,3.6);
  end if;
  if not exists (select 1 from erp_assets where school_id = s) then
    insert into erp_assets (school_id, tag, name, category, cost_usd, life_years, condition) values
      (s,'AST-001','Projector','IT',650,5,'good'), (s,'AST-002','Generator','Power',7800,10,'needs_repair');
  end if;
end $$;
