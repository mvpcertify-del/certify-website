// Payments are open again (client, 28 Dec 2026): buyers pay by BANK TRANSFER and upload their payment screenshot
// (see config/paymentMethods.js). The Whop account was deleted, so card payment stays off until a new card
// gateway is connected; MICRO's monthly plans are card-only (Whop) and follow CARD_PAYMENTS_LIVE.
export const PAYMENTS_LIVE = true;
export const CARD_PAYMENTS_LIVE = false;

export const COMING_SOON_EVENT = 'certify:payments-coming-soon';

// Opens the "Coming soon" popup (components/ComingSoonModal.jsx) from any buy / pay button.
export function openComingSoon(product = '') {
  window.dispatchEvent(new CustomEvent(COMING_SOON_EVENT, { detail: { product } }));
}
