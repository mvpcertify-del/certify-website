-- =====================================================
-- Phase 63 — Country Licensed Partners (14 Dec 2026)
--
-- One Certify.cx platform for every partner: a registry of licensed partners,
-- one or more per country. A partner keeps their own account and role; being
-- in the registry as 'active' adds a panel on their dashboard with figures for
-- their own country only (counts, no client names or records).
--
-- First partner: CERTIFY INTERNATIONAL OPC PRIVATE LIMITED, India, account
-- india@certify.cx. Idempotent. Needs phase59 (crm_role) first.
-- =====================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.licensed_partners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_name text NOT NULL CHECK (length(btrim(company_name)) > 0),
  country text NOT NULL CHECK (length(btrim(country)) > 0),
  account_email text NOT NULL CHECK (length(btrim(account_email)) > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','suspended')),
  activated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS licensed_partners_uq
  ON public.licensed_partners (lower(account_email), lower(country));

ALTER TABLE public.licensed_partners ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS partners_admin ON public.licensed_partners;
CREATE POLICY partners_admin ON public.licensed_partners FOR ALL TO authenticated
  USING (public.crm_role() = 'super_admin') WITH CHECK (public.crm_role() = 'super_admin');

-- The only thing a partner can read. It works from the signed-in account, takes
-- no input, and returns totals for that partner's own country.
CREATE OR REPLACE FUNCTION public.my_partner_summary()
RETURNS TABLE (company_name text, country text, clients bigint, applications bigint, in_progress bigint, certified bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT lp.company_name, lp.country,
    (SELECT count(*) FROM profiles c WHERE c.role = 'client' AND c.id <> me.id AND lower(btrim(c.country)) = lower(btrim(lp.country))),
    (SELECT count(*) FROM applications a JOIN profiles c ON c.id = a.client_id WHERE lower(btrim(c.country)) = lower(btrim(lp.country))),
    (SELECT count(*) FROM applications a JOIN profiles c ON c.id = a.client_id WHERE lower(btrim(c.country)) = lower(btrim(lp.country)) AND a.status IN ('pending','in_review','audit_scheduled')),
    (SELECT count(*) FROM applications a JOIN profiles c ON c.id = a.client_id WHERE lower(btrim(c.country)) = lower(btrim(lp.country)) AND a.status = 'approved')
  FROM licensed_partners lp
  JOIN profiles me ON lower(me.email) = lower(lp.account_email)
  WHERE me.id = auth.uid() AND lp.status = 'active' AND coalesce(me.is_active, true);
$$;
REVOKE ALL ON FUNCTION public.my_partner_summary() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.my_partner_summary() TO authenticated;

INSERT INTO public.licensed_partners (company_name, country, account_email, status, activated_at)
VALUES ('CERTIFY INTERNATIONAL OPC PRIVATE LIMITED', 'India', 'india@certify.cx', 'active', now())
ON CONFLICT (lower(account_email), lower(country)) DO NOTHING;

COMMIT;
