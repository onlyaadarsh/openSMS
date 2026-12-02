import type { AccountType, PaymentMethod, TransactionType } from './types';
import { appConfig } from '../config';
import { PARSER_CONFIG } from '../config/parser/parser.config';
import { getParserRules } from './configRules';

export const FALLBACK_MERCHANT = PARSER_CONFIG.fallbackMerchantName;

export function getFallbackMerchant(): string {
  return appConfig.parser.fallbackMerchantName;
}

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
  const [availableBalance, simpleBalance] = getParserRules().utility.balanceSegments;
  return body.replace(availableBalance, ' ').replace(simpleBalance, ' ');
}

/**
 * Strips trailing security disclaimers, helpline footers, and EMI promos so phrases like
 * "for dispute or SMS BLOCK 410" or "For any queries or support" never pollute merchant names.
 */
export function stripTransactionBoilerplate(body: string): string {
  const sanitized = stripBalanceSegment(body);
  const patterns = getParserRules().utility;
  return sanitized
    .replace(patterns.transactionBoilerplate, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractPrimaryAmount(body: string): number | null {
  const sanitized = stripBalanceSegment(body);
  const patterns = getParserRules().utility;
  const currencyMatch = sanitized.match(patterns.primaryCurrencyAmount);
  if (currencyMatch?.[1]) {
    return parseNumericAmount(currencyMatch[1]);
  }

  // Handle formats like "debited by 180.0" without explicit currency prefix (avoid matching USD/SGD etc.)
  const bareMatch = sanitized.match(patterns.primaryBareAmount);
  if (bareMatch?.[1]) {
    return parseNumericAmount(bareMatch[1]);
  }
  return null;
}

export function extractBalance(body: string): number | undefined {
  const match = body.match(getParserRules().utility.balanceAmount);
  if (!match?.[1]) {
    return undefined;
  }
  return parseNumericAmount(match[1]) ?? undefined;
}

export function extractAccountLast4(body: string): string | undefined {
  for (const re of getParserRules().utility.accountLast4) {
    const match = body.match(re);
    if (match?.[1]) {
      return match[1];
    }
  }
  return undefined;
}

export function extractReferenceId(body: string): string | undefined {
  for (const re of getParserRules().utility.referenceId) {
    const match = body.match(re);
    if (match?.[1]) {
      return match[1].trim();
    }
  }
  return undefined;
}

export function detectPaymentMethod(body: string, packageName?: string): PaymentMethod {
  const lower = body.toLowerCase();
  const patterns = getParserRules().utility;
  if (
    lower.includes('upi') ||
    lower.includes('vpa') ||
    patterns.vpaHandle.test(body) ||
    packageName === 'com.google.android.apps.nbu.paisa.user' ||
    packageName === 'com.phonepe.app' ||
    packageName === 'net.one97.paytm'
  ) {
    return 'UPI';
  }
  if (patterns.cashWithdrawalMethod.test(body)) {
    return 'ATM';
  }
  if (patterns.cardPaymentMethod.test(body)) {
    return 'Card';
  }
  if (patterns.netBankingPaymentMethod.test(body)) {
    return 'NetBanking';
  }
  if (patterns.walletPaymentMethod.test(body)) {
    return 'Wallet';
  }
  return 'Unknown';
}

export function detectAccountType(body: string, method: PaymentMethod): AccountType {
  const patterns = getParserRules().utility;
  if (patterns.creditCardAccount.test(body)) {
    return 'credit_card';
  }
  if (method === 'Wallet' || patterns.walletAccount.test(body)) {
    return 'wallet';
  }
  return 'bank';
}

export function isCreditCardRepaymentReceipt(body: string): boolean {
  return getParserRules().utility.creditCardRepaymentReceipt.test(body);
}

export function detectTransactionType(body: string): TransactionType | null {
  const patterns = getParserRules().utility;
  if (patterns.payLaterDebit.test(body)) {
    return 'debit';
  }
  if (patterns.creditCardRepaymentReceipt.test(body)) {
    return 'credit';
  }

  const sanitized = stripTransactionBoilerplate(body);
  const parserRules = getParserRules();
  if (
    parserRules.mobileRecharge.test(sanitized) &&
    !parserRules.mobileRechargeRefundException.test(sanitized)
  ) {
    return 'debit';
  }

  const debitMatch = sanitized.match(patterns.debitTransaction);
  const creditMatch = sanitized.match(patterns.creditTransaction);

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
  const patterns = getParserRules().utility;
  let trimmedRaw = raw.trim();

  // Extract merchant token from structured UPI-K-123456-MERCHANT or UPI-123456-MERCHANT descriptors
  const kotakUpiMatch = trimmedRaw.match(patterns.kotakUpiMerchant);
  if (kotakUpiMatch?.[1]) {
    if (kotakUpiMatch[1].length <= 3) {
      return getFallbackMerchant();
    }
    trimmedRaw = kotakUpiMatch[1];
  } else {
    const iciciUpiMatch = trimmedRaw.match(patterns.iciciUpiMerchant);
    if (iciciUpiMatch?.[1]) {
      trimmedRaw = iciciUpiMatch[1];
    }
  }

  let cleaned = trimmedRaw
    .replace(patterns.knownVpaSuffix, '')
    .replace(patterns.merchantPrefix, '')
    .replace(patterns.merchantSuffix, '')
    .replace(/\s+(?:thru|through|via)\s*$/i, '')
    .replace(/[()[\];:.,*]+$/g, '')
    .replace(/^[-/\s._]+|[-/\s._]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (
    !cleaned ||
    cleaned.length < 2 ||
    patterns.amountTokenMerchant.test(cleaned) ||
    patterns.invalidMerchant.test(cleaned) ||
    patterns.genericMerchantToken.test(cleaned)
  ) {
    return getFallbackMerchant();
  }

  // Strip Spaceship domain random order codes like "SPACESHIP.COM* BFERYY PHOENIX US" -> "Spaceship"
  if (patterns.spaceshipMerchant.test(cleaned)) {
    return 'Spaceship';
  }

  // Convert VPA handle separators like "swiggy.india" or "blue_tokai" into spaced words
  if (
    patterns.vpaMerchantHandle.test(cleaned) &&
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

  const parserRules = getParserRules();
  const patterns = parserRules.utility;
  if (
    parserRules.mobileRecharge.test(sanitized) &&
    !parserRules.mobileRechargeRefundException.test(sanitized)
  ) {
    const providerMatch = sanitized.match(patterns.mobileRechargeProvider);
    if (providerMatch?.[1]) {
      return `${cleanMerchantName(providerMatch[1])} Recharge`;
    }
    return 'Mobile Recharge';
  }

  if (patterns.amazonPayWallet.test(sanitized)) {
    return 'Amazon Pay';
  }
  if (patterns.credWallet.test(sanitized)) {
    return 'CRED Wallet';
  }
  if (patterns.bankCharges.test(sanitized)) {
    return 'Bank Charges';
  }
  if (patterns.payLater.test(sanitized) && patterns.axioSender.test(body)) {
    return 'Axio Pay Later';
  }

  const genericPatterns =
    type === 'debit'
      ? patterns.genericDebitMerchant
      : patterns.genericCreditMerchant;

  for (const re of genericPatterns) {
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
