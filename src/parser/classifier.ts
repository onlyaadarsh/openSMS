import type { BillExtract, MessageBucket, OtpExtract, RawInputMessage } from './types';
import { appConfig } from '../config';
import { getParserRules } from './configRules';
import { extractPrimaryAmount, parseNumericAmount } from './utils';

export interface ClassificationResult {
  bucket: MessageBucket;
  otp?: OtpExtract;
  bill?: BillExtract;
  reason: string;
  matchedClassifierId: string;
}

export function extractOtp(msg: RawInputMessage): OtpExtract | null {
  const { body, sender, receivedAt } = msg;
  const rules = getParserRules();
  if (!rules.otpKeyword.test(body)) {
    return null;
  }

  // Look for 4-8 digit codes placed around OTP/code cues so account masks or amounts don't match.
  let code: string | undefined;
  for (const re of rules.otpCode) {
    const match = body.match(re);
    if (match?.[1]) {
      code = match[1];
      break;
    }
  }

  if (!code) {
    return null;
  }

  let purpose = sender.replace(/^[A-Z]{2}-/, '').trim();
  const forMatch = body.match(rules.otpPurpose);
  if (forMatch?.[1]) {
    purpose = forMatch[1].trim();
  }

  return {
    code,
    purpose: purpose || 'Verification',
    expiresAt: receivedAt + appConfig.parser.otpExpirationMinutes * 60_000,
  };
}

export function extractBill(msg: RawInputMessage): BillExtract | null {
  const { body, sender } = msg;
  const rules = getParserRules();

  // Completed transactions (e.g. "Rs.599 debited towards Airtel bill") belong in transactions, not bills.
  if (
    rules.completedTransactionAction.test(body) &&
    !rules.completedTransactionBillException.test(body)
  ) {
    return null;
  }

  if (!rules.bill.test(body)) {
    return null;
  }

  const totalMatch = body.match(rules.billTotalAmount);
  const minDueMatch = body.match(rules.billMinimumDue);
  const dueDateMatch = body.match(rules.billDueDate);

  const amount =
    (totalMatch?.[1] ? parseNumericAmount(totalMatch[1]) : null) ??
    extractPrimaryAmount(body) ??
    undefined;
  const minDue = minDueMatch?.[1] ? parseNumericAmount(minDueMatch[1]) ?? undefined : undefined;

  let issuer = sender.replace(/^[A-Z]{2}-/, '').trim();
  const issuerMatch = body.match(rules.billIssuer);
  if (issuerMatch?.[1]) {
    issuer = issuerMatch[1].trim();
  }

  return {
    amount,
    minDue,
    dueDate: dueDateMatch?.[1]?.trim(),
    issuer,
  };
}

export function isPromotionalMessage(msg: RawInputMessage): boolean {
  const { body } = msg;
  const rules = getParserRules();
  // Never mark a real credit/cashback deposit or debit alert as spam.
  if (
    rules.promotionalCreditException.test(body)
  ) {
    return false;
  }
  return rules.promotionalStrong.test(body);
}

export function isNonTransactionNotice(msg: RawInputMessage): boolean {
  return getParserRules().nonTransactionNotice.test(msg.body);
}

/**
 * Classifies an incoming SMS or notification into 'otp', 'promo', 'bill', or 'transaction'.
 */
export function classifyMessage(msg: RawInputMessage): ClassificationResult {
  const otp = extractOtp(msg);
  if (otp) {
    return {
      bucket: 'otp',
      otp,
      reason: `Matched OTP pattern (${otp.code})`,
      matchedClassifierId: 'otp-classifier',
    };
  }

  if (isPromotionalMessage(msg)) {
    return {
      bucket: 'promo',
      reason: 'Matched promotional / marketing offer indicators',
      matchedClassifierId: 'promo-classifier',
    };
  }

  const bill = extractBill(msg);
  if (bill) {
    return {
      bucket: 'bill',
      bill,
      reason: `Matched bill / statement reminder${bill.dueDate ? ` (due ${bill.dueDate})` : ''}`,
      matchedClassifierId: 'bill-classifier',
    };
  }

  if (isNonTransactionNotice(msg)) {
    return {
      bucket: 'personal',
      reason: 'Matched informational, collect-request, or failed-payment notice',
      matchedClassifierId: 'notice-classifier',
    };
  }

  return {
    bucket: 'transaction',
    reason: 'Candidate financial transaction',
    matchedClassifierId: 'transaction-candidate',
  };
}
