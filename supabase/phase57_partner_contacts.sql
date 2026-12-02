-- Phase 57: Contacts for affiliates (client, 2 Dec 2026).
-- "Enable interns (affiliates) to add the details of contacted Clients, Certification Bodies and Auditors."
-- One table, three kinds. Clients that an affiliate wants invited and tracked for commission still go through the Clients
-- screen (public.referrals); this is the affiliate's own contact book and follow-up status for all three kinds.
-- Safe to run more than once. Run it in the Supabase SQL editor.
--
-- Row-level security: an affiliate (or consultancy) sees and edits only their own contacts; super admins see everything.

CREATE TABLE IF NOT EXISTS public.partner_contacts (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind         text NOT NULL CHECK (kind IN ('client', 'certification_body', 'auditor')),
  name         text NOT NULL,
  organisation text,
  country      text,
  email        text,
  whatsapp     text,
  website      text,
  standards    text[] NOT NULL DEFAULT '{}',
  status       text NOT NULL DEFAULT 'contacted' CHECK (status IN ('contacted', 'meeting_booked', 'interested', 'not_interested')),
  notes        text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  -- at least one way to reach them
  CONSTRAINT partner_contacts_reachable CHECK (coalesce(btrim(email), '') <> '' OR coalesce(btrim(whatsapp), '') <> '')
);
CREATE INDEX IF NOT EXISTS partner_contacts_owner_idx ON public.partner_contacts (owner_id, kind, created_at DESC);

ALTER TABLE public.partner_contacts ENABLE ROW LEVEL SECURITY;

-- Only an affiliate or consultancy (or a super admin) can own contacts, and only their own.
DROP POLICY IF EXISTS "partner_contacts_owner" ON public.partner_contacts;
CREATE POLICY "partner_contacts_owner" ON public.partner_contacts
  FOR ALL TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (
    owner_id = auth.uid()
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role IN ('referral', 'consultancy', 'super_admin'))
  );

DROP POLICY IF EXISTS "partner_contacts_super_admin" ON public.partner_contacts;
CREATE POLICY "partner_contacts_super_admin" ON public.partner_contacts
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'super_admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'super_admin'));

CREATE OR REPLACE FUNCTION public.partner_contacts_touch() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;
DROP TRIGGER IF EXISTS partner_contacts_touch ON public.partner_contacts;
CREATE TRIGGER partner_contacts_touch BEFORE UPDATE ON public.partner_contacts
  FOR EACH ROW EXECUTE FUNCTION public.partner_contacts_touch();
