import { createDeclarativeBankParser } from './base';

export const kotakParser = createDeclarativeBankParser({
  id: 'kotak',
  bankName: 'Kotak Bank',
  senderPatterns: [/kotakb/i, /kotakd/i, /kotak/i],
  packagePatterns: ['com.msf.kbank.mobile'],
  bodyKeywords: [/\bkotak(?:\s+mahindra)?\s*(?:bank|811|credit\s*card)\b/i],
  rules: [
    {
      // "Payment of INR 1573.84 is credited to your Kotak Bank Credit Card x4160 on 22-NOV-2026"
      pattern:
        /(?:payment|repayment)\s+of\s+(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+(?:is\s+)?credited\s+(?:to|towards)\s+your\s+Kotak\s+(?:Bank\s+)?Credit\s*Card\s+[*xX]*(\d{4})/i,
      type: 'credit',
      paymentMethod: 'Card',
      accountType: 'credit_card',
      merchant: 'Kotak Credit Card',
      amountGroup: 1,
      last4Group: 2,
    },
    {
      // "Hello Customer, XXXXXX7517 has been debited with Rs.39.45 for the overdue payment on your Kotak Credit Card."
      pattern:
        /[*xX]*(\d{4})\s+has\s+been\s+debited\s+(?:with|for)\s+(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+for\s+(?:the\s+)?overdue\s+payment\s+on\s+your\s+Kotak\s+Credit\s*Card/i,
      type: 'debit',
      paymentMethod: 'Card',
      merchant: 'Kotak Credit Card',
      last4Group: 1,
      amountGroup: 2,
    },
    {
      // "INR 2 from ZOMATO LTD refunded to your Kotak Credit Card x4160"
      pattern:
        /(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+from\s+(.+?)\s+refunded\s+to\s+your\s+Kotak\s+(?:Credit\s+)?Card\s+[*xX]*(\d{4})/i,
      type: 'credit',
      paymentMethod: 'Card',
      accountType: 'credit_card',
      amountGroup: 1,
      merchantGroup: 2,
      last4Group: 3,
    },
    {
      // "Received Rs.1.00 from BROKENTUSK TECHNOLOG in your Kotak811 a/c XX7517"
      pattern:
        /Received\s+(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+from\s+(.+?)\s+in\s+your\s+Kotak\d*\s+(?:a\/c|AC)\s+[*xX]*(\d{4})/i,
      type: 'credit',
      paymentMethod: 'UPI',
      amountGroup: 1,
      merchantGroup: 2,
      last4Group: 3,
    },
    {
      // "Sent Rs.649.00 from Kotak Bank AC X3490 to blinkit@kotak via UPI" and Kotak811 "Sent Rs.4300.00 from XX7517 to Aadarsh kumar on 11-Oct-26"
      pattern:
        /Sent\s+(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+from\s+(?:Kotak\s+Bank\s+(?:AC|A\/c)\s*)?[*xX]*(\d{4})\s+to\s+(.+?)(?=\s+(?:via|on)\s+|\s*\.|$)/i,
      type: 'debit',
      paymentMethod: 'UPI',
      amountGroup: 1,
      last4Group: 2,
      merchantGroup: 3,
    },
    {
      // "Rs.1,499.00 spent via Kotak Credit Card XX2204 at MYNTRA on 25-Nov-26" & "INR 1499 spent on Kotak Credit Card x4160 on 23-11-26 at UPI-K-..."
      pattern:
        /(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+spent\s+(?:via|on)\s+Kotak\s+(?:Credit\s+)?Card\s+[*xX]*(\d{4})\s+(?:on\s+\S+\s+)?at\s+(.+?)(?=\s*\.\s*Avl|\s+Avl|\s+on\s+\d|\s+Not\s+you|$)/i,
      type: 'debit',
      paymentMethod: 'Card',
      accountType: 'credit_card',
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
