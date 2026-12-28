-- Phase 71: automatic ID code for every party (client, 28 Dec: "the system should create codes for all
-- parties automatically: Suppliers, Clients, Auditors, CBs, Affiliates").
--
--   Clients      CL-00001      Auditors   AU-00001      Affiliates  AF-00001
--   Certification Bodies  CB-00001      Suppliers (Operations SRM providers)  SU-00001
--
-- Rules: a code is given the moment the record is created, nobody types it, it never changes and it is
-- never reused. Existing records are numbered once, oldest first. A Certification Body user shares the
-- code of the Certification Body company they belong to. Safe to run more than once.

-- 1. One sequence per kind of party (numbers are never reused, gaps are fine).
CREATE SEQUENCE IF NOT EXISTS public.party_code_cl_seq;
CREATE SEQUENCE IF NOT EXISTS public.party_code_au_seq;
CREATE SEQUENCE IF NOT EXISTS public.party_code_af_seq;
CREATE SEQUENCE IF NOT EXISTS public.party_code_cb_seq;
CREATE SEQUENCE IF NOT EXISTS public.party_code_su_seq;

CREATE OR REPLACE FUNCTION public.next_party_code(prefix text)
RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  RETURN upper(prefix) || '-' || lpad(nextval(format('public.party_code_%s_seq', lower(prefix))::regclass)::text, 5, '0');
END $$;

-- 2. The columns.
ALTER TABLE public.profiles            ADD COLUMN IF NOT EXISTS party_code text;
ALTER TABLE public.certification_bodies ADD COLUMN IF NOT EXISTS party_code text;
ALTER TABLE public.crm_providers       ADD COLUMN IF NOT EXISTS party_code text;

CREATE UNIQUE INDEX IF NOT EXISTS certification_bodies_party_code_key ON public.certification_bodies (party_code) WHERE party_code IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS crm_providers_party_code_key        ON public.crm_providers (party_code)        WHERE party_code IS NOT NULL;

-- 3. Which kind of party is a profile? (admins and other stakeholders do not get a party code.)
CREATE OR REPLACE FUNCTION public.profile_party_prefix(p_role text, p_stakeholder text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN p_role = 'auditor'                                  THEN 'AU'
    WHEN p_role = 'certification_body'                       THEN 'CB'
    WHEN p_role = 'referral' OR p_stakeholder = 'referral'   THEN 'AF'
    WHEN p_role = 'client'   AND coalesce(p_stakeholder, 'client') = 'client' THEN 'CL'
    ELSE NULL
  END
$$;

-- 4. Triggers. The code is generated here, never taken from what the caller sent, and once set it cannot change.
CREATE OR REPLACE FUNCTION public.profiles_assign_party_code()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE pfx text; body_code text;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.party_code IS NOT NULL THEN
    NEW.party_code := OLD.party_code;
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN NEW.party_code := NULL; END IF;
  pfx := public.profile_party_prefix(NEW.role, NEW.stakeholder_type);
  IF pfx IS NULL THEN RETURN NEW; END IF;
  IF pfx = 'CB' AND NEW.cb_id IS NOT NULL THEN
    SELECT party_code INTO body_code FROM public.certification_bodies WHERE id = NEW.cb_id;
  END IF;
  NEW.party_code := coalesce(body_code, public.next_party_code(pfx));
  RETURN NEW;
END $$;

-- A Certification Body user shares the company's code, so this one is not unique across profiles.
-- (Users of the same company show the same CB code; the company row itself keeps it unique.)
DROP INDEX IF EXISTS public.profiles_party_code_key;
CREATE UNIQUE INDEX IF NOT EXISTS profiles_party_code_key ON public.profiles (party_code)
  WHERE party_code IS NOT NULL AND party_code NOT LIKE 'CB-%';

DROP TRIGGER IF EXISTS profiles_party_code ON public.profiles;
CREATE TRIGGER profiles_party_code BEFORE INSERT OR UPDATE OF role, stakeholder_type, cb_id, party_code ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_assign_party_code();

CREATE OR REPLACE FUNCTION public.table_assign_party_code()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.party_code IS NOT NULL THEN NEW.party_code := OLD.party_code; RETURN NEW; END IF;
  NEW.party_code := public.next_party_code(TG_ARGV[0]);
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS certification_bodies_party_code ON public.certification_bodies;
CREATE TRIGGER certification_bodies_party_code BEFORE INSERT OR UPDATE OF party_code ON public.certification_bodies
  FOR EACH ROW EXECUTE FUNCTION public.table_assign_party_code('CB');

DROP TRIGGER IF EXISTS crm_providers_party_code ON public.crm_providers;
CREATE TRIGGER crm_providers_party_code BEFORE INSERT OR UPDATE OF party_code ON public.crm_providers
  FOR EACH ROW EXECUTE FUNCTION public.table_assign_party_code('SU');

-- 5. Number what already exists, oldest first (the triggers fill the code in on this no-op update).
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM public.certification_bodies WHERE party_code IS NULL ORDER BY created_at, id LOOP
    UPDATE public.certification_bodies SET party_code = NULL WHERE id = r.id;
  END LOOP;
  FOR r IN SELECT id FROM public.crm_providers WHERE party_code IS NULL ORDER BY created_at, id LOOP
    UPDATE public.crm_providers SET party_code = NULL WHERE id = r.id;
  END LOOP;
  FOR r IN SELECT id FROM public.profiles WHERE party_code IS NULL ORDER BY created_at, id LOOP
    UPDATE public.profiles SET role = role WHERE id = r.id;
  END LOOP;
END $$;
