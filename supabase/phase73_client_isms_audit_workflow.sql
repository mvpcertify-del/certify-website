-- Phase 73: client audit evidence and verified corrective-action closure.
-- Extends the tenant-scoped audit tables created in phase 56. No data is exposed to a new role.
-- Run in Supabase after phase 56; safe to run more than once.

ALTER TABLE public.client_audit_findings
  ADD COLUMN IF NOT EXISTS evidence text,
  ADD COLUMN IF NOT EXISTS root_cause text,
  ADD COLUMN IF NOT EXISTS corrective_action text,
  ADD COLUMN IF NOT EXISTS action_owner text,
  ADD COLUMN IF NOT EXISTS closure_verification text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE OR REPLACE FUNCTION public.client_audit_finding_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.action_status = 'closed' THEN
    IF coalesce(btrim(NEW.root_cause), '') = '' THEN
      RAISE EXCEPTION 'A corrective action cannot be closed without a root cause.';
    END IF;
    IF coalesce(btrim(NEW.corrective_action), '') = '' THEN
      RAISE EXCEPTION 'A corrective action cannot be closed without a corrective action record.';
    END IF;
    IF coalesce(btrim(NEW.closure_verification), '') = '' THEN
      RAISE EXCEPTION 'A corrective action cannot be closed without verification.';
    END IF;
  ELSIF TG_OP = 'UPDATE' AND NEW.action_status = 'closed' AND OLD.action_status IS DISTINCT FROM 'closed' THEN
    IF coalesce(btrim(NEW.root_cause), '') = '' THEN
      RAISE EXCEPTION 'A corrective action cannot be closed without a root cause.';
    END IF;
    IF coalesce(btrim(NEW.corrective_action), '') = '' THEN
      RAISE EXCEPTION 'A corrective action cannot be closed without a corrective action record.';
    END IF;
    IF coalesce(btrim(NEW.closure_verification), '') = '' THEN
      RAISE EXCEPTION 'A corrective action cannot be closed without verification.';
    END IF;
  END IF;

  IF NEW.action_status = 'closed' THEN
    NEW.closed_at := coalesce(NEW.closed_at, now());
  ELSE
    NEW.closed_at := NULL;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS client_audit_finding_guard_trg ON public.client_audit_findings;
CREATE TRIGGER client_audit_finding_guard_trg
  BEFORE INSERT OR UPDATE ON public.client_audit_findings
  FOR EACH ROW EXECUTE FUNCTION public.client_audit_finding_guard();

-- Each grant is scoped to one audit, not the whole client account.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'client_audits_id_client_id_uniq'
      AND conrelid = 'public.client_audits'::regclass
  ) THEN
    ALTER TABLE public.client_audits
      ADD CONSTRAINT client_audits_id_client_id_uniq UNIQUE (id, client_id);
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.client_audit_review_access (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_id uuid NOT NULL,
  client_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  auditor_email text NOT NULL CHECK (position('@' in auditor_email) > 1),
  granted_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT client_audit_review_access_audit_fk
    FOREIGN KEY (audit_id, client_id)
    REFERENCES public.client_audits(id, client_id) ON DELETE CASCADE,
  -- Allow a one-minute request/clock tolerance so a client-generated exact 90-day expiry passes.
  CONSTRAINT client_audit_review_access_expiry_check
    CHECK (expires_at > created_at AND expires_at <= created_at + interval '90 days' + interval '1 minute')
);
CREATE UNIQUE INDEX IF NOT EXISTS client_audit_review_access_active_idx
  ON public.client_audit_review_access (audit_id, lower(auditor_email))
  WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS client_audit_review_access_auditor_idx
  ON public.client_audit_review_access (lower(auditor_email), expires_at)
  WHERE revoked_at IS NULL;

ALTER TABLE public.client_audit_review_access ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.client_audit_review_access TO authenticated;

DROP POLICY IF EXISTS client_audit_review_access_owner ON public.client_audit_review_access;
CREATE POLICY client_audit_review_access_owner ON public.client_audit_review_access
  FOR ALL TO authenticated
  USING (
    client_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'super_admin')
  )
  WITH CHECK (
    client_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'super_admin')
  );

DROP POLICY IF EXISTS client_audit_review_access_assigned_auditor ON public.client_audit_review_access;
CREATE POLICY client_audit_review_access_assigned_auditor ON public.client_audit_review_access
  FOR SELECT TO authenticated
  USING (
    revoked_at IS NULL
    AND expires_at > now()
    AND lower(auditor_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'auditor')
  );

-- The reviewer policies are SELECT-only. Existing client owner and super-admin policies still
-- govern writes, so an assigned auditor cannot change audits, findings, or closure records.
DROP POLICY IF EXISTS client_audits_assigned_auditor_read ON public.client_audits;
CREATE POLICY client_audits_assigned_auditor_read ON public.client_audits
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'auditor')
    AND EXISTS (
      SELECT 1 FROM public.client_audit_review_access access
      WHERE access.audit_id = client_audits.id
        AND access.client_id = client_audits.client_id
        AND access.revoked_at IS NULL
        AND access.expires_at > now()
        AND lower(access.auditor_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

DROP POLICY IF EXISTS client_audit_findings_assigned_auditor_read ON public.client_audit_findings;
CREATE POLICY client_audit_findings_assigned_auditor_read ON public.client_audit_findings
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'auditor')
    AND EXISTS (
      SELECT 1 FROM public.client_audit_review_access access
      WHERE access.audit_id = client_audit_findings.audit_id
        AND access.client_id = client_audit_findings.client_id
        AND access.revoked_at IS NULL
        AND access.expires_at > now()
        AND lower(access.auditor_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );
