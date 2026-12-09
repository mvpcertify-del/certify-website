-- =====================================================================
-- phase58 - Investor campaigns: traceability and approval record (ISO 9001)
-- =====================================================================
--
-- Client, 9 Dec: "There should be a field of any edited or updated content
-- with date & person information ... in ISO 9001, there should be
-- traceability & approval system."
--
-- investor_campaigns already has created_by / created_at / updated_at, but
-- updated_at changes with no name beside it and nothing records who approved
-- the send. Added here:
--   updated_by    who last changed subject/body (set by api/_investorCampaigns.js)
--   approved_by / approved_at
--                 who approved the campaign and when. Sending IS the approval:
--                 the Super Admin confirms the send, and that confirmation is
--                 recorded under their name.
--   investor_campaign_revisions
--                 append-only log, one row per created / edited / approved_sent
--                 event with a full copy of the subject and body at that moment,
--                 so any past version can be shown and nothing is overwritten.
--
-- Idempotent: safe to run more than once.
-- =====================================================================

BEGIN;

ALTER TABLE public.investor_campaigns
  ADD COLUMN IF NOT EXISTS updated_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS approved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS approved_at timestamptz;

COMMENT ON COLUMN public.investor_campaigns.updated_by IS
  'Super Admin who last changed the subject or body (phase58). NULL = never edited since creation, or an AI draft nobody has touched.';
COMMENT ON COLUMN public.investor_campaigns.approved_by IS
  'Super Admin who approved the campaign for sending (phase58). Set when the send is confirmed.';

CREATE TABLE IF NOT EXISTS public.investor_campaign_revisions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.investor_campaigns(id) ON DELETE CASCADE,
  action      text NOT NULL,
  subject     text NOT NULL,
  body        text NOT NULL,
  changed_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  -- NULL changed_by on a 'created' row = drafted by the weekly AI job.
  changed_at  timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'investor_campaign_revisions_action_check') THEN
    ALTER TABLE public.investor_campaign_revisions
      ADD CONSTRAINT investor_campaign_revisions_action_check
      CHECK (action IN ('created', 'edited', 'approved_sent'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS investor_campaign_revisions_campaign_idx
  ON public.investor_campaign_revisions (campaign_id, changed_at DESC);

COMMENT ON TABLE public.investor_campaign_revisions IS
  'Append-only history of investor campaign content: who created, edited and approved it, when, and exactly what the text was at that moment (phase58, ISO 9001 traceability).';

-- Backfill: campaigns that existed before this migration get one starting
-- revision, so their history is not empty. updated_by starts as the author.
UPDATE public.investor_campaigns SET updated_by = created_by WHERE updated_by IS NULL AND created_by IS NOT NULL;

INSERT INTO public.investor_campaign_revisions (campaign_id, action, subject, body, changed_by, changed_at)
SELECT c.id, 'created', c.subject, c.body, c.created_by, c.created_at
FROM public.investor_campaigns c
WHERE NOT EXISTS (SELECT 1 FROM public.investor_campaign_revisions r WHERE r.campaign_id = c.id);

-- Super Admin may read and add history; nobody may change or delete a row.
ALTER TABLE public.investor_campaign_revisions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "investor_campaign_revisions_super_admin_select" ON public.investor_campaign_revisions;
CREATE POLICY "investor_campaign_revisions_super_admin_select"
  ON public.investor_campaign_revisions FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'super_admin'));

DROP POLICY IF EXISTS "investor_campaign_revisions_super_admin_insert" ON public.investor_campaign_revisions;
CREATE POLICY "investor_campaign_revisions_super_admin_insert"
  ON public.investor_campaign_revisions FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'super_admin'));

COMMIT;

-- Verify:
-- SELECT column_name FROM information_schema.columns
--  WHERE table_name = 'investor_campaigns' AND column_name IN ('updated_by','approved_by','approved_at');
-- SELECT action, count(*) FROM public.investor_campaign_revisions GROUP BY action;
