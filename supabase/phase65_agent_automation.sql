-- =====================================================
-- Phase 65 — Lora and Monica run by themselves (14 Dec 2026)
-- On/off switch per agent (off until the Super Admin turns it on) and a run log.
-- Needs phase62. Idempotent.
-- =====================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.agent_settings (
  agent text PRIMARY KEY CHECK (agent IN ('lora','monica')),
  enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.agent_settings (agent) VALUES ('lora'), ('monica') ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.agent_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent text NOT NULL,
  trigger text NOT NULL CHECK (trigger IN ('schedule','manual')),
  ok boolean NOT NULL,
  summary text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.agent_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_runs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS agent_settings_admin ON public.agent_settings;
CREATE POLICY agent_settings_admin ON public.agent_settings FOR ALL TO authenticated
  USING (public.crm_role() = 'super_admin') WITH CHECK (public.crm_role() = 'super_admin');
-- Only the server writes the log.
DROP POLICY IF EXISTS agent_runs_read ON public.agent_runs;
CREATE POLICY agent_runs_read ON public.agent_runs FOR SELECT TO authenticated
  USING (public.crm_role() = 'super_admin');

COMMIT;
