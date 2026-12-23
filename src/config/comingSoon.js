// Online payments are paused while we move to a new payment provider (client, 23 Dec 2026).
// Set PAYMENTS_LIVE to true once the new gateway is connected.
export const PAYMENTS_LIVE = false;

export const COMING_SOON_EVENT = 'certify:payments-coming-soon';

// Opens the "Coming soon" popup (components/ComingSoonModal.jsx) from any buy / pay button.
export function openComingSoon(product = '') {
  window.dispatchEvent(new CustomEvent(COMING_SOON_EVENT, { detail: { product } }));
}
