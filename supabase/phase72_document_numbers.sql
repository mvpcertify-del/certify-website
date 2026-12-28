-- Phase 72: automatic document numbers for every transaction / voucher (client, 29 Dec: "activate auto
-- numbers for all transactions and vouchers, along with the code of the document: Quotation, Sales Invoice,
-- Purchase Invoice, Receipt Voucher (Bank, Card), Payment Voucher, Journal Entry, etc.").
--
--   Code   Document                       Example
--   QT     Quotation                      QT-2026-00001
--   SI     Sales Invoice                  (existing invoices keep CCX/INV/2026/0001)
--   PI     Purchase Invoice               PI-2026-00001
--   RVB    Receipt Voucher, bank          RVB-2026-00001
--   RVC    Receipt Voucher, credit/debit card   RVC-2026-00001
--   RVH    Receipt Voucher, cash          RVH-2026-00001
--   RVO    Receipt Voucher, other method  RVO-2026-00001
--   PV     Payment Voucher                PV-2026-00001
--   JE     Journal Entry                  (existing journals keep JE-2026-00001)
--   CN/DN  Credit Note / Debit Note       CN-2026-00001
--
-- One counter per document type and year, handed out atomically: two people saving at the same moment can
-- never get the same number. A number is never reused and never edited. Safe to run more than once.

CREATE TABLE IF NOT EXISTS public.doc_number_counters (
  doc_type text NOT NULL,
  year     int  NOT NULL,
  last_no  int  NOT NULL DEFAULT 0,
  PRIMARY KEY (doc_type, year)
);
ALTER TABLE public.doc_number_counters ENABLE ROW LEVEL SECURITY;  -- no policies: only the service role / functions touch it

CREATE OR REPLACE FUNCTION public.next_doc_number(p_type text, p_date date DEFAULT current_date)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t text := upper(p_type); y int := extract(year FROM p_date)::int; n int;
BEGIN
  IF t NOT IN ('QT','SI','PI','RVB','RVC','RVH','RVO','PV','JE','CN','DN') THEN
    RAISE EXCEPTION 'Unknown document type %', p_type;
  END IF;
  INSERT INTO public.doc_number_counters AS c (doc_type, year, last_no) VALUES (t, y, 1)
    ON CONFLICT (doc_type, year) DO UPDATE SET last_no = c.last_no + 1
    RETURNING c.last_no INTO n;
  RETURN t || '-' || y || '-' || lpad(n::text, 5, '0');
END $$;
REVOKE ALL ON FUNCTION public.next_doc_number(text, date) FROM PUBLIC, anon, authenticated;

-- Which receipt voucher code does a payment method get?
CREATE OR REPLACE FUNCTION public.receipt_voucher_type(p_method text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN lower(coalesce(p_method, '')) ~ '(card|credit|debit|visa|master|whop|stripe)' THEN 'RVC'
    WHEN lower(coalesce(p_method, '')) ~ '(bank|transfer|wire|swift|neft|imps|rtgs|cheque|check)' THEN 'RVB'
    WHEN lower(coalesce(p_method, '')) ~ 'cash' THEN 'RVH'
    ELSE 'RVO'
  END
$$;

-- Payment vouchers for contractor payouts get their number the moment the payment is created.
ALTER TABLE public.contractor_payments ADD COLUMN IF NOT EXISTS voucher_number text;
CREATE UNIQUE INDEX IF NOT EXISTS contractor_payments_voucher_number_key ON public.contractor_payments (voucher_number) WHERE voucher_number IS NOT NULL;

CREATE OR REPLACE FUNCTION public.contractor_payments_assign_voucher()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.voucher_number IS NOT NULL THEN NEW.voucher_number := OLD.voucher_number; RETURN NEW; END IF;
  NEW.voucher_number := public.next_doc_number('PV', coalesce(NEW.created_at::date, current_date));
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS contractor_payments_voucher ON public.contractor_payments;
CREATE TRIGGER contractor_payments_voucher BEFORE INSERT OR UPDATE OF voucher_number ON public.contractor_payments
  FOR EACH ROW EXECUTE FUNCTION public.contractor_payments_assign_voucher();

-- Number the payouts that already exist, oldest first.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM public.contractor_payments WHERE voucher_number IS NULL ORDER BY created_at, id LOOP
    UPDATE public.contractor_payments SET voucher_number = NULL WHERE id = r.id;
  END LOOP;
END $$;

-- One register of every numbered document, for the Finance "Document Register" page.
-- security_invoker: whoever reads it only sees what their own access to the underlying tables allows.
CREATE OR REPLACE VIEW public.document_register WITH (security_invoker = true) AS
  SELECT 'Sales Invoice'::text AS doc_type, 'SI'::text AS code, i.id::text AS id, i.invoice_number AS doc_number,
         i.issue_date AS doc_date, i.bill_to_name AS party, i.currency, i.total AS amount, i.status
    FROM public.invoices i
  UNION ALL
  SELECT 'Receipt Voucher - ' || CASE public.receipt_voucher_type(r.payment_method)
           WHEN 'RVC' THEN 'Card' WHEN 'RVB' THEN 'Bank' WHEN 'RVH' THEN 'Cash' ELSE 'Other' END,
         public.receipt_voucher_type(r.payment_method), r.id::text, r.receipt_number,
         r.payment_date, r.customer_name, r.currency, r.amount, 'issued'
    FROM public.payment_receipts r
  UNION ALL
  SELECT 'Payment Voucher', 'PV', p.id::text, p.voucher_number, p.created_at::date, p.description, p.currency, p.amount, p.status
    FROM public.contractor_payments p WHERE p.voucher_number IS NOT NULL
  UNION ALL
  SELECT 'Journal Entry', 'JE', j.id::text, j.reference, j.entry_date, j.description, j.currency,
         (SELECT coalesce(sum(l.debit), 0) FROM public.fin_journal_lines l WHERE l.entry_id = j.id), j.status
    FROM public.fin_journal_entries j;
GRANT SELECT ON public.document_register TO authenticated;
