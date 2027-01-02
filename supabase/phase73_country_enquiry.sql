-- Phase 73: enquiries from certify.cx/ae and certify.cx/sa (client, 2 Jan: "I will also need certify.cx/ae and
-- certify.cx/sa", same type of page as certify.cx/india). These countries have no licensed partner yet, so the
-- enquiry goes straight to Certify.cx as a CRM lead. A country that later gets an active partner uses the
-- partner form instead (phase63/64). Safe to run more than once.
CREATE OR REPLACE FUNCTION public.country_page_enquiry(p_country text, p_company text, p_contact text, p_email text, p_phone text, p_standard text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_country NOT IN ('United Arab Emirates', 'Saudi Arabia') THEN
    RAISE EXCEPTION 'This page is not available';
  END IF;
  IF coalesce(p_email, '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' OR length(p_email) > 200 THEN
    RAISE EXCEPTION 'Please enter a valid email address';
  END IF;
  IF coalesce(btrim(p_contact), '') = '' OR coalesce(btrim(p_company), '') = '' THEN
    RAISE EXCEPTION 'Please enter your name and company';
  END IF;
  INSERT INTO crm_leads (name, company, email, phone, country, standards, source, notes)
  VALUES (left(btrim(p_contact), 120), left(btrim(p_company), 160), lower(btrim(p_email)), left(p_phone, 40), p_country,
          left(p_standard, 80), 'Country page: ' || p_country, 'Enquiry from the ' || p_country || ' page on certify.cx')
  ON CONFLICT DO NOTHING;   -- the same email twice is kept once
END $$;
REVOKE ALL ON FUNCTION public.country_page_enquiry(text, text, text, text, text, text) FROM public;
GRANT EXECUTE ON FUNCTION public.country_page_enquiry(text, text, text, text, text, text) TO anon, authenticated;
