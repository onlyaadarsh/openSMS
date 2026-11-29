import type { ParsedTransaction, PaymentMethod, TransactionType } from './types';

export const DEDUP_WINDOW_MS = 120_000;

export interface ExistingTransactionCandidate {
  id: number;
  amount: number;
  type: TransactionType;
  merchant: string;
  paymentMethod: PaymentMethod;
  accountId: number | null;
  referenceId: string | null;
  timestamp: number;
}

export interface DuplicateMatch {
  matchedTransaction: ExistingTransactionCandidate;
  matchReason: 'reference_id' | 'amount_time_window';
}

export function findDuplicateTransaction(
  incoming: ParsedTransaction,
  candidates: ExistingTransactionCandidate[],
  windowMs = DEDUP_WINDOW_MS
): DuplicateMatch | null {
  const incomingRef = incoming.referenceId?.trim().toLowerCase();

  // 1. Prefer exact UPI/UTR reference ID match when available
  if (incomingRef) {
    for (const candidate of candidates) {
      const candidateRef = candidate.referenceId?.trim().toLowerCase();
      if (
        candidateRef &&
        candidateRef === incomingRef &&
        candidate.type === incoming.type &&
        Math.abs(candidate.amount - incoming.amount) < 0.01
      ) {
        return {
          matchedTransaction: candidate,
          matchReason: 'reference_id',
        };
      }
    }
  }

  // 2. Match amount + type + timestamp within ±120 seconds
  for (const candidate of candidates) {
    if (
      candidate.type === incoming.type &&
      Math.abs(candidate.amount - incoming.amount) < 0.01 &&
      Math.abs(candidate.timestamp - incoming.timestamp) <= windowMs
    ) {
      return {
        matchedTransaction: candidate,
        matchReason: 'amount_time_window',
      };
    }
  }

  return null;
}

const GENERIC_MERCHANT_NAMES = new Set([
  'unknown merchant',
  'upi / card payment',
  'bank credit',
  'miscellaneous',
]);

export function computeEnrichmentPatch(
  existing: ExistingTransactionCandidate,
  incoming: ParsedTransaction,
  incomingAccountId: number | null
): Partial<{
  referenceId: string;
  accountId: number;
  paymentMethod: PaymentMethod;
  merchant: string;
}> {
  const patch: Partial<{
    referenceId: string;
    accountId: number;
    paymentMethod: PaymentMethod;
    merchant: string;
  }> = {};

  if (!existing.referenceId && incoming.referenceId) {
    patch.referenceId = incoming.referenceId;
  }
  if (!existing.accountId && incomingAccountId) {
    patch.accountId = incomingAccountId;
  }
  if (existing.paymentMethod === 'Unknown' && incoming.paymentMethod !== 'Unknown') {
    patch.paymentMethod = incoming.paymentMethod;
  }
  if (
    GENERIC_MERCHANT_NAMES.has(existing.merchant.toLowerCase()) &&
    !GENERIC_MERCHANT_NAMES.has(incoming.merchant.toLowerCase())
  ) {
    patch.merchant = incoming.merchant;
  }

  return patch;
}
