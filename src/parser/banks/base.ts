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

export interface BankTemplateRule {
  pattern: RegExp;
  type?: 'debit' | 'credit';
  paymentMethod?: ParsedTransaction['paymentMethod'];
  accountType?: ParsedTransaction['accountType'];
  merchant?: string;
  formatMerchant?: (match: RegExpMatchArray) => string;
  merchantGroup?: number;
  amountGroup?: number;
  last4Group?: number;
  refGroup?: number;
}

export interface DeclarativeBankConfig {
  id: string;
  bankName: string;
  senderPatterns: RegExp[];
  packagePatterns?: string[];
  bodyKeywords?: RegExp[];
  rules: BankTemplateRule[];
  confidence?: number;
}

export function matchesBankContext(msg: RawInputMessage, config: DeclarativeBankConfig): boolean {
  if (config.senderPatterns.some((re) => re.test(msg.sender))) {
    return true;
  }
  if (msg.packageName && config.packagePatterns?.includes(msg.packageName)) {
    return true;
  }
  if (config.bodyKeywords?.some((re) => re.test(msg.body))) {
    return true;
  }
  return false;
}

export function createDeclarativeBankParser(config: DeclarativeBankConfig): BankParser {
  return {
    id: config.id,
    bankName: config.bankName,
    senderPatterns: config.senderPatterns,
    packagePatterns: config.packagePatterns,
    bodyKeywords: config.bodyKeywords,
    parse(msg: RawInputMessage): ParsedTransaction | null {
      if (!matchesBankContext(msg, config)) {
        return null;
      }

      for (const rule of config.rules) {
        const match = msg.body.match(rule.pattern);
        if (!match) {
          continue;
        }

        const amountRaw = rule.amountGroup ? match[rule.amountGroup] : undefined;
        const amount =
          (amountRaw ? Number.parseFloat(amountRaw.replace(/,/g, '')) : null) ??
          extractPrimaryAmount(msg.body);
        if (!amount || !Number.isFinite(amount) || amount <= 0) {
          continue;
        }

        const type = rule.type ?? detectTransactionType(msg.body);
        if (!type) {
          continue;
        }

        const paymentMethod =
          rule.paymentMethod ?? detectPaymentMethod(msg.body, msg.packageName);
        const merchant = rule.merchant
          ? rule.merchant
          : rule.formatMerchant
            ? cleanMerchantName(rule.formatMerchant(match))
            : rule.merchantGroup && match[rule.merchantGroup]
              ? cleanMerchantName(match[rule.merchantGroup])
              : extractGenericMerchant(msg.body, type);

        return {
          amount: Math.round(amount * 100) / 100,
          currency: 'INR',
          type,
          merchant,
          paymentMethod,
          bankName: config.bankName,
          accountLast4:
            (rule.last4Group ? match[rule.last4Group] : undefined) ??
            extractAccountLast4(msg.body),
          accountType: rule.accountType ?? detectAccountType(msg.body, paymentMethod),
          balance: extractBalance(msg.body),
          referenceId:
            (rule.refGroup ? match[rule.refGroup] : undefined) ?? extractReferenceId(msg.body),
          timestamp: msg.receivedAt,
          confidence: config.confidence ?? 0.94,
          matchedBankId: config.id,
        };
      }

      // Generic fallback within the matched bank context
      const type = detectTransactionType(msg.body);
      const amount = extractPrimaryAmount(msg.body);
      if (!type || !amount) {
        return null;
      }

      const paymentMethod = detectPaymentMethod(msg.body, msg.packageName);
      return {
        amount,
        currency: 'INR',
        type,
        merchant: extractGenericMerchant(msg.body, type),
        paymentMethod,
        bankName: config.bankName,
        accountLast4: extractAccountLast4(msg.body),
        accountType: detectAccountType(msg.body, paymentMethod),
        balance: extractBalance(msg.body),
        referenceId: extractReferenceId(msg.body),
        timestamp: msg.receivedAt,
        confidence: 0.82,
        matchedBankId: config.id,
      };
    },
  };
}
