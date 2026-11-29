-- Phase 56: Internal audits for clients, with automatic reminders (client, 30 Nov 2026).
-- "Create and integrate the automation and notification through Certify.cx / Certify.wiki, email and WhatsApp of
--  ISO 9001:2026 internal audit notifications for clients."
-- Safe to run more than once. Run it in the Supabase SQL editor. The reminder rules themselves are added to
-- notification_rules by the notification engine the next time it runs (api/_notifyEngine.js, daily cron), so nothing else to do.
--
-- This is the CLIENT's own audit programme (ISO 9001 clause 9.2): which internal audits they plan, the findings, and the
-- date each corrective action is due. It is separate from public.qms_audits, which is Certify.cx's own QMS (Super Admin only).
--   client_audits           one row per internal audit a client plans or completes
--   client_audit_findings   findings from an audit; a nonconformity carries the date its corrective action is due
-- Row-level security: a client sees and edits only their own rows; super admins can see and edit all.

CREATE TABLE IF NOT EXISTS public.client_audits (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title          text NOT NULL,
  standard       text NOT NULL DEFAULT 'ISO 9001:2026',
  scope          text,
  clauses        text[] NOT NULL DEFAULT '{}',
  planned_date   date NOT NULL,
  completed_date date,
  lead_auditor   text,
  auditee        text,
  status         text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'in_progress', 'completed', 'cancelled')),
  summary        text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS client_audits_client_idx ON public.client_audits (client_id, planned_date);
CREATE INDEX IF NOT EXISTS client_audits_due_idx ON public.client_audits (status, planned_date);

CREATE TABLE IF NOT EXISTS public.client_audit_findings (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_id      uuid NOT NULL REFERENCES public.client_audits(id) ON DELETE CASCADE,
  client_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  clause        text,
  kind          text NOT NULL DEFAULT 'conformity' CHECK (kind IN ('conformity', 'observation', 'minor_nc', 'major_nc', 'opportunity')),
  statement     text NOT NULL,
  action_due    date,
  action_status text NOT NULL DEFAULT 'open' CHECK (action_status IN ('open', 'closed')),
  closed_at     timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS client_audit_findings_audit_idx ON public.client_audit_findings (audit_id);
CREATE INDEX IF NOT EXISTS client_audit_findings_due_idx ON public.client_audit_findings (action_status, action_due);

ALTER TABLE public.client_audits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_audit_findings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "client_audits_owner" ON public.client_audits;
CREATE POLICY "client_audits_owner" ON public.client_audits
  FOR ALL TO authenticated
  USING (client_id = auth.uid())
  WITH CHECK (client_id = auth.uid());

DROP POLICY IF EXISTS "client_audits_super_admin" ON public.client_audits;
CREATE POLICY "client_audits_super_admin" ON public.client_audits
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'super_admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'super_admin'));

-- A finding must belong to the same client as its audit, so one client cannot attach a finding to another's audit.
DROP POLICY IF EXISTS "client_audit_findings_owner" ON public.client_audit_findings;
CREATE POLICY "client_audit_findings_owner" ON public.client_audit_findings
  FOR ALL TO authenticated
  USING (client_id = auth.uid())
  WITH CHECK (
    client_id = auth.uid()
    AND EXISTS (SELECT 1 FROM public.client_audits a WHERE a.id = audit_id AND a.client_id = auth.uid())
  );

DROP POLICY IF EXISTS "client_audit_findings_super_admin" ON public.client_audit_findings;
CREATE POLICY "client_audit_findings_super_admin" ON public.client_audit_findings
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'super_admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'super_admin'));

-- Keep updated_at honest when an audit changes.
CREATE OR REPLACE FUNCTION public.client_audits_touch() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;
DROP TRIGGER IF EXISTS client_audits_touch ON public.client_audits;
CREATE TRIGGER client_audits_touch BEFORE UPDATE ON public.client_audits
  FOR EACH ROW EXECUTE FUNCTION public.client_audits_touch();
