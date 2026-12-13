-- =====================================================
-- Phase 62 (13 Dec 2026)
--   1. MICRO offer price range is now USD 494 to 994.
--   2. New restricted role 'isms_developer' (contracted developer of the
--      ISO/IEC 27001 internal audit system) and her progress log.
--   3. AI agents Lora (leads) and Monica (marketing content + CEO approval).
-- Idempotent. Run once in the Supabase SQL editor. Needs phase59 first.
-- =====================================================
BEGIN;

-- ---------- 1. MICRO price range ----------
-- NOT VALID keeps older requests (up to 1,500) as they are; new rows are checked.
ALTER TABLE public.micro_offer_requests DROP CONSTRAINT IF EXISTS micro_offer_requests_budget_usd_check;
ALTER TABLE public.micro_offer_requests
  ADD CONSTRAINT micro_offer_requests_budget_usd_check CHECK (budget_usd BETWEEN 494 AND 994) NOT VALID;

-- ---------- 2. restricted developer role ----------
DO $$
DECLARE roles text := '''super_admin'',''regional_admin'',''auditor'',''certification_body'',''client'',''referral'',''consultancy'',''contractor'',''finance'',''crm_intern'',''isms_developer''';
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

CREATE TABLE IF NOT EXISTS public.isms_dev_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  note text NOT NULL CHECK (length(btrim(note)) > 0),
  link text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.isms_dev_updates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isms_read ON public.isms_dev_updates;
CREATE POLICY isms_read ON public.isms_dev_updates FOR SELECT TO authenticated
  USING (public.crm_role() = 'super_admin' OR (public.crm_role() = 'isms_developer' AND user_id = auth.uid()));
DROP POLICY IF EXISTS isms_add ON public.isms_dev_updates;
CREATE POLICY isms_add ON public.isms_dev_updates FOR INSERT TO authenticated
  WITH CHECK (public.crm_role() IN ('super_admin','isms_developer') AND user_id = auth.uid());

-- ---------- 3. Lora and Monica ----------
ALTER TABLE public.crm_leads ADD COLUMN IF NOT EXISTS shared_with_monica_at timestamptz;

CREATE TABLE IF NOT EXISTS public.agent_content (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  channel text NOT NULL DEFAULT 'linkedin',
  body text NOT NULL,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','pending_ceo','changes_requested','approved','posted')),
  ceo_feedback text,
  approved_at timestamptz,
  posted_at timestamptz,
  posted_link text,
  shared_with_sara_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.agent_content ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS agent_content_admin ON public.agent_content;
CREATE POLICY agent_content_admin ON public.agent_content FOR ALL TO authenticated
  USING (public.crm_role() = 'super_admin') WITH CHECK (public.crm_role() = 'super_admin');

-- Nothing can be marked posted unless it was approved first; editing the text
-- of approved content sends it back to draft.
CREATE OR REPLACE FUNCTION public.agent_content_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status IN ('approved','posted') THEN RAISE EXCEPTION 'New content must be approved by the CEO first'; END IF;
    RETURN NEW;
  END IF;
  IF NEW.status = 'posted' AND OLD.status NOT IN ('approved','posted') THEN
    RAISE EXCEPTION 'Content must be approved before it is posted';
  END IF;
  IF (NEW.body IS DISTINCT FROM OLD.body OR NEW.title IS DISTINCT FROM OLD.title) AND OLD.status IN ('approved','pending_ceo') THEN
    NEW.status := 'draft';
    NEW.approved_at := NULL;
  END IF;
  IF NEW.status = 'approved' AND OLD.status <> 'approved' THEN NEW.approved_at := now(); END IF;
  IF NEW.status = 'posted' AND OLD.status <> 'posted' THEN NEW.posted_at := now(); END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS agent_content_guard ON public.agent_content;
CREATE TRIGGER agent_content_guard BEFORE INSERT OR UPDATE ON public.agent_content
  FOR EACH ROW EXECUTE FUNCTION public.agent_content_guard();

COMMIT;
