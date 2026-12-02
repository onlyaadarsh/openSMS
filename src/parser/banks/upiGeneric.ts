import type { BankParser, ParsedTransaction, RawInputMessage } from '../types';
import {
  cleanMerchantName,
  detectAccountType,
  detectPaymentMethod,
  detectTransactionType,
  extractAccountLast4,
  extractBalance,
  extractGenericMerchant,
  extractPrimaryAmount,
  extractReferenceId,
  getFallbackMerchant,
} from '../utils';

const PACKAGE_TO_BANK: Record<string, string> = {
  'com.google.android.apps.nbu.paisa.user': 'Google Pay',
  'com.phonepe.app': 'PhonePe',
  'net.one97.paytm': 'Paytm',
  'com.dreamplug.androidapp': 'CRED',
  'in.org.npci.upiapp': 'BHIM',
  'in.amazon.mShop.android.shopping': 'Amazon Pay',
};

const KNOWN_SENDER_BANKS: Array<[RegExp, string]> = [
  [/gpay|googlepay/i, 'Google Pay'],
  [/phonepe/i, 'PhonePe'],
  [/paytm/i, 'Paytm'],
  [/slcbnk|\bslice\b/i, 'Slice'],
  [/cubsss|\b-cub\b/i, 'CUB'],
  [/pnbsms|\b-pnb\b/i, 'PNB'],
  [/indusb/i, 'IndusInd Bank'],
  [/yesbnk|yesbank/i, 'Yes Bank'],
  [/idfcfb|idfc/i, 'IDFC First Bank'],
  [/fedbnk|federal/i, 'Federal Bank'],
  [/onecrd|onecard/i, 'OneCard'],
  [/credwl|cred/i, 'CRED'],
  [/axiope|\b-axio\b/i, 'Axio'],
  [/lenden/i, 'LenDenClub'],
  [/untbnk|unity\s+bank/i, 'Unity Bank'],
  [/bgbsms|\bbgb:/i, 'BGB Bank'],
  [/amzpay|apay\s+wallet|amazon\s*pay/i, 'Amazon Pay'],
];

function resolveBankName(msg: RawInputMessage): string {
  if (msg.packageName && PACKAGE_TO_BANK[msg.packageName]) {
    return PACKAGE_TO_BANK[msg.packageName];
  }
  for (const [re, label] of KNOWN_SENDER_BANKS) {
    if (re.test(msg.sender) || re.test(msg.body)) {
      return label;
    }
  }
  const cleanSender = msg.sender.replace(/^[A-Z]{2}-/, '').trim();
  return cleanSender || 'Bank / UPI';
}

function extractSpecializedCreditCardReceiptMerchant(body: string, bankName: string): string | null {
  if (/\brepayment\b.*\bslice\s+credit\s*card\b/i.test(body)) {
    return 'Slice Credit Card';
  }
  if (/\b(?:thank\s+you\s+for\s+(?:your\s+)?payment|payment\s+of)\b.*\bfirst\s+classic\s+credit\s*card\b/i.test(body)) {
    return 'IDFC Credit Card';
  }
  if (/\bpayment\b.*\blevelup\s*cc\b/i.test(body)) {
    return 'CUB Credit Card';
  }
  if (/\b(?:payment|repayment)\b.*\bcredit\s*card\b/i.test(body)) {
    return `${bankName === 'Bank / UPI' ? '' : `${bankName} `}Credit Card`.trim();
  }
  return null;
}

export const upiGenericParser: BankParser = {
  id: 'upi-generic',
  bankName: 'UPI / Generic Bank',
  senderPatterns: [/.*/],
  packagePatterns: Object.keys(PACKAGE_TO_BANK),
  parse(msg: RawInputMessage): ParsedTransaction | null {
    const amount = extractPrimaryAmount(msg.body);
    const type = detectTransactionType(msg.body);
    if (!amount || !type) {
      return null;
    }

    const paymentMethod = detectPaymentMethod(msg.body, msg.packageName);
    const bankName = resolveBankName(msg);

    let merchant = extractGenericMerchant(msg.body, type);
    const ccReceiptMerchant = extractSpecializedCreditCardReceiptMerchant(msg.body, bankName);

    if (ccReceiptMerchant) {
      merchant = ccReceiptMerchant;
    } else if (/\bupdate\s+from\s+cred\s+wallet\b/i.test(msg.body)) {
      merchant = type === 'credit' ? 'CRED Wallet' : getFallbackMerchant();
    } else if (/\blendenclub\b/i.test(msg.body) && type === 'credit') {
      merchant = 'LenDenClub';
    } else {
      // Handle concise UPI app notifications: "Paid ₹340 to Swiggy" / "You paid ₹120.00 to Metro Rail"
      const upiAppMatch = msg.body.match(
        /(?:you\s+)?(?:paid|sent)\s+(?:₹|rs\.?|inr)\s*[\d,]+(?:\.\d{1,2})?\s+to\s+(.+?)(?=\s*\(|\s+(?:via|thru|through|using|from|ref)\b|[.\n]|$)/i
      );
      if (upiAppMatch?.[1]) {
        merchant = cleanMerchantName(upiAppMatch[1]);
      } else {
        const receivedMatch = msg.body.match(
          /(?:received|got)\s+(?:₹|rs\.?|inr)\s*[\d,]+(?:\.\d{1,2})?\s+from\s+(.+?)(?=\s*\(|\s+(?:via|into|in|on)\b|[.\n]|$)/i
        );
        if (receivedMatch?.[1]) {
          merchant = cleanMerchantName(receivedMatch[1]);
        }
      }
    }

    return {
      amount,
      currency: 'INR',
      type,
      merchant,
      paymentMethod,
      bankName,
      accountLast4: extractAccountLast4(msg.body),
      accountType: ccReceiptMerchant ? 'credit_card' : detectAccountType(msg.body, paymentMethod),
      balance: extractBalance(msg.body),
      referenceId: extractReferenceId(msg.body),
      timestamp: msg.receivedAt,
      confidence: msg.packageName && PACKAGE_TO_BANK[msg.packageName] ? 0.9 : 0.78,
      matchedBankId: 'upi-generic',
    };
  },
};
