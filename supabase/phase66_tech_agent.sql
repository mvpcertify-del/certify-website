-- =====================================================
-- Phase 66 — Technical agent, error log and agent tasks (15 Dec 2026)
--   error_logs     errors from browsers and from the checks, one row per kind of error
--   health_checks  every uptime check
--   agent_tasks    numbered tasks with start and end dates for each agent
-- Needs phase65. Idempotent. Only the server writes logs; only the Super Admin reads them.
-- =====================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.error_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL CHECK (source IN ('browser','server','health')),
  level text NOT NULL DEFAULT 'error' CHECK (level IN ('info','warning','error','critical')),
  message text NOT NULL,
  details text,
  url text,
  fingerprint text NOT NULL UNIQUE,
  occurrences integer NOT NULL DEFAULT 1,
  first_seen timestamptz NOT NULL DEFAULT now(),
  last_seen timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
  diagnosis text,
  last_alerted_at timestamptz
);
CREATE INDEX IF NOT EXISTS error_logs_status_seen_idx ON public.error_logs (status, last_seen DESC);

CREATE TABLE IF NOT EXISTS public.health_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target text NOT NULL,
  ok boolean NOT NULL,
  status_code integer,
  ms integer,
  detail text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS health_checks_target_idx ON public.health_checks (target, created_at DESC);

CREATE TABLE IF NOT EXISTS public.agent_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent text NOT NULL CHECK (agent IN ('lora','monica','tech')),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 300),
  start_date date NOT NULL,
  end_date date NOT NULL,
  status text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','in_progress','done','blocked')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date)
);

-- The technical agent gets its own on/off switch. It is on from the start: it only reads public
-- addresses and emails the admins when something fails.
ALTER TABLE public.agent_settings DROP CONSTRAINT IF EXISTS agent_settings_agent_check;
ALTER TABLE public.agent_settings ADD CONSTRAINT agent_settings_agent_check CHECK (agent IN ('lora','monica','tech'));
INSERT INTO public.agent_settings (agent, enabled) VALUES ('tech', true) ON CONFLICT DO NOTHING;

ALTER TABLE public.error_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.health_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS error_logs_read ON public.error_logs;
CREATE POLICY error_logs_read ON public.error_logs FOR SELECT TO authenticated USING (public.crm_role() = 'super_admin');
DROP POLICY IF EXISTS error_logs_resolve ON public.error_logs;
CREATE POLICY error_logs_resolve ON public.error_logs FOR UPDATE TO authenticated
  USING (public.crm_role() = 'super_admin') WITH CHECK (public.crm_role() = 'super_admin');
DROP POLICY IF EXISTS health_checks_read ON public.health_checks;
CREATE POLICY health_checks_read ON public.health_checks FOR SELECT TO authenticated USING (public.crm_role() = 'super_admin');
DROP POLICY IF EXISTS agent_tasks_admin ON public.agent_tasks;
CREATE POLICY agent_tasks_admin ON public.agent_tasks FOR ALL TO authenticated
  USING (public.crm_role() = 'super_admin') WITH CHECK (public.crm_role() = 'super_admin');

-- Only the status of a log row may be changed from the browser.
CREATE OR REPLACE FUNCTION public.error_logs_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') AND
     (to_jsonb(NEW) - 'status') IS DISTINCT FROM (to_jsonb(OLD) - 'status') THEN
    RAISE EXCEPTION 'Only the status of an error can be changed';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS error_logs_guard ON public.error_logs;
CREATE TRIGGER error_logs_guard BEFORE UPDATE ON public.error_logs
  FOR EACH ROW EXECUTE FUNCTION public.error_logs_guard();

COMMIT;
