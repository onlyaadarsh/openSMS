import { createDeclarativeBankParser } from './base';

function parseIciciInfoMerchant(rawInfo: string): string {
  const trimmed = rawInfo.trim();
  const cmsPayrollMatch = trimmed.match(/^CMS\*\s*CMS\d+\*(.+)$/i);
  if (cmsPayrollMatch?.[1]) {
    return cmsPayrollMatch[1].trim();
  }
  if (/CMS\*\s*CC\s+ICICI\s+PLCC/i.test(trimmed)) {
    return 'ICICI PLCC Loan';
  }
  const neftMatch = trimmed.match(/^NEFT-[A-Z0-9]+-(.+)$/i);
  if (neftMatch?.[1]) {
    return neftMatch[1].trim();
  }
  return trimmed;
}

export const iciciParser = createDeclarativeBankParser({
  id: 'icici',
  bankName: 'ICICI Bank',
  senderPatterns: [/icicit?/i, /icicib/i, /icici/i],
  packagePatterns: ['com.csam.icici.bank.imobile'],
  bodyKeywords: [/\bicici\s*bank\b/i],
  rules: [
    {
      // "Payment of Rs 744.00 has been received on your ICICI Bank Credit Card XX5007 through Bharat Bill Payment System"
      pattern:
        /(?:payment|repayment)\s+of\s+(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+has\s+been\s+received\s+(?:on|towards|for)\s+your\s+ICICI\s+Bank\s+Credit\s*Card\s+[*xX]*(\d{4})/i,
      type: 'credit',
      paymentMethod: 'Card',
      accountType: 'credit_card',
      merchant: 'ICICI Credit Card',
      amountGroup: 1,
      last4Group: 2,
    },
    {
      // "ICICI Bank Acct XX410 debited with Rs 1,000.00 on 02-Nov-26 & Acct XX369 credited.IMPS:630609613736."
      pattern:
        /ICICI\s+Bank\s+(?:Acct|Account|Acc)\s+[*xX]*(\d{3,4})\s+debited\s+(?:with|for)\s+(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+on\s+[^&\n]+&\s*(?:Acct|Account|A\/c)\s+[*xX]*(\d{3,4})\s+credited/i,
      type: 'debit',
      paymentMethod: 'NetBanking',
      last4Group: 1,
      amountGroup: 2,
      formatMerchant: (m) => `Acct XX${m[3]}`,
    },
    {
      // "ICICI Bank Acc XX410 debited Rs. 400.00 on 06-Nov-26 NFS*CASH WDL*."
      pattern:
        /ICICI\s+Bank\s+(?:Acct|Account|Acc)\s+[*xX]*(\d{3,4})\s+debited\s+(?:for\s+)?(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+on\s+\S+\s+NFS\*?CASH\s*WDL/i,
      type: 'debit',
      paymentMethod: 'ATM',
      last4Group: 1,
      amountGroup: 2,
      merchant: 'ATM Cash Withdrawal',
    },
    {
      // "ICICI Bank Credit Card XX6011 debited for INR 40.00 on 22-Sep-26 for UPI-663117045453-HARI."
      pattern:
        /ICICI\s+Bank\s+Credit\s+Card\s+[*xX]*(\d{3,4})\s+debited\s+for\s+(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+on\s+\S+\s+(?:for|at)\s+UPI-(\d+)-([A-Za-z0-9._&'\- ]+?)(?=\s*\.\s*(?:To dispute|Avl|Avbl|$)|$)/i,
      type: 'debit',
      paymentMethod: 'UPI',
      accountType: 'credit_card',
      last4Group: 1,
      amountGroup: 2,
      refGroup: 3,
      merchantGroup: 4,
    },
    {
      // "ICICI Bank Acct XX4312 debited for Rs 599.00 on 26-Nov-26; NETFLIX INDIA credited. UPI:432112233445."
      pattern:
        /ICICI\s+Bank\s+(?:Acct|Account|Acc)\s+[*xX]*(\d{3,4})\s+debited\s+(?:for|with)\s+(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+on\s+[^;]+;\s*([^.;\n]+?)\s+credited/i,
      type: 'debit',
      last4Group: 1,
      amountGroup: 2,
      merchantGroup: 3,
    },
    {
      // "Rs 11,907.00 spent on ICICI Bank Card XX5007 on 11-Oct-26 at FLIPKART INTERN. Avl Lmt: ..."
      pattern:
        /(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+spent\s+(?:using|on)\s+ICICI\s+Bank\s+(?:Credit\s+)?Card\s+[*xX]*(\d{3,4})\s+on\s+\S+\s+(?:at|on)\s+(.+?)(?=\s*\.\s*(?:Avl|Avbl|To\s+dispute)|$)/i,
      type: 'debit',
      paymentMethod: 'Card',
      amountGroup: 1,
      last4Group: 2,
      merchantGroup: 3,
    },
    {
      // "Dear Customer, Acct XX410 is credited with Rs 100.00 on 22-Nov-26 from PRABHAKAR SINGH. UPI:669269732868"
      pattern:
        /(?:ICICI\s+Bank\s+)?(?:Acct|Account)\s+[*xX]*(\d{3,4})\s+(?:is\s+)?credited\s+(?:with|for)\s+(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+on\s+\S+\s+from\s+([^.\n]+?)(?=\s*\.\s*UPI|\s+UPI:|$)/i,
      type: 'credit',
      last4Group: 1,
      amountGroup: 2,
      merchantGroup: 3,
    },
    {
      // "ICICI Bank Account XX410 credited:Rs. 79,733.00 on 31-Jul-26. Info CMS* CMS5794989315*M2P SOLUT."
      pattern:
        /ICICI\s+Bank\s+(?:Acct|Account)\s+[*xX]*(\d{3,4})\s+credited\s*[:\s]*(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+on\s+\S+\.\s*Info\s+([^.\n]+?)(?=\.\s*(?:Avl|Available|Avb)|$)/i,
      type: 'credit',
      last4Group: 1,
      amountGroup: 2,
      formatMerchant: (m) => parseIciciInfoMerchant(m[3]),
    },
    {
      // "ICICI Bank Account XX4312 is credited with Rs 4,500.00 on 22-Nov-26"
      pattern:
        /ICICI\s+Bank\s+(?:Acct|Account)\s+[*xX]*(\d{3,4})\s+(?:is\s+)?credited\s+(?:with|for)\s+(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)/i,
      type: 'credit',
      last4Group: 1,
      amountGroup: 2,
    },
  ],
});
