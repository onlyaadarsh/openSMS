import { createDeclarativeBankParser } from './base';

export const hdfcParser = createDeclarativeBankParser({
  id: 'hdfc',
  bankName: 'HDFC Bank',
  senderPatterns: [/hdfcbk/i, /hdfc/i],
  packagePatterns: ['com.snapwork.hdfc', 'com.hdfc.payzapp'],
  bodyKeywords: [/\bhdfc\s*bank\b/i],
  rules: [
    {
      // "Spent Rs.450 On HDFC Bank Card 8821 At SWIGGY on 2026-11-25"
      pattern:
        /Spent\s+(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+On\s+HDFC\s+Bank\s+Card\s+[*xX]*(\d{4})\s+At\s+(.+?)(?=\s+on\s+\d{2,4}|\s+Not\s+You|$)/i,
      type: 'debit',
      paymentMethod: 'Card',
      amountGroup: 1,
      last4Group: 2,
      merchantGroup: 3,
    },
    {
      // "Amt Sent Rs.240.00 From HDFC Bank A/C *1234 To ZOMATO On 26-11-26 Ref 432100991122"
      pattern:
        /Sent\s+(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+From\s+HDFC\s+Bank\s+A\/C\s+[*xX]*(\d{4})\s+To\s+(.+?)(?=\s+On\s+\d{1,2}[-/]|\s+Ref\b|$)/i,
      type: 'debit',
      paymentMethod: 'UPI',
      amountGroup: 1,
      last4Group: 2,
      merchantGroup: 3,
    },
    {
      // "Rs.1,850.00 debited from a/c **1234 on 25-11-26 to VPA uber@okaxis (UPI Ref No 432188776655)"
      pattern:
        /(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+debited\s+from\s+(?:a\/c|acct|account)\s+[*xX]*(\d{4}).*?\bto\s+(?:VPA\s+)?([A-Za-z0-9@._\- ]+?)(?=\s*\(|\s+on\s+|\s+UPI|\s+Ref|$)/i,
      type: 'debit',
      amountGroup: 1,
      last4Group: 2,
      merchantGroup: 3,
    },
    {
      // "INR 85,000.00 credited to HDFC Bank A/c **1234 ... Info: SALARY"
      pattern:
        /(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+credited\s+to\s+(?:HDFC\s+Bank\s+)?(?:a\/c|acct|account)\s+[*xX]*(\d{4})/i,
      type: 'credit',
      amountGroup: 1,
      last4Group: 2,
    },
  ],
});
