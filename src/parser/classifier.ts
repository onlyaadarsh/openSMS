import type { BillExtract, MessageBucket, OtpExtract, RawInputMessage } from './types';
import { extractPrimaryAmount, parseNumericAmount } from './utils';

const OTP_KEYWORD_PATTERN =
  /\b(otp|one[\s-]?time\s*password|verification\s*code|security\s*code|auth(?:entication)?\s*code|login\s*code|2fa|passcode|do\s+not\s+share\s+(?:this\s+)?(?:otp|code|pin))\b/i;

const PROMO_STRONG_PATTERN =
  /\b(pre[\s-]?approved|instant\s+loan|personal\s+loan|apply\s+now|zero\s+processing\s+fee|exclusive\s+offer|flat\s+\d+%\s+off|use\s+code\b|claim\s+now|congratulations!?\s+you|credit\s+limit\s+upgrade|win\s+(?:upto|up\s+to)|rummy|fantasy|jackpot|unsubscribe|click\s+here|bit\.ly\/|tinyurl\.com)\b/i;

const BILL_PATTERN =
  /\b(bill\s+(?:is\s+)?(?:generated|due|amount)|statement\s+(?:for|generated)|total\s+(?:amount\s+)?due|min(?:imum)?\s+(?:amt|amount)?\s*due|due\s+(?:date|on|by)|recharge\s+(?:due|expir(?:es|ing)|today)|plan\s+expir(?:es|ing)|autopay\s+(?:scheduled|upcoming)|ebill)\b/i;

const COMPLETED_TXN_ACTION =
  /\b(has\s+been\s+debited|debited\s+(?:from|by|with|for)|spent\s+(?:on|using)|amt\s+sent|paid\s+(?:₹|rs\.?|inr)|credited\s+(?:to|with|by)|is\s+credited|refund(?:ed)?|thank\s+you\s+for\s+(?:your\s+)?payment\s+of|repayment\s+of\s+(?:₹|rs\.?|inr)\s*[\d,.]+\s+received)\b/i;

const NON_TRANSACTION_NOTICE_PATTERN =
  /\b(?:approved\s+credit\s+of|pay\s*later\s+a\/c\s+is\s+created|has\s+requested\s+money|on\s+approving\s+the\s+request|mandate\s+collect\s+request|collect\s+request\s+for\s+blocking|cooling\s+period\s+limit|will\s+be\s+charged\s+(?:₹|rs\.?|inr)\s*[\d,.]+\s+per\s+month|subsidy\s+of\s+(?:₹|rs\.?|inr)|credited\s+(?:₹|rs\.?|inr)?\s*[\d,.]+\s+off\s+your\s+bill|funds\s+ready\s+for\s+disbursal|require\s+consent\s+to\s+continue\s+disbursement|access\s+loan\s+of|in\s+case\s+of\s+failure|(?:repayment|payment|transaction|txn)\s+(?:of\s+(?:₹|rs\.?|inr)\s*[\d,.]+\s+)?has\s+failed|has\s+failed[\s\S]{0,80}\b(?:credited\s+back|refund)|has\s+been\s+declined|will\s+be\s+debited\s+from\s+your\s+account|to\s+download\s+the\s+payment\s+receipt)\b/i;

export interface ClassificationResult {
  bucket: MessageBucket;
  otp?: OtpExtract;
  bill?: BillExtract;
  reason: string;
  matchedClassifierId: string;
}

export function extractOtp(msg: RawInputMessage): OtpExtract | null {
  const { body, sender, receivedAt } = msg;
  if (!OTP_KEYWORD_PATTERN.test(body)) {
    return null;
  }

  // Look for 4-8 digit codes placed around OTP/code cues so account masks or amounts don't match.
  const patterns = [
    /\b(\d{4,8})\s+is\s+(?:your|the)\s+(?:[A-Za-z0-9._&-]+\s+){0,3}(?:otp|one[\s-]?time\s*password|verification\s*code|security\s*code|auth(?:entication)?\s*code|login\s*code|code|passcode|pin)\b/i,
    /\b(?:otp|verification\s*code|security\s*code|auth\s*code|login\s*code|code|passcode)\s*(?:is|:|-)?\s*[*#]?(\d{4,8})(?!\.\d)\b/i,
    /\buse\s+(?:otp\s+|code\s+)?(\d{4,8})\s+(?:as|to|for)\b/i,
    /\b(?:otp|one[\s-]?time\s*password|verification\s*code|security\s*code|passcode)\b[^.\n]{1,48}?\b(?:is|:)\s*[*#]?(\d{4,8})(?!\.\d)\b/i,
  ];

  let code: string | undefined;
  for (const re of patterns) {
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
  const forMatch = body.match(
    /\bfor\s+([A-Za-z0-9 .&_-]{3,40}?)(?=\s+(?:at|on|valid|do\s+not|is)\b|[.,\n]|$)/i
  );
  if (forMatch?.[1]) {
    purpose = forMatch[1].trim();
  }

  return {
    code,
    purpose: purpose || 'Verification',
    expiresAt: receivedAt + 15 * 60_000,
  };
}

export function extractBill(msg: RawInputMessage): BillExtract | null {
  const { body, sender } = msg;

  // Completed transactions (e.g. "Rs.599 debited towards Airtel bill") belong in transactions, not bills.
  if (
    COMPLETED_TXN_ACTION.test(body) &&
    !/\b(?:total\s+due|min(?:imum)?\s+due|due\s+date)\b/i.test(body)
  ) {
    return null;
  }

  if (!BILL_PATTERN.test(body)) {
    return null;
  }

  const totalMatch = body.match(
    /\b(?:total\s*(?:amt|amount)?\s*due|bill\s*(?:amt|amount)?|amount\s*payable|due\s*amount)\s*(?:is|of|:|-)?\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d{1,2})?)/i
  );
  const minDueMatch = body.match(
    /\bmin(?:imum)?\s*(?:amt|amount)?\s*due\s*(?:is|of|:|-)?\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d{1,2})?)/i
  );
  const dueDateMatch = body.match(
    /\b(?:due\s*(?:date|on|by)|expir(?:es|ing)\s*on)\s*(?:is|:|-)?\s*(\d{1,2}[-/\s](?:[A-Za-z]{3,9}|\d{1,2})(?:[-/\s]\d{2,4})?)/i
  );

  const amount =
    (totalMatch?.[1] ? parseNumericAmount(totalMatch[1]) : null) ??
    extractPrimaryAmount(body) ??
    undefined;
  const minDue = minDueMatch?.[1] ? parseNumericAmount(minDueMatch[1]) ?? undefined : undefined;

  let issuer = sender.replace(/^[A-Z]{2}-/, '').trim();
  const issuerMatch = body.match(
    /\b(?:your\s+)?([A-Z][A-Za-z0-9 ]{2,24}?)\s+(?:credit\s+card|postpaid|broadband|fiber|electricity|gas|water|bill|statement|plan)\b/i
  );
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
  // Never mark a real credit/cashback deposit or debit alert as spam.
  if (
    /\b(?:credited\s+to\s+(?:your\s+)?(?:a\/c|acct|account|wallet)|debited\s+from)\b/i.test(body)
  ) {
    return false;
  }
  return PROMO_STRONG_PATTERN.test(body);
}

export function isNonTransactionNotice(msg: RawInputMessage): boolean {
  return NON_TRANSACTION_NOTICE_PATTERN.test(msg.body);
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
