-- =====================================================
-- Phase 64 — Partner country pages, leads, sales and commission (14 Dec 2026)
--
-- Boss: partners sell in their own country, collect the client's payment, keep
-- 30% commission and transfer the net to Certify.cx within 7 days.
-- Needs phase59 and phase63. Idempotent.
-- =====================================================
BEGIN;

ALTER TABLE public.licensed_partners
  ADD COLUMN IF NOT EXISTS commission_percent numeric(5,2) NOT NULL DEFAULT 30
  CHECK (commission_percent >= 0 AND commission_percent <= 100);

CREATE TABLE IF NOT EXISTS public.partner_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES public.licensed_partners(id),
  company_name text NOT NULL CHECK (length(btrim(company_name)) BETWEEN 1 AND 160),
  contact_name text, email text, phone text, standard text,
  source text NOT NULL DEFAULT 'partner',
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','won','lost')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.partner_sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES public.licensed_partners(id),
  company_name text NOT NULL CHECK (length(btrim(company_name)) BETWEEN 1 AND 160),
  client_email text NOT NULL,
  standard text NOT NULL,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  paid_on date NOT NULL DEFAULT current_date CHECK (paid_on <= current_date + 1),
  commission_percent numeric(5,2),
  commission numeric(12,2),
  net_due numeric(12,2),
  due_on date,
  status text NOT NULL DEFAULT 'due' CHECK (status IN ('due','transferred','confirmed','cancelled')),
  transfer_reference text,
  transferred_at timestamptz,
  confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- The signed-in account's active partner records (none for anyone else).
CREATE OR REPLACE FUNCTION public.my_partner_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT lp.id FROM licensed_partners lp JOIN profiles me ON lower(me.email) = lower(lp.account_email)
  WHERE me.id = auth.uid() AND lp.status = 'active' AND coalesce(me.is_active, true);
$$;

ALTER TABLE public.partner_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_sales ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS partner_leads_access ON public.partner_leads;
CREATE POLICY partner_leads_access ON public.partner_leads FOR ALL TO authenticated
  USING (public.crm_role() = 'super_admin' OR partner_id IN (SELECT public.my_partner_ids()))
  WITH CHECK (public.crm_role() = 'super_admin' OR partner_id IN (SELECT public.my_partner_ids()));

DROP POLICY IF EXISTS partner_sales_read ON public.partner_sales;
CREATE POLICY partner_sales_read ON public.partner_sales FOR SELECT TO authenticated
  USING (public.crm_role() = 'super_admin' OR partner_id IN (SELECT public.my_partner_ids()));
DROP POLICY IF EXISTS partner_sales_add ON public.partner_sales;
CREATE POLICY partner_sales_add ON public.partner_sales FOR INSERT TO authenticated
  WITH CHECK (public.crm_role() = 'super_admin' OR partner_id IN (SELECT public.my_partner_ids()));
DROP POLICY IF EXISTS partner_sales_change ON public.partner_sales;
CREATE POLICY partner_sales_change ON public.partner_sales FOR UPDATE TO authenticated
  USING (public.crm_role() = 'super_admin' OR partner_id IN (SELECT public.my_partner_ids()))
  WITH CHECK (public.crm_role() = 'super_admin' OR partner_id IN (SELECT public.my_partner_ids()));

-- The money is calculated here, never taken from the browser. A partner may only
-- report a sale and mark its net amount as transferred; Certify confirms receipt.
CREATE OR REPLACE FUNCTION public.partner_sales_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE admin boolean := coalesce(public.crm_role(), '') = 'super_admin';
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT commission_percent INTO NEW.commission_percent FROM licensed_partners WHERE id = NEW.partner_id;
    NEW.commission := round(NEW.amount * NEW.commission_percent / 100, 2);
    NEW.net_due := NEW.amount - NEW.commission;
    NEW.due_on := NEW.paid_on + 7;
    NEW.status := 'due';
    NEW.transferred_at := NULL; NEW.confirmed_at := NULL; NEW.created_at := now();
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - 'status' - 'transfer_reference' - 'transferred_at' - 'confirmed_at')
     IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'transfer_reference' - 'transferred_at' - 'confirmed_at') THEN
    RAISE EXCEPTION 'A recorded sale cannot be edited. Ask Certify.cx to cancel it and record it again.';
  END IF;
  IF NOT admin THEN
    IF NOT (OLD.status = 'due' AND NEW.status = 'transferred') THEN
      RAISE EXCEPTION 'You can only mark a due amount as transferred';
    END IF;
    NEW.confirmed_at := OLD.confirmed_at;
  END IF;
  IF NEW.status = 'transferred' AND OLD.status <> 'transferred' THEN NEW.transferred_at := now(); END IF;
  IF NEW.status = 'confirmed' AND OLD.status <> 'confirmed' THEN NEW.confirmed_at := now(); END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS partner_sales_guard ON public.partner_sales;
CREATE TRIGGER partner_sales_guard BEFORE INSERT OR UPDATE ON public.partner_sales
  FOR EACH ROW EXECUTE FUNCTION public.partner_sales_guard();

-- Public country page, e.g. certify.cx/india: which partners serve it.
CREATE OR REPLACE FUNCTION public.partner_page(p_slug text)
RETURNS TABLE (id uuid, company_name text, country text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT lp.id, lp.company_name, lp.country FROM licensed_partners lp
  WHERE lp.status = 'active' AND replace(lower(btrim(lp.country)), ' ', '-') = lower(p_slug)
  ORDER BY lp.activated_at;
$$;

-- An enquiry from a country page becomes that partner's lead.
CREATE OR REPLACE FUNCTION public.partner_enquiry(p_partner uuid, p_company text, p_contact text, p_email text, p_phone text, p_standard text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM licensed_partners WHERE id = p_partner AND status = 'active') THEN
    RAISE EXCEPTION 'This partner page is not available';
  END IF;
  IF coalesce(p_email, '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' OR length(p_email) > 200 THEN
    RAISE EXCEPTION 'Please enter a valid email address';
  END IF;
  -- The same address twice within an hour is kept once.
  IF EXISTS (SELECT 1 FROM partner_leads WHERE partner_id = p_partner AND lower(email) = lower(p_email) AND created_at > now() - interval '1 hour') THEN
    RETURN;
  END IF;
  INSERT INTO partner_leads (partner_id, company_name, contact_name, email, phone, standard, source)
  VALUES (p_partner, left(btrim(p_company), 160), left(p_contact, 120), lower(p_email), left(p_phone, 40), left(p_standard, 80), 'country page');
END $$;

REVOKE ALL ON FUNCTION public.my_partner_ids() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.my_partner_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.partner_page(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.partner_enquiry(uuid, text, text, text, text, text) TO anon, authenticated;

COMMIT;
