import { BANK_TRANSFER_DETAILS as B, CASH_DETAILS } from '../../config/paymentMethods';

// The bank / cash detail rows shown to the buyer, in one place so the checkout popup, the order-received
// screen and the logged-in payment page can never show different numbers.
export function offlineRows(method, t) {
  if (method === 'bank_transfer') {
    return [
      { label: t('payment.bankBeneficiary'), value: B.beneficiary },
      { label: t('payment.bankName'), value: B.bankName },
      { label: t('payment.bankAccountNumber', 'Account number'), value: B.accountNumber, copy: true },
      { label: t('payment.bankIfsc', 'IFSC code'), value: B.ifsc, copy: true },
      { label: t('payment.bankMicr', 'MICR code'), value: B.micr, copy: true },
      { label: t('payment.bankAddress', 'Beneficiary address'), value: B.address },
    ];
  }
  return [
    { label: t('checkout.cashPayee'), value: CASH_DETAILS.payee },
    { label: t('checkout.cashContact'), value: CASH_DETAILS.contact, copy: true },
  ];
}
