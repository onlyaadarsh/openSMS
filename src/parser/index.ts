import { BANK_PARSERS } from './banks';
import { classifyMessage } from './classifier';
import type { ParseResult, RawInputMessage } from './types';

export * from './banks';
export * from './categorizer';
export * from './classifier';
export * from './deduplicator';
export * from './selfTransfer';
export * from './types';
export * from './utils';

const COMMERCIAL_HEADER_RE = /^[A-Z]{2}-[A-Z0-9]{3,}(?:-[PSTG])?$/i;
const COMMERCIAL_BODY_RE =
  /\b(offer|discount|cashback|sale|deal|recharge|plan|pack|coupon|voucher|promo|shop|order|click|unsubscribe|stop\s+to\s+opt|bit\.ly\/|tinyurl\.com|https?:\/\/)\b/i;

/**
 * Classifies and extracts structured financial entities from any SMS, MMS, or notification.
 * Runs completely on-device with zero network dependencies.
 */
export function parseMessage(msg: RawInputMessage): ParseResult {
  const normalized: RawInputMessage = {
    ...msg,
    sender: msg.sender.trim(),
    body: msg.body.trim(),
  };

  // 1. Classify OTP, promotional spam, or upcoming bill reminders first
  const classification = classifyMessage(normalized);
  if (classification.bucket !== 'transaction') {
    return {
      bucket: classification.bucket,
      otp: classification.otp,
      bill: classification.bill,
      reason: classification.reason,
      matchedParserId: classification.matchedClassifierId,
    };
  }

  // 2. Bank & UPI transaction extraction via modular plugin registry
  for (const parser of BANK_PARSERS) {
    const parsed = parser.parse(normalized);
    if (parsed) {
      return {
        bucket: 'transaction',
        transaction: parsed,
        reason: `Parsed ${parsed.type} (${parsed.paymentMethod}) via ${parser.bankName} plugin`,
        matchedParserId: parser.id,
      };
    }
  }

  // 3. Separate commercial marketing alerts from personal SMS/MMS chats
  if (COMMERCIAL_HEADER_RE.test(normalized.sender) && COMMERCIAL_BODY_RE.test(normalized.body)) {
    return {
      bucket: 'promo',
      reason: 'Matched commercial promotional header and marketing cues',
      matchedParserId: 'commercial-promo',
    };
  }

  return {
    bucket: 'personal',
    reason: 'Personal or non-financial message',
    matchedParserId: 'personal-message',
  };
}
