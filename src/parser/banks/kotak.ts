import { createDeclarativeBankParser } from './base';

export const kotakParser = createDeclarativeBankParser({
  id: 'kotak',
  bankName: 'Kotak Bank',
  senderPatterns: [/kotakb/i, /kotak/i],
  packagePatterns: ['com.msf.kbank.mobile'],
  bodyKeywords: [/\bkotak(?:\s+mahindra)?\s*bank\b/i],
  rules: [
    {
      // "Sent Rs.649.00 from Kotak Bank AC X3490 to blinkit@kotak via UPI. Ref 432133445566."
      pattern:
        /Sent\s+(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+from\s+Kotak\s+Bank\s+AC\s+[*xX]*(\d{4})\s+to\s+(.+?)(?=\s+via\s+|\s+on\s+|\s*\.|$)/i,
      type: 'debit',
      paymentMethod: 'UPI',
      amountGroup: 1,
      last4Group: 2,
      merchantGroup: 3,
    },
    {
      // "Rs.1,499.00 spent via Kotak Credit Card XX2204 at MYNTRA on 25-Nov-26"
      pattern:
        /(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+spent\s+(?:via|on)\s+Kotak\s+(?:Credit\s+)?Card\s+[*xX]*(\d{4})\s+at\s+(.+?)(?=\s+on\s+\d|\s+Avl|$)/i,
      type: 'debit',
      paymentMethod: 'Card',
      amountGroup: 1,
      last4Group: 2,
      merchantGroup: 3,
    },
    {
      pattern:
        /(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+credited\s+to\s+(?:your\s+)?Kotak\s+Bank\s+(?:AC|A\/c)\s+[*xX]*(\d{4})/i,
      type: 'credit',
      amountGroup: 1,
      last4Group: 2,
    },
  ],
});
