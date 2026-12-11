-- =====================================================
-- Phase 61 — 12-month subscription payment option
--
-- Client request (12 Dec 2026): "12 Months payment subscription basis for all
-- standards. No credit/debit card required. Conditions apply. Based on
-- Certify.cx management approval."
--
-- The new option is recorded on applications.payment_method as
-- 'subscription_12m'. Its payment_status starts as 'awaiting_verification',
-- which for this method means "awaiting management approval".
--
-- Only the CHECK constraint changes. Idempotent: safe to run more than once.
-- Run in the Supabase SQL editor BEFORE the checkout change goes live,
-- otherwise a subscription request would be rejected by the old constraint.
-- =====================================================
DO $$
BEGIN
  ALTER TABLE public.applications DROP CONSTRAINT IF EXISTS applications_payment_method_check;
  ALTER TABLE public.applications
    ADD CONSTRAINT applications_payment_method_check
    CHECK (payment_method IS NULL OR payment_method IN
      ('card', 'cash', 'bank_transfer', 'paypal', 'moneygram', 'subscription_12m'));
END $$;
