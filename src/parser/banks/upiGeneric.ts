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
  [/indusb/i, 'IndusInd Bank'],
  [/yesbnk|yesbank/i, 'Yes Bank'],
  [/idfcfb|idfc/i, 'IDFC First Bank'],
  [/fedbnk|federal/i, 'Federal Bank'],
  [/slice/i, 'Slice'],
  [/onecrd|onecard/i, 'OneCard'],
  [/cred/i, 'CRED'],
  [/amzpay|amazon/i, 'Amazon Pay'],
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

    // Handle concise UPI app notifications: "Paid ₹340 to Swiggy" / "You paid ₹120.00 to Metro Rail"
    let merchant = extractGenericMerchant(msg.body, type);
    const upiAppMatch = msg.body.match(
      /(?:you\s+)?(?:paid|sent)\s+(?:₹|rs\.?|inr)\s*[\d,]+(?:\.\d{1,2})?\s+to\s+(.+?)(?=\s+(?:via|using|from|ref)\b|[.\n]|$)/i
    );
    if (upiAppMatch?.[1]) {
      merchant = cleanMerchantName(upiAppMatch[1]);
    } else {
      const receivedMatch = msg.body.match(
        /(?:received|got)\s+(?:₹|rs\.?|inr)\s*[\d,]+(?:\.\d{1,2})?\s+from\s+(.+?)(?=\s+(?:via|into|in)\b|[.\n]|$)/i
      );
      if (receivedMatch?.[1]) {
        merchant = cleanMerchantName(receivedMatch[1]);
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
      accountType: detectAccountType(msg.body, paymentMethod),
      balance: extractBalance(msg.body),
      referenceId: extractReferenceId(msg.body),
      timestamp: msg.receivedAt,
      confidence: msg.packageName && PACKAGE_TO_BANK[msg.packageName] ? 0.9 : 0.78,
      matchedBankId: 'upi-generic',
    };
  },
};
