import type { AccountType, PaymentMethod, TransactionType } from './types';

const DEBIT_PATTERN =
  /\b(debited|spent|paid|sent|withdrawn|charged|deducted|purchase(?:d)?|debited by|debit of|debit by|dr\.?)\b/i;

const CREDIT_PATTERN =
  /\b(credited|received|deposited|refund(?:ed)?|cashback|reversed|credit of|cr\.?)\b/i;

export function roundAmount(value: number): number {
  return Math.round(value * 100) / 100;
}

export function parseNumericAmount(raw: string): number | null {
  const cleaned = raw.replace(/,/g, '').trim();
  const num = Number.parseFloat(cleaned);
  if (!Number.isFinite(num) || num <= 0) {
    return null;
  }
  return roundAmount(num);
}

/**
 * Strips balance / credit limit suffixes before searching for the primary transaction amount
 * so "Avl Bal Rs 34,210" is never mistaken for the spend amount.
 */
export function stripBalanceSegment(body: string): string {
  return body.replace(
    /\b(?:avl\.?\s*(?:bal(?:ance)?|limit|lmt)|available\s*(?:bal(?:ance)?|limit)|total\s*bal(?:ance)?|bal(?:ance)?\s*[:\-])\s*(?:rs\.?|inr|₹)?\s*[\d,]+(?:\.\d{1,2})?/gi,
    ' '
  );
}

export function extractPrimaryAmount(body: string): number | null {
  const sanitized = stripBalanceSegment(body);
  const currencyMatch = sanitized.match(
    /(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/i
  );
  if (currencyMatch?.[1]) {
    return parseNumericAmount(currencyMatch[1]);
  }

  // Handle formats like "debited by 180.0" without explicit currency prefix
  const bareMatch = sanitized.match(
    /\b(?:debited|credited|spent|paid|sent|withdrawn)\s+(?:by|for|of)?\s*([\d,]+(?:\.\d{1,2})?)\b/i
  );
  if (bareMatch?.[1]) {
    return parseNumericAmount(bareMatch[1]);
  }
  return null;
}

export function extractBalance(body: string): number | undefined {
  const match = body.match(
    /\b(?:avl\.?\s*(?:bal(?:ance)?|limit|lmt)|available\s*(?:bal(?:ance)?|limit)|bal(?:ance)?)\s*[:\-]?\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i
  );
  if (!match?.[1]) {
    return undefined;
  }
  return parseNumericAmount(match[1]) ?? undefined;
}

export function extractAccountLast4(body: string): string | undefined {
  const patterns = [
    /(?:a\/c|acct|account|ac)\s*(?:no\.?|number)?\s*(?:ending\s*(?:with|in)?\s*)?[*xX#]{1,6}(\d{4})\b/i,
    /(?:card)\s*(?:no\.?|ending\s*(?:with|in)?\s*)?[*xX#]{0,6}(\d{4})\b/i,
    /(?:ending|xx|\*\*)[-\s]?(\d{4})\b/i,
    /[*xX]{2,}(\d{4})\b/,
  ];

  for (const re of patterns) {
    const match = body.match(re);
    if (match?.[1]) {
      return match[1];
    }
  }
  return undefined;
}

export function extractReferenceId(body: string): string | undefined {
  const patterns = [
    /\b(?:upi\s*(?:ref(?:\s*no)?|id)?|utr|ref(?:\s*no)?|txn\s*(?:id|ref)|imps\s*ref|rrn)\s*[:#\-/]?\s*([A-Za-z0-9]{6,24})\b/i,
    /\bUPI\/(?:P2[AM]\/)?(\d{9,18})\b/i,
    /\bUPI[:\-]\s*(\d{9,18})\b/i,
    /\bRef\s+(\d{8,18})\b/i,
  ];

  for (const re of patterns) {
    const match = body.match(re);
    if (match?.[1]) {
      return match[1].trim();
    }
  }
  return undefined;
}

export function detectPaymentMethod(body: string, packageName?: string): PaymentMethod {
  const lower = body.toLowerCase();
  if (
    lower.includes('upi') ||
    lower.includes('vpa') ||
    /@[a-z]{2,}/i.test(body) ||
    packageName === 'com.google.android.apps.nbu.paisa.user' ||
    packageName === 'com.phonepe.app' ||
    packageName === 'net.one97.paytm'
  ) {
    return 'UPI';
  }
  if (/\b(atm|cash withdrawal)\b/i.test(body)) {
    return 'ATM';
  }
  if (/\b(credit card|debit card|card\s*(?:no|ending|xx|\*\*|\d{4})|pos)\b/i.test(body)) {
    return 'Card';
  }
  if (/\b(neft|imps|rtgs|netbanking|net banking)\b/i.test(body)) {
    return 'NetBanking';
  }
  if (/\b(wallet|fastag|amazon pay balance|paytm wallet)\b/i.test(body)) {
    return 'Wallet';
  }
  return 'Unknown';
}

export function detectAccountType(body: string, method: PaymentMethod): AccountType {
  if (/\bcredit\s*card\b/i.test(body) || /\bavl\s*limit\b/i.test(body)) {
    return 'credit_card';
  }
  if (method === 'Wallet' || /\bwallet\b/i.test(body)) {
    return 'wallet';
  }
  return 'bank';
}

export function detectTransactionType(body: string): TransactionType | null {
  const debitMatch = body.match(DEBIT_PATTERN);
  const creditMatch = body.match(CREDIT_PATTERN);

  if (debitMatch && !creditMatch) {
    return 'debit';
  }
  if (creditMatch && !debitMatch) {
    return 'credit';
  }
  if (debitMatch && creditMatch) {
    // Handle phrases like "Acct XX123 debited ...; SWIGGY credited."
    const debitIdx = debitMatch.index ?? Number.MAX_SAFE_INTEGER;
    const creditIdx = creditMatch.index ?? Number.MAX_SAFE_INTEGER;
    return debitIdx <= creditIdx ? 'debit' : 'credit';
  }
  return null;
}

const KNOWN_VPA_SUFFIXES = /@(?:ok[a-z]+|ybl|ibl|axl|paytm|ptyes|ptaxis|hdfcbank|icici|sbi|kotak|apl|upi|slice|airtel)\b/i;

const PRESERVED_ACRONYMS = new Set([
  'SBI',
  'KFC',
  'ACT',
  'ATM',
  'UPI',
  'PVR',
  'HP',
  'BP',
  'IRCTC',
  'BESCOM',
  'HPCL',
  'BPCL',
  'IOCL',
  'BSNL',
  'HDFC',
  'ICICI',
  'CRED',
  'BHIM',
]);

export function cleanMerchantName(raw: string): string {
  let cleaned = raw
    .replace(KNOWN_VPA_SUFFIXES, '')
    .replace(/^(?:vpa|to|at|towards|from|info[:\s-]*|upi\/\w+\/\d+\/)/i, '')
    .replace(/\b(?:on\s+\d{1,2}[-/]\w{2,3}[-/]\d{2,4}.*|ref(?:\s*no)?.*|upi.*|avl\s*(?:bal|limit).*|not\s+you.*|call\s+1800.*)/gi, '')
    .replace(/[()[\];:.,]+$/g, '')
    .replace(/^[-/\s._]+|[-/\s._]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) {
    return 'Unknown Merchant';
  }

  // Convert VPA handle separators like "swiggy.india" or "blue_tokai" into spaced words
  if (/^[a-z0-9._-]+$/i.test(cleaned) && (cleaned.includes('.') || cleaned.includes('_') || cleaned.includes('-'))) {
    cleaned = cleaned.replace(/[._-]+/g, ' ').trim();
  }

  // Title-case shouting uppercase strings or bare lowercase handles while preserving known acronyms
  if (cleaned === cleaned.toUpperCase() || cleaned === cleaned.toLowerCase()) {
    cleaned = cleaned
      .split(' ')
      .filter(Boolean)
      .map((word) => {
        const upper = word.toUpperCase();
        if (PRESERVED_ACRONYMS.has(upper)) {
          return upper;
        }
        return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
      })
      .join(' ');
  }

  return cleaned.slice(0, 48);
}

export function extractGenericMerchant(body: string, type: TransactionType): string {
  const patterns =
    type === 'debit'
      ? [
          /\b(?:at|to|towards|trf to|paid to|sent to|for)\s+(?:vpa\s+)?([A-Za-z0-9@._&'\- ]{2,42}?)(?=\s+(?:on|via|ref|upi|avl|not|if|from|using|with)\b|[.;,\n]|$)/i,
          /;\s*([A-Za-z0-9@._&'\- ]{2,36}?)\s+credited\b/i,
          /\bUPI\/(?:P2[AM]\/)?\d+\/([A-Za-z0-9._&'\- ]{2,36})/i,
        ]
      : [
          /\b(?:refund(?:ed)?\s+(?:from|by)|from|by)\s+([A-Za-z0-9@._&'\- ]{2,42}?)(?=\s+(?:on|via|ref|upi|avl|to|credited|deposited|reversed|into|in)\b|[.;,\n]|$)/i,
          /\b(salary|payroll|dividend|interest|cashback|refund)\b/i,
        ];

  for (const re of patterns) {
    const match = body.match(re);
    if (match?.[1]) {
      const candidate = cleanMerchantName(match[1]);
      if (
        candidate !== 'Unknown Merchant' &&
        !/^(?:your|account|a\/c|card|bank|rs|inr|\d+)$/i.test(candidate)
      ) {
        return candidate;
      }
    }
  }

  return type === 'credit' ? 'Bank Credit' : 'UPI / Card Payment';
}
