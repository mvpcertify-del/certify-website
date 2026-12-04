// Referral programme campaign: top banner and pop-up (client, 5 Dec 2026).
// The wording only repeats terms the site already publishes (stakeholder.referral): referred clients get 10% off their first
// purchase; the affiliate earns commission on net sales once the client has paid. No rate is quoted here.
// To pause the whole campaign set REF_PROMO_ENABLED to false.
export const REF_PROMO_ENABLED = true;
export const REF_DISCOUNT = 10;

export const REF_JOIN_PATH = '/signup?type=referral';
export const REF_INFO_PATH = '/register/referral';

// Pop-up: waits a moment, then at most once in REF_POPUP_SNOOZE_DAYS per browser. Banner: hidden for a while once closed.
export const REF_POPUP_DELAY_MS = 8000;
export const REF_POPUP_SNOOZE_DAYS = 7;
export const REF_BANNER_SNOOZE_DAYS = 3;
export const REF_POPUP_KEY = 'certifycx-ref-popup';
export const REF_BANNER_KEY = 'certifycx-ref-banner';

// No campaign on forms and payment, nor on the programme's own page.
export const REF_SKIP = ['/login', '/signup', '/forgot-password', '/reset-password', '/auth', '/checkout', '/start-checkout', '/register'];
