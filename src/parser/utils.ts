import type { AccountType, PaymentMethod, TransactionType } from './types';
import { appConfig } from '../config';
import { PARSER_CONFIG } from '../config/parser/parser.config';

export const FALLBACK_MERCHANT = PARSER_CONFIG.fallbackMerchantName;

export function getFallbackMerchant(): string {
  return appConfig.parser.fallbackMerchantName;
}

const PAYLATER_DEBIT_PATTERN =
  /\b(?:availing|availed|using|used)\s+(?:pay\s*later|bnpl|credit\s*line)\s+credit\b/i;

const DEBIT_PATTERN =
  /\b(debited|spent|paid|sent|withdrawn|charged|deducted|purchase(?:d)?|debited by|debit of|debit by|dr\.?)\b/i;

const CREDIT_PATTERN =
  /\b(credited|received|deposited|refund(?:ed)?|cashback|reversed|credit of|cr\.?|repayment\s+of\s+(?:₹|rs\.?|inr)\s*[\d,.]+\s+received)\b/i;

const CREDIT_CARD_REPAYMENT_RECEIPT_PATTERN =
  /\b(?:(?:thank\s+you\s+for\s+(?:your\s+)?payment|payment\s+of|repayment\s+of|we\s+have\s+received\s+(?:a\s+)?payment)\s+(?:of\s+)?(?:₹|rs\.?|inr)\s*[\d,.]+.*?\b(?:credit\s*card|levelup\s*cc|\bcc\b)|(?:payment|repayment)\b[^.\n]{0,60}\b(?:credited|received)\s+(?:to|for|towards|on)\s+(?:your\s+)?[a-z0-9 ]*?(?:credit\s*card|card\s+account))\b/i;

const INVALID_MERCHANT_PATTERN =
  /(?:dispute|sms\s*(?:block|cclost|ccblock|blkcc)|any\s+quer(?:y|ies)|or\s+support|original\s+source\s+account|first\s+24\s+hours|not\s+(?:you|done\s+by\s+you)|if\s+not\s+you|helpline|report\s+(?:at|misuse)|forward\s+this|fwd\s+this|call\s+1800|call\s+0\d{2,4}|\bblock\s+\d{4}\b|^your\s+lpg$)/i;

const AMOUNT_TOKEN_MERCHANT_PATTERN = /^(?:rs\.?|inr|₹|usd|sgd|eur|gbp)\s*[\d,.]*$/i;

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
 * so "Avl Bal Rs 34,210" or "Available Limit: INR 99000" is never mistaken for spend/credit.
 */
export function stripBalanceSegment(body: string): string {
  return body
    .replace(
      /\b(?:avl\.?|avbl\.?|avb\.?|aval\.?|available|updated|new|total|remaining)\s+(?:[a-z]+\s+){0,2}?(?:bal(?:ance)?|limit|lmt)\s*(?:is|[:\-])?\s*(?:rs\.?|inr|₹)?\.?\s*[\d,]+(?:\.\d{1,2})?(?:\s*cr)?/gi,
      ' '
    )
    .replace(
      /\bbal(?:ance)?\s*(?:is|[:\-]|\b)\s*(?:rs\.?|inr|₹)\.?\s*[\d,]+(?:\.\d{1,2})?(?:\s*cr)?/gi,
      ' '
    );
}

/**
 * Strips trailing security disclaimers, helpline footers, and EMI promos so phrases like
 * "for dispute or SMS BLOCK 410" or "For any queries or support" never pollute merchant names.
 */
export function stripTransactionBoilerplate(body: string): string {
  const sanitized = stripBalanceSegment(body);
  return sanitized
    .replace(
      /(?:\b(?:not\s+(?:you|done\s+by\s+you)|if\s+not\s+(?:you|u|done\s+by\s+you)|trxn\.?\s*not\s+done\s+by\s+you)\b[\s\S]*$|\bfor\s+any\s+queries[\s\S]*$|\bfor\s+(?:help|dispute)\b[\s\S]*$|\bto\s+(?:dispute|report|block|convert)\b[\s\S]*$|\bcall\s+(?:\+?[\d\-\s]{6,}|1800\d+)[\s\S]*$|\bsms\s+(?:block|cclost|ccblock|blkcc)\b[\s\S]*$|\bfwd\s+this\s+sms\b[\s\S]*$|\bopted\s+for\s+emi\b[\s\S]*$)/gi,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractPrimaryAmount(body: string): number | null {
  const sanitized = stripBalanceSegment(body);
  const currencyMatch = sanitized.match(/(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/i);
  if (currencyMatch?.[1]) {
    return parseNumericAmount(currencyMatch[1]);
  }

  // Handle formats like "debited by 180.0" without explicit currency prefix (avoid matching USD/SGD etc.)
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
    /\b(?:(?:avl\.?|avbl\.?|avb\.?|aval\.?|available|updated|new|total|remaining)\s+(?:[a-z]+\s+){0,2}?(?:bal(?:ance)?|limit|lmt)|bal(?:ance)?)\s*(?:is|[:\-])?\s*(?:rs\.?|inr|₹)?\.?\s*([\d,]+(?:\.\d{1,2})?)/i
  );
  if (!match?.[1]) {
    return undefined;
  }
  return parseNumericAmount(match[1]) ?? undefined;
}

export function extractAccountLast4(body: string): string | undefined {
  const patterns = [
    /(?:a\/c|acct|account|ac)\s*(?:no\.?|number)?\s*(?:ending\s*(?:with|in)?\s*)?[*xX#]{1,10}(\d{4})\b/i,
    /(?:credit\s*card|card|\bcc\b)\s*(?:no\.?|number)?\s*(?:ending\s*(?:with|in)?\s*)?[*xX#]{0,10}(\d{4})\b/i,
    /(?:ending|xx|\*\*|x)[-\s]?(\d{4})\b/i,
    /[*xX]{2,}(\d{4})\b/,
    /(?:a\/c|acct|account|ac)\s*(?:no\.?|number)?\s*[*xX]{2,}(\d{3})\b/i,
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
    /\b(?:upi\s*(?:ref(?:\s*no)?|id)?|utr|rrn|reference\s*(?:number|no|id)?|ref(?:\s*no)?|txn\s*(?:id|ref)|imps\s*ref)\s*(?:is|[:#\-/])?\s*([A-Za-z0-9]{6,24})\b/i,
    /\bUPI-K-(\d{9,18})-[A-Za-z0-9]+\b/i,
    /\bUPI-(\d{9,18})-[A-Za-z0-9]+\b/i,
    /\bUPI\/(?:P2[AM]\/)?(\d{9,18})\b/i,
    /\bUPI[:\-]\s*(\d{9,18})\b/i,
    /\b(?:IMPS|NEFT)[:\-]\s*([A-Za-z0-9]{8,24})\b/i,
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
  if (/\b(atm|cash\s*withdrawal|nfs\*?cash\s*wdl|cash\s*wdl)\b/i.test(body)) {
    return 'ATM';
  }
  if (/\b(credit\s*card|debit\s*card|levelup\s*cc|card\s*(?:no|ending|xx|\*\*|x?\d{4})|pos)\b/i.test(body)) {
    return 'Card';
  }
  if (/\b(neft|imps|rtgs|netbanking|net\s*banking|ach\*|cms\*)\b/i.test(body)) {
    return 'NetBanking';
  }
  if (/\b(wallet|fastag|amazon\s*pay\s*balance|apay\s*wallet|paytm\s*wallet|cred\s*wallet)\b/i.test(body)) {
    return 'Wallet';
  }
  return 'Unknown';
}

export function detectAccountType(body: string, method: PaymentMethod): AccountType {
  if (
    /\bcredit\s*card\b/i.test(body) ||
    /\blevelup\s*cc\b/i.test(body) ||
    /\b(?:avl|avbl|available)\s*(?:credit\s*)?(?:limit|lmt)\b/i.test(body)
  ) {
    return 'credit_card';
  }
  if (method === 'Wallet' || /\bwallet\b/i.test(body)) {
    return 'wallet';
  }
  return 'bank';
}

export function isCreditCardRepaymentReceipt(body: string): boolean {
  return CREDIT_CARD_REPAYMENT_RECEIPT_PATTERN.test(body);
}

export function detectTransactionType(body: string): TransactionType | null {
  if (PAYLATER_DEBIT_PATTERN.test(body)) {
    return 'debit';
  }
  if (CREDIT_CARD_REPAYMENT_RECEIPT_PATTERN.test(body)) {
    return 'credit';
  }

  const sanitized = stripTransactionBoilerplate(body);
  const debitMatch = sanitized.match(DEBIT_PATTERN);
  const creditMatch = sanitized.match(CREDIT_PATTERN);

  if (debitMatch && !creditMatch) {
    return 'debit';
  }
  if (creditMatch && !debitMatch) {
    return 'credit';
  }
  if (debitMatch && creditMatch) {
    const debitIdx = debitMatch.index ?? Number.MAX_SAFE_INTEGER;
    const creditIdx = creditMatch.index ?? Number.MAX_SAFE_INTEGER;
    return debitIdx <= creditIdx ? 'debit' : 'credit';
  }
  return null;
}

const KNOWN_VPA_SUFFIXES =
  /@(?:ok[a-z]+|ybl|ibl|axl|paytm|ptyes|ptaxis|hdfcbank|icici|sbi|kotak|apl|upi|slice|airtel)\b/i;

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
  'AWS',
  'UTS',
  'CUB',
  'IDFC',
  'M2P',
]);

export function cleanMerchantName(raw: string): string {
  let trimmedRaw = raw.trim();

  // Extract merchant token from structured UPI-K-123456-MERCHANT or UPI-123456-MERCHANT descriptors
  const kotakUpiMatch = trimmedRaw.match(/^UPI-K-\d+-([A-Za-z0-9._&-]+)$/i);
  if (kotakUpiMatch?.[1]) {
    if (kotakUpiMatch[1].length <= 3) {
      return getFallbackMerchant();
    }
    trimmedRaw = kotakUpiMatch[1];
  } else {
    const iciciUpiMatch = trimmedRaw.match(/^UPI-\d+-([A-Za-z0-9._&-]+)$/i);
    if (iciciUpiMatch?.[1]) {
      trimmedRaw = iciciUpiMatch[1];
    }
  }

  let cleaned = trimmedRaw
    .replace(KNOWN_VPA_SUFFIXES, '')
    .replace(/^(?:vpa|to|at|towards|trf\s+to|from|by|for|info[:\s-]*|upi\/\w+\/\d+\/)/i, '')
    .replace(
      /\b(?:on\s+\d{1,2}[-/\s]\w{2,9}[-/\s]\d{2,4}.*|thru\s+upi.*|through\s+upi.*|ref(?:\s*no)?.*|rrn.*|upi.*|avl\s*(?:bal|limit).*|avbl\s*(?:bal|limit).*|available\s*(?:bal|balance|limit).*|not\s+you.*|call\s+1800.*)/gi,
      ''
    )
    .replace(/\s+(?:thru|through|via)\s*$/i, '')
    .replace(/[()[\];:.,*]+$/g, '')
    .replace(/^[-/\s._]+|[-/\s._]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (
    !cleaned ||
    cleaned.length < 2 ||
    AMOUNT_TOKEN_MERCHANT_PATTERN.test(cleaned) ||
    INVALID_MERCHANT_PATTERN.test(cleaned) ||
    /^(?:your|account|a\/c|acct|card|bank|rs|inr|₹|\d+)$/i.test(cleaned)
  ) {
    return getFallbackMerchant();
  }

  // Strip Spaceship domain random order codes like "SPACESHIP.COM* BFERYY PHOENIX US" -> "Spaceship"
  if (/^spaceship\.com/i.test(cleaned)) {
    return 'Spaceship';
  }

  // Convert VPA handle separators like "swiggy.india" or "blue_tokai" into spaced words
  if (
    /^[a-z0-9._-]+$/i.test(cleaned) &&
    (cleaned.includes('.') || cleaned.includes('_') || cleaned.includes('-'))
  ) {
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
  const sanitized = stripTransactionBoilerplate(body);

  if (/\b(?:apay|amazon\s*pay)\s+wallet\b/i.test(sanitized)) {
    return 'Amazon Pay';
  }
  if (/\bcredit(?:ed)?\b.*\bcred\s+wallet\b|\bto\s+your\s+cred\s+wallet\b/i.test(sanitized)) {
    return 'CRED Wallet';
  }
  if (/\btowards\s+bank\s+charges\b/i.test(sanitized)) {
    return 'Bank Charges';
  }
  if (/\bpay\s*later\b/i.test(sanitized) && /\b-?\s*axio\b/i.test(body)) {
    return 'Axio Pay Later';
  }

  const patterns =
    type === 'debit'
      ? [
          /\b(?:trf\s+to|transferred\s+to|paid\s+to|sent\s+to|at|to|towards)\s+(?:vpa\s+)?([A-Za-z0-9@._&'*\- ]{2,48}?)(?=\s*\(|\s+(?:on|dt|via|thru|through|ref|rrn|upi|avl|avbl|avb|available|not|if|from|using|with|has|was)\b|[.;,\n]|$)/i,
          /;\s*([A-Za-z0-9@._&'\- ]{2,42}?)\s+credited\b/i,
          /\bUPI\/(?:P2[AM]\/)?\d+\/([A-Za-z0-9._&'\- ]{2,36})/i,
          /\bUPI-(\d{6,18})-([A-Za-z0-9._&-]{2,32})/i,
        ]
      : [
          /\b(?:refund(?:ed)?\s+(?:from|by)|from|by)\s+([A-Za-z0-9@._&'\- ]{2,46}?)(?=\s*\(|\s+(?:has|was|is|have|will|on|in|into|to|via|thru|through|ref|rrn|upi|avl|avbl|available|credited|deposited|reversed|refunded)\b|[.;,\n]|$)/i,
          /\b(salary|payroll|dividend|interest|cashback)\b/i,
        ];

  for (const re of patterns) {
    const match = sanitized.match(re);
    const rawGroup = match?.[2] ?? match?.[1];
    if (rawGroup) {
      const candidate = cleanMerchantName(rawGroup);
      if (candidate !== getFallbackMerchant()) {
        return candidate;
      }
    }
  }

  return getFallbackMerchant();
}
