// -------------------------------------------------------
// Certify.cx — Payment Methods
//
// The payment methods offered at checkout. One is processed online through
// Whop (card); the other is offline/manual (bank transfer) where the buyer
// pays out-of-band and an admin verifies receipt before the certification
// proceeds and the buyer is granted dashboard access.
//
//   online  → api/checkout.js creates a priced Whop variant and redirects to
//             its hosted purchase_url.
//   offline → no online checkout; the order is persisted with
//             payment_status='awaiting_verification' and the buyer is shown
//             the instructions below. Dashboard access (the magic-link email)
//             is issued only once an admin confirms the payment.
//
// Labels/descriptions are i18n keys resolved with t() in the UI — the raw
// account details (IBAN, cash office) are NOT translated.
//
// Cash removed from checkout entirely (client, 17 Sep: "Remove Cash payment
// option for all Products Standards") — this list is the single source both
// the checkout UI and api/checkout.js's server-side validation read from
// (PAYMENT_METHOD_IDS below, checked at every new-order submission), so
// dropping the entry here removes it everywhere a buyer could choose it,
// for every standard, in one place. CASH_DETAILS stays below (not deleted):
// existing orders already placed with payment_method='cash' still need it to
// render correctly in the admin billing views, and api/checkout.js's
// separate DB-constraint whitelist (PAYMENT_METHOD_VALUES, for editing an
// EXISTING order) deliberately still accepts 'cash' for that reason — only
// the ability to choose it as a NEW order goes away.
// Card payment (processed by Whop) is OFF since 28 Dec 2026: the Whop account was deleted (client). While it is
// off, the card option is not offered and api/checkout.js rejects it (it validates against this list). Turn it
// back on only after a new card gateway is connected.
export const CARD_PAYMENTS_ENABLED = false;

const CARD_METHOD = {
  id: 'card',
  type: 'online',
  icon: 'CreditCard',
  labelKey: 'payment.methodCard',
  descKey: 'payment.methodCardDesc',
};

export const PAYMENT_METHODS = [
  ...(CARD_PAYMENTS_ENABLED ? [CARD_METHOD] : []),
  {
    id: 'bank_transfer',
    type: 'offline',
    icon: 'Landmark',
    labelKey: 'payment.methodBankTransfer',
    descKey: 'payment.methodBankTransferDesc',
  },
  // 12-month subscription (client, 12 Dec 2026): pay the same total in 12 equal
  // monthly instalments, all standards, with no credit or debit card. Conditions
  // apply and it is subject to Certify.cx management approval, so it is an
  // offline order: it is recorded as awaiting_verification (= awaiting
  // approval) and no bank details or card page are shown.
  {
    id: 'subscription_12m',
    type: 'offline',
    icon: 'CalendarClock',
    labelKey: 'payment.methodSubscription',
    descKey: 'payment.methodSubscriptionDesc',
  },
];

// The method pre-selected at checkout: the first one offered (bank transfer while card is off).
export const DEFAULT_PAYMENT_METHOD = PAYMENT_METHODS[0].id;

// Number of monthly instalments in the subscription option.
export const SUBSCRIPTION_MONTHS = 12;

export function isSubscriptionMethod(id) {
  return id === 'subscription_12m';
}

// Canonical list of accepted method ids — used by api/checkout.js to reject
// anything unrecognized before it reaches the DB or Whop.
export const PAYMENT_METHOD_IDS = PAYMENT_METHODS.map(m => m.id);

export const ONLINE_METHOD_IDS = PAYMENT_METHODS.filter(m => m.type === 'online').map(m => m.id);
export const OFFLINE_METHOD_IDS = PAYMENT_METHODS.filter(m => m.type === 'offline').map(m => m.id);

export function getPaymentMethod(id) {
  return PAYMENT_METHODS.find(m => m.id === id) || null;
}

export function isOfflineMethod(id) {
  return OFFLINE_METHOD_IDS.includes(id);
}

// -------------------------------------------------------
// Offline payment details shown to the buyer.
//
// Real account (client, 28 Dec 2026, from a handwritten note): Certify International OPC Private Limited, India,
// State Bank of India (the bank is read from the IFSC prefix SBIN). Account number, IFSC and MICR are shown to
// buyers. The CIF, TAN and PAN on the same note are internal and are NOT shown.
// The note has no SWIFT/BIC: buyers outside India are told to email support for it (see the transfer note).
// -------------------------------------------------------
export const BANK_TRANSFER_DETAILS = {
  beneficiary: 'Certify International OPC Private Limited',
  bankName: 'State Bank of India',
  accountNumber: '00000045656216034',
  ifsc: 'SBIN0000489',
  micr: '400002094',
  address: 'Shop No 2, Classic CHSL, Shams Masjid Road, Naya Nagar, Mira Road East, Mumbai, 401107, India',
  currency: 'USD',
};

export const CASH_DETAILS = {
  payee: 'Certify CX FZ-LLC',                 // TODO: confirm payee name
  contact: 'support@certify.cx',              // TODO: cash-payment coordinator contact
  note: 'Our team will contact you to arrange cash collection.',
};
