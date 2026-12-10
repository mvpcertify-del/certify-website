-- =====================================================================
-- phase59 - Certify.cx CRM, Phase 1: Sales CRM + Operations CRM + CRM Intern
-- =====================================================================
--
-- Client, 11 Dec ("CRM is priority"): six college interns for 60 days search
-- for Certification Bodies, auditors and clients and keep them in the CRM.
--
--   Sales CRM       leads, accounts (companies), contacts, opportunities,
--                   activities / follow-ups
--   Operations CRM  providers (CB, auditor, consultant, trainer, inspector),
--                   kept apart from the customer pipeline, approved by the
--                   Super Admin before they count as registered
--
-- Access role 'crm_intern': may read, add and update CRM records. May NOT
-- delete, approve providers, or reach anything else on the platform. Ending an
-- internship = deactivate the user (profiles.is_active = false).
--
-- Every insert and change is recorded in crm_audit with who and when (ISO 9001
-- traceability), by database trigger, so no screen can forget to record it.
--
-- Idempotent: safe to run more than once.
-- =====================================================================

BEGIN;

-- ---------- 0. allow the new role where a CHECK constraint lists roles ----------
DO $$
DECLARE roles text := '''super_admin'',''regional_admin'',''auditor'',''certification_body'',''client'',''referral'',''consultancy'',''contractor'',''finance'',''crm_intern''';
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_role_check') THEN
    ALTER TABLE public.profiles DROP CONSTRAINT profiles_role_check;
    EXECUTE format('ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check CHECK (role IN (%s)) NOT VALID', roles);
  END IF;
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'custom_permissions_role_check') THEN
    ALTER TABLE public.custom_permissions DROP CONSTRAINT custom_permissions_role_check;
    EXECUTE format('ALTER TABLE public.custom_permissions ADD CONSTRAINT custom_permissions_role_check CHECK (role IN (%s)) NOT VALID', roles);
  END IF;
END $$;

-- ---------- 1. who is asking ----------
CREATE OR REPLACE FUNCTION public.crm_role() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid() AND coalesce(is_active, true);
$$;

-- ---------- 2. tables ----------
CREATE TABLE IF NOT EXISTS public.crm_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  country text, city text, industry text, website text, email text, phone text,
  employees integer, locations integer,
  standards text,
  certification_status text,
  certificate_expiry date,
  status text NOT NULL DEFAULT 'prospect' CHECK (status IN ('prospect','customer','inactive')),
  source text, notes text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid, created_by_name text, updated_by uuid, updated_by_name text
);
CREATE UNIQUE INDEX IF NOT EXISTS crm_accounts_name_uq ON public.crm_accounts (lower(btrim(name)), lower(coalesce(country,'')));

CREATE TABLE IF NOT EXISTS public.crm_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  account_id uuid REFERENCES public.crm_accounts(id) ON DELETE SET NULL,
  job_title text, email text, phone text, whatsapp text, linkedin text, country text, notes text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid, created_by_name text, updated_by uuid, updated_by_name text
);
CREATE UNIQUE INDEX IF NOT EXISTS crm_contacts_email_uq ON public.crm_contacts (lower(btrim(email))) WHERE coalesce(btrim(email),'') <> '';

CREATE TABLE IF NOT EXISTS public.crm_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  company text, email text, phone text, country text, standards text,
  source text NOT NULL DEFAULT 'manual',
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','qualified','unqualified','converted')),
  next_follow_up date, notes text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid, created_by_name text, updated_by uuid, updated_by_name text
);
CREATE UNIQUE INDEX IF NOT EXISTS crm_leads_email_uq ON public.crm_leads (lower(btrim(email))) WHERE coalesce(btrim(email),'') <> '';

CREATE TABLE IF NOT EXISTS public.crm_opportunities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  account_id uuid REFERENCES public.crm_accounts(id) ON DELETE SET NULL,
  lead_id uuid REFERENCES public.crm_leads(id) ON DELETE SET NULL,
  stage text NOT NULL DEFAULT 'qualification' CHECK (stage IN ('qualification','needs_analysis','proposal','negotiation','won','lost')),
  value numeric, currency text NOT NULL DEFAULT 'USD',
  expected_close date, standards text, notes text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid, created_by_name text, updated_by uuid, updated_by_name text
);

CREATE TABLE IF NOT EXISTS public.crm_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject text NOT NULL,
  type text NOT NULL DEFAULT 'task' CHECK (type IN ('task','call','email','meeting','whatsapp','note')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','cancelled')),
  due_date date,
  account_id uuid REFERENCES public.crm_accounts(id) ON DELETE SET NULL,
  lead_id uuid REFERENCES public.crm_leads(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid, created_by_name text, updated_by uuid, updated_by_name text
);

CREATE TABLE IF NOT EXISTS public.crm_providers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL CHECK (type IN ('certification_body','auditor','consultant','trainer','inspector')),
  name text NOT NULL,
  contact_person text, email text, phone text, website text, country text, city text,
  standards text, iaf_codes text,
  accreditation_body text, accreditation_number text, accreditation_expiry date,
  qualification text,
  verification_status text NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending','approved','rejected')),
  approved_by uuid, approved_by_name text, approved_at timestamptz,
  source text, notes text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid, created_by_name text, updated_by uuid, updated_by_name text
);
CREATE UNIQUE INDEX IF NOT EXISTS crm_providers_uq ON public.crm_providers (type, lower(btrim(name)), lower(coalesce(country,'')));

-- ---------- 3. traceability ----------
CREATE TABLE IF NOT EXISTS public.crm_audit (
  id bigserial PRIMARY KEY,
  table_name text NOT NULL,
  record_id uuid NOT NULL,
  action text NOT NULL,
  changes jsonb,
  changed_by uuid,
  changed_by_name text,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crm_audit_record_idx ON public.crm_audit (record_id, changed_at DESC);

-- Stamps who/when on the row. Values sent by the browser are ignored.
CREATE OR REPLACE FUNCTION public.crm_stamp() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE who text;
BEGIN
  SELECT coalesce(nullif(btrim(full_name), ''), email) INTO who FROM public.profiles WHERE id = auth.uid();
  IF who IS NULL THEN who := 'System (automatic capture)'; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.created_at := now(); NEW.created_by := auth.uid(); NEW.created_by_name := who;
  ELSE
    NEW.created_at := OLD.created_at; NEW.created_by := OLD.created_by; NEW.created_by_name := OLD.created_by_name;
  END IF;
  NEW.updated_at := now(); NEW.updated_by := auth.uid(); NEW.updated_by_name := who;
  RETURN NEW;
END $$;

-- Provider approval belongs to the Super Admin alone.
CREATE OR REPLACE FUNCTION public.crm_provider_approval() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.verification_status := 'pending'; NEW.approved_by := NULL; NEW.approved_by_name := NULL; NEW.approved_at := NULL;
  ELSIF NEW.verification_status IS DISTINCT FROM OLD.verification_status THEN
    IF public.crm_role() IS DISTINCT FROM 'super_admin' THEN
      RAISE EXCEPTION 'Only the Super Admin can approve or reject a provider';
    END IF;
    NEW.approved_by := auth.uid(); NEW.approved_at := now();
    SELECT coalesce(nullif(btrim(full_name), ''), email) INTO NEW.approved_by_name FROM public.profiles WHERE id = auth.uid();
  ELSE
    NEW.approved_by := OLD.approved_by; NEW.approved_by_name := OLD.approved_by_name; NEW.approved_at := OLD.approved_at;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.crm_log() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE diff jsonb;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    SELECT jsonb_object_agg(n.key, jsonb_build_object('from', o.value, 'to', n.value)) INTO diff
      FROM jsonb_each(to_jsonb(NEW)) n
      JOIN jsonb_each(to_jsonb(OLD)) o USING (key)
     WHERE n.value IS DISTINCT FROM o.value
       AND n.key NOT IN ('updated_at','updated_by','updated_by_name');
    IF diff IS NULL THEN RETURN NEW; END IF;
  END IF;
  INSERT INTO public.crm_audit (table_name, record_id, action, changes, changed_by, changed_by_name)
  VALUES (TG_TABLE_NAME, NEW.id, CASE TG_OP WHEN 'INSERT' THEN 'created' ELSE 'updated' END, diff, NEW.updated_by, NEW.updated_by_name);
  RETURN NEW;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['crm_accounts','crm_contacts','crm_leads','crm_opportunities','crm_activities','crm_providers'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I_stamp ON public.%I', t, t);
    EXECUTE format('CREATE TRIGGER %I_stamp BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.crm_stamp()', t, t);
    EXECUTE format('DROP TRIGGER IF EXISTS %I_log ON public.%I', t, t);
    EXECUTE format('CREATE TRIGGER %I_log AFTER INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.crm_log()', t, t);

    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS crm_read ON public.%I', t);
    EXECUTE format('CREATE POLICY crm_read ON public.%I FOR SELECT TO authenticated USING (public.crm_role() IN (''super_admin'',''crm_intern''))', t);
    EXECUTE format('DROP POLICY IF EXISTS crm_add ON public.%I', t);
    EXECUTE format('CREATE POLICY crm_add ON public.%I FOR INSERT TO authenticated WITH CHECK (public.crm_role() IN (''super_admin'',''crm_intern''))', t);
    EXECUTE format('DROP POLICY IF EXISTS crm_change ON public.%I', t);
    EXECUTE format('CREATE POLICY crm_change ON public.%I FOR UPDATE TO authenticated USING (public.crm_role() IN (''super_admin'',''crm_intern'')) WITH CHECK (public.crm_role() IN (''super_admin'',''crm_intern''))', t);
    EXECUTE format('DROP POLICY IF EXISTS crm_remove ON public.%I', t);
    EXECUTE format('CREATE POLICY crm_remove ON public.%I FOR DELETE TO authenticated USING (public.crm_role() = ''super_admin'')', t);
  END LOOP;
END $$;

DROP TRIGGER IF EXISTS crm_providers_approval ON public.crm_providers;
CREATE TRIGGER crm_providers_approval BEFORE INSERT OR UPDATE ON public.crm_providers
  FOR EACH ROW EXECUTE FUNCTION public.crm_provider_approval();

-- History is read-only for everyone; only the triggers above write it.
ALTER TABLE public.crm_audit ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crm_audit_read ON public.crm_audit;
CREATE POLICY crm_audit_read ON public.crm_audit FOR SELECT TO authenticated
  USING (public.crm_role() IN ('super_admin','crm_intern'));

-- ---------- 4. convert a lead (account + contact + opportunity, all or nothing) ----------
CREATE OR REPLACE FUNCTION public.crm_convert_lead(p_lead uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE l public.crm_leads; acc uuid; opp uuid; acc_name text;
BEGIN
  SELECT * INTO l FROM public.crm_leads WHERE id = p_lead FOR UPDATE;
  IF l.id IS NULL THEN RAISE EXCEPTION 'Lead not found'; END IF;
  IF l.status = 'converted' THEN RAISE EXCEPTION 'This lead is already converted'; END IF;
  acc_name := coalesce(nullif(btrim(l.company), ''), l.name);

  SELECT id INTO acc FROM public.crm_accounts
   WHERE lower(btrim(name)) = lower(btrim(acc_name)) AND lower(coalesce(country,'')) = lower(coalesce(l.country,''));
  IF acc IS NULL THEN
    INSERT INTO public.crm_accounts (name, country, email, phone, standards, source)
    VALUES (acc_name, l.country, l.email, l.phone, l.standards, l.source) RETURNING id INTO acc;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.crm_contacts WHERE coalesce(btrim(l.email),'') <> '' AND lower(btrim(email)) = lower(btrim(l.email))) THEN
    INSERT INTO public.crm_contacts (name, account_id, email, phone, country)
    VALUES (l.name, acc, l.email, l.phone, l.country);
  END IF;

  INSERT INTO public.crm_opportunities (title, account_id, lead_id, standards)
  VALUES (acc_name || coalesce(' - ' || nullif(btrim(l.standards), ''), ''), acc, l.id, l.standards) RETURNING id INTO opp;

  UPDATE public.crm_leads SET status = 'converted' WHERE id = l.id;
  RETURN opp;
END $$;

-- ---------- 5. automatic lead capture ----------
-- A capture problem must never break sign-up or the website chat: errors are swallowed.
CREATE OR REPLACE FUNCTION public.crm_capture_signup() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.role = 'client' AND coalesce(btrim(NEW.email),'') <> '' THEN
    INSERT INTO public.crm_leads (name, company, email, country, source)
    VALUES (coalesce(nullif(btrim(NEW.full_name),''), NEW.email), NEW.company_name, NEW.email, NEW.country, 'Website registration')
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'crm_capture_signup: %', SQLERRM;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.crm_capture_sara() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.crm_leads (name, email, source, notes)
  VALUES (NEW.email, NEW.email, 'Sara AI', NEW.interest)
  ON CONFLICT DO NOTHING;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'crm_capture_sara: %', SQLERRM;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS crm_capture_signup_trg ON public.profiles;
CREATE TRIGGER crm_capture_signup_trg AFTER INSERT ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.crm_capture_signup();

DROP TRIGGER IF EXISTS crm_capture_sara_trg ON public.sara_leads;
CREATE TRIGGER crm_capture_sara_trg AFTER INSERT ON public.sara_leads
  FOR EACH ROW EXECUTE FUNCTION public.crm_capture_sara();

-- Existing clients and chat leads, once.
INSERT INTO public.crm_leads (name, company, email, country, source)
SELECT coalesce(nullif(btrim(p.full_name),''), p.email), p.company_name, p.email, p.country, 'Website registration'
  FROM public.profiles p WHERE p.role = 'client' AND coalesce(btrim(p.email),'') <> ''
ON CONFLICT DO NOTHING;
INSERT INTO public.crm_leads (name, email, source, notes)
SELECT s.email, s.email, 'Sara AI', s.interest FROM public.sara_leads s
ON CONFLICT DO NOTHING;

COMMIT;

-- Verify:
-- SELECT source, count(*) FROM public.crm_leads GROUP BY source;
