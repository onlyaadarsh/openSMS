import { createDeclarativeBankParser } from './base';

export const sbiParser = createDeclarativeBankParser({
  id: 'sbi',
  bankName: 'SBI',
  senderPatterns: [/sbiinb/i, /sbipsg/i, /sbicrd/i, /sbiupi/i, /atmsbi/i, /sbi/i],
  packagePatterns: ['com.sbi.lotusintouch', 'com.sbi.SBIFreedomPlus'],
  bodyKeywords: [/\bsbi\b/i, /\bstate\s+bank\s+of\s+india\b/i],
  rules: [
    {
      // "Dear UPI user A/C X5678 debited by 180.0 on date 26Nov26 trf to CHAI POINT Refno 432155667788"
      pattern:
        /A\/C\s+[*xX]*(\d{4})\s+debited\s+by\s+(?:Rs\.?|INR|₹)?\s*([\d,]+(?:\.\d{1,2})?)\s+on\s+(?:date\s+)?\S+\s+trf\s+to\s+(.+?)(?=\s+Ref|\s+If\s+not|$)/i,
      type: 'debit',
      paymentMethod: 'UPI',
      last4Group: 1,
      amountGroup: 2,
      merchantGroup: 3,
    },
    {
      // "Rs.420.00 spent on SBI Credit Card ending 3311 at BLINKIT on 25/11/26"
      pattern:
        /(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+spent\s+on\s+SBI\s+(?:Credit\s+)?Card\s+(?:ending\s+)?[*xX]*(\d{4})\s+at\s+(.+?)(?=\s+on\s+\d|\s+Trxn|$)/i,
      type: 'debit',
      paymentMethod: 'Card',
      amountGroup: 1,
      last4Group: 2,
      merchantGroup: 3,
    },
    {
      // "Your A/C X5678 has a debit by transfer of Rs 2,500.00 on 25/11/26"
      pattern:
        /A\/C\s+[*xX]*(\d{4})\s+has\s+a\s+debit(?:\s+by\s+\w+)?\s+of\s+(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)/i,
      type: 'debit',
      last4Group: 1,
      amountGroup: 2,
    },
    {
      // "Your A/C X5678 is credited by Rs.1,200.00 on 20/11/26"
      pattern:
        /A\/C\s+[*xX]*(\d{4})\s+(?:is\s+)?credited\s+(?:by|with)\s+(?:Rs\.?|INR|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i,
      type: 'credit',
      last4Group: 1,
      amountGroup: 2,
    },
  ],
});
