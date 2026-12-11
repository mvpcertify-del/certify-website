-- =====================================================================
-- phase60 - CRM: lead categories, KPI targets, approved message templates
-- =====================================================================
--
-- Client, 11 Dec: interns add new leads for 1. Clients 2. CBs 3. Auditors
-- 4. Consultants 5. Affiliates 6. Investors; engage them only with approved
-- Email / WhatsApp / LinkedIn templates; see KPI tasks assigned, achieved and
-- unachieved on their dashboard. They may add and edit, never delete.
--
-- Needs phase59. Idempotent: safe to run more than once.
-- =====================================================================

BEGIN;

ALTER TABLE public.crm_leads ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'client';
ALTER TABLE public.crm_leads DROP CONSTRAINT IF EXISTS crm_leads_category_check;
ALTER TABLE public.crm_leads ADD CONSTRAINT crm_leads_category_check
  CHECK (category IN ('client','certification_body','auditor','consultant','affiliate','investor'));

CREATE TABLE IF NOT EXISTS public.crm_kpi_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('client','certification_body','auditor','consultant','affiliate','investor')),
  target integer NOT NULL CHECK (target > 0),
  start_date date NOT NULL,
  due_date date NOT NULL CHECK (due_date >= start_date),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid, created_by_name text, updated_by uuid, updated_by_name text
);

CREATE TABLE IF NOT EXISTS public.crm_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  channel text NOT NULL DEFAULT 'email' CHECK (channel IN ('email','whatsapp','linkedin')),
  subject text,
  body text NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved')),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid, created_by_name text, updated_by uuid, updated_by_name text
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['crm_kpi_targets','crm_templates'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I_stamp ON public.%I', t, t);
    EXECUTE format('CREATE TRIGGER %I_stamp BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.crm_stamp()', t, t);
    EXECUTE format('DROP TRIGGER IF EXISTS %I_log ON public.%I', t, t);
    EXECUTE format('CREATE TRIGGER %I_log AFTER INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.crm_log()', t, t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS crm_admin ON public.%I', t);
    EXECUTE format('CREATE POLICY crm_admin ON public.%I FOR ALL TO authenticated USING (public.crm_role() = ''super_admin'') WITH CHECK (public.crm_role() = ''super_admin'')', t);
  END LOOP;
END $$;

-- An intern sees only their own targets, and only approved templates.
DROP POLICY IF EXISTS crm_own_targets ON public.crm_kpi_targets;
CREATE POLICY crm_own_targets ON public.crm_kpi_targets FOR SELECT TO authenticated
  USING (public.crm_role() = 'crm_intern' AND user_id = auth.uid());
DROP POLICY IF EXISTS crm_approved_templates ON public.crm_templates;
CREATE POLICY crm_approved_templates ON public.crm_templates FOR SELECT TO authenticated
  USING (public.crm_role() = 'crm_intern' AND status = 'approved');

-- Names for the "assign to" list; returns nothing to anyone but the Super Admin.
CREATE OR REPLACE FUNCTION public.crm_people() RETURNS TABLE (id uuid, name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, coalesce(nullif(btrim(p.full_name), ''), p.email)
    FROM public.profiles p
   WHERE p.role = 'crm_intern' AND coalesce(p.is_active, true) AND public.crm_role() = 'super_admin'
   ORDER BY 2;
$$;

COMMIT;
