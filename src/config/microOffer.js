// The MICRO "What's your budget?" offer ends on 21.12.2026 (client, 21 Dec 2026: "expire today, gone from tomorrow").
// Everything that shows the offer asks microOfferActive(), so the banner, the form and the footer links disappear by
// themselves after the last day, with no new deploy. The server (api/_microOffer.js) enforces the same date.
export const MICRO_OFFER_END = '2026-12-21';
export const MICRO_OFFER_END_DISPLAY = '21.12.2026';

// The last day counts until midnight Lebanon time (UTC+2 in winter).
const END_MS = Date.parse(`${MICRO_OFFER_END}T23:59:59+02:00`);

export function microOfferActive(now = Date.now()) {
  return now <= END_MS;
}
