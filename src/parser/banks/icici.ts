import { createDeclarativeBankParser } from './base';

export const iciciParser = createDeclarativeBankParser({
  id: 'icici',
  bankName: 'ICICI Bank',
  senderPatterns: [/icicib/i, /icici/i],
  packagePatterns: ['com.csam.icici.bank.imobile'],
  bodyKeywords: [/\bicici\s*bank\b/i],
  rules: [
    {
      // "ICICI Bank Acct XX4312 debited for Rs 599.00 on 26-Nov-26; NETFLIX INDIA credited. UPI:432112233445."
      pattern:
        /ICICI\s+Bank\s+Acct\s+[*xX]*(\d{4})\s+debited\s+for\s+(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+on\s+[^;]+;\s*([^.;\n]+?)\s+credited/i,
      type: 'debit',
      last4Group: 1,
      amountGroup: 2,
      merchantGroup: 3,
    },
    {
      // "INR 1,299.00 spent using ICICI Bank Card XX9012 on 24-Nov-26 on AMAZON PAY."
      pattern:
        /(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+spent\s+(?:using|on)\s+ICICI\s+Bank\s+Card\s+[*xX]*(\d{4})\s+on\s+\S+\s+(?:at|on)\s+(.+?)(?=\s*\.\s*Avl|\s+Avl|\s*$)/i,
      type: 'debit',
      paymentMethod: 'Card',
      amountGroup: 1,
      last4Group: 2,
      merchantGroup: 3,
    },
    {
      // "ICICI Bank Account XX4312 is credited with Rs 4,500.00 on 22-Nov-26"
      pattern:
        /ICICI\s+Bank\s+(?:Acct|Account)\s+[*xX]*(\d{4})\s+(?:is\s+)?credited\s+(?:with|for)\s+(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)/i,
      type: 'credit',
      last4Group: 1,
      amountGroup: 2,
    },
  ],
});
