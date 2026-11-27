import { createDeclarativeBankParser } from './base';

export const axisParser = createDeclarativeBankParser({
  id: 'axis',
  bankName: 'Axis Bank',
  senderPatterns: [/axisbk/i, /axisbn/i, /axis/i],
  packagePatterns: ['com.axis.mobile'],
  bodyKeywords: [/\baxis\s*bank\b/i],
  rules: [
    {
      // "Spent INR 760.00 Axis Bank Card no. XX6612 25-11-26 19:42:10 BLUE TOKAI Avl Limit: INR 1,42,000"
      pattern:
        /Spent\s+(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+Axis\s+Bank\s+Card\s+(?:no\.?\s*)?[*xX]*(\d{4})\s+\d{2}[-/]\d{2}[-/]\d{2,4}(?:\s+\d{2}:\d{2}:\d{2})?\s+(.+?)(?=\s+Avl\s+Limit|\s+Not\s+you|$)/i,
      type: 'debit',
      paymentMethod: 'Card',
      amountGroup: 1,
      last4Group: 2,
      merchantGroup: 3,
    },
    {
      // "INR 320.00 debited from A/c no. XX7789 on 26-11-26 via UPI/P2M/432199887766/RAPIDO"
      pattern:
        /(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+debited\s+from\s+A\/c\s+(?:no\.?\s*)?[*xX]*(\d{4}).*?UPI\/(?:P2[AM]\/)?(\d+)\/([A-Za-z0-9._\- ]+)/i,
      type: 'debit',
      paymentMethod: 'UPI',
      amountGroup: 1,
      last4Group: 2,
      refGroup: 3,
      merchantGroup: 4,
    },
    {
      // "INR 15,000.00 credited to A/c no. XX7789"
      pattern:
        /(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+credited\s+to\s+A\/c\s+(?:no\.?\s*)?[*xX]*(\d{4})/i,
      type: 'credit',
      amountGroup: 1,
      last4Group: 2,
    },
  ],
});
