import { BANK_PARSERS } from './banks';
import { classifyMessage } from './classifier';
import type { ParseResult, RawInputMessage } from './types';

export * from './banks';
export * from './categorizer';
export * from './classifier';
export * from './deduplicator';
export * from './types';
export * from './utils';

/**
 * Classifies and extracts structured financial entities from any SMS or notification.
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

  // 3. Fallback non-financial / unrecognized alert kept out of ledger
  return {
    bucket: 'promo',
    reason: 'No financial transaction, OTP, or bill pattern matched',
    matchedParserId: 'fallback-muted',
  };
}
