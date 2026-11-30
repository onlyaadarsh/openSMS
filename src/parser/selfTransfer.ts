import type { TransactionType } from './types';

export type SelfTransferStatus = 'none' | 'suspected' | 'confirmed' | 'not_self_transfer';

const CONFIRMED_SELF_TRANSFER_RE =
  /\b(?:self\s*transfer|to\s+self|self\s*a\/c|own\s+account|internal\s+transfer|wallet\s+load|update\s+from\s+cred\s+wallet|cred\s+wallet)\b/i;

const SUSPECTED_SELF_TRANSFER_RE =
  /(?:^acct\s+[*xX]*\d{3,4}$|&\s*acct\s+[*xX]*\d{3,4}\s+credited|\blinked\s+to\s+mobile\b|\blendenclub\b|\bgroww\s+withdraw\b|\btrf\s+to\s+[a-z0-9 ]{2,24}\b|\b(?:neft|imps|rtgs)\b[^.\n]{0,60}\b(?:to|from)\s+(?:a\/c|acct|account)\b)/i;

const EXTERNAL_NON_SELF_RE =
  /\b(?:refund(?:ed)?|cashback|salary|payroll|stipend|dividend|monthly\s+interest|interest\s+credited|cred\s*club|dreamplug|credpay|credit\s*card\s+(?:payment|repayment)|towards\s+your\s+[a-z0-9 ]*?credit\s*card|swiggy|zomato|amazon|flipkart|uber|ola|netflix|spotify)\b/i;

/**
 * Evaluates a single transaction's merchant, SMS body, and category to determine
 * if it is an explicit self-transfer ('confirmed'), an ambiguous/suspicious transfer ('suspected'),
 * or an ordinary transaction ('none').
 */
export function classifySelfTransferHeuristic(params: {
  merchant: string;
  body?: string | null;
  type: TransactionType;
  categoryName?: string | null;
}): Exclude<SelfTransferStatus, 'not_self_transfer'> {
  const haystack = `${params.merchant} ${params.body ?? ''}`.trim();
  const catLower = (params.categoryName ?? '').toLowerCase();

  if (EXTERNAL_NON_SELF_RE.test(haystack)) {
    return 'none';
  }

  if (CONFIRMED_SELF_TRANSFER_RE.test(haystack)) {
    return 'confirmed';
  }

  if (catLower === 'transfer' || SUSPECTED_SELF_TRANSFER_RE.test(haystack)) {
    return 'suspected';
  }

  return 'none';
}

export interface SelfTransferPairCandidate {
  id: number;
  amount: number;
  type: TransactionType;
  timestamp: number;
  accountId: number | null;
  referenceId?: string | null;
  merchant: string;
  categoryName?: string | null;
  rawBody?: string | null;
  selfTransferStatus?: SelfTransferStatus;
}

const PAIR_CONFIRMED_WINDOW_MS = 6 * 60 * 60 * 1000; // 6 hours
const PAIR_SUSPECTED_WINDOW_MS = 24 * 60 * 60 * 1000; // 24 hours

/**
 * Scans a list of transactions for matching Debit + Credit pairs of the same amount
 * across two different accounts (confirmed self-transfer) or ambiguous same-amount pairs (suspected),
 * strictly skipping any transaction the user marked as 'not_self_transfer'.
 */
export function findPairedSelfTransfers(items: SelfTransferPairCandidate[]): {
  confirmedIds: Set<number>;
  suspectedIds: Set<number>;
} {
  const confirmedIds = new Set<number>();
  const suspectedIds = new Set<number>();

  const debits = items
    .filter((t) => t.type === 'debit' && t.selfTransferStatus !== 'not_self_transfer')
    .sort((a, b) => a.timestamp - b.timestamp);
  const credits = items
    .filter((t) => t.type === 'credit' && t.selfTransferStatus !== 'not_self_transfer')
    .sort((a, b) => a.timestamp - b.timestamp);

  const usedCreditIds = new Set<number>();

  for (const d of debits) {
    const dText = `${d.merchant} ${d.rawBody ?? ''}`;
    if (EXTERNAL_NON_SELF_RE.test(dText)) continue;

    for (const c of credits) {
      if (usedCreditIds.has(c.id)) continue;
      const diffMs = Math.abs(c.timestamp - d.timestamp);
      if (diffMs > PAIR_SUSPECTED_WINDOW_MS) continue;
      if (Math.abs(c.amount - d.amount) > 1) continue;

      const cText = `${c.merchant} ${c.rawBody ?? ''}`;
      if (EXTERNAL_NON_SELF_RE.test(cText)) continue;

      const distinctAccounts =
        d.accountId !== null && c.accountId !== null && d.accountId !== c.accountId;

      if (distinctAccounts && diffMs <= PAIR_CONFIRMED_WINDOW_MS) {
        confirmedIds.add(d.id);
        confirmedIds.add(c.id);
        usedCreditIds.add(c.id);
        break;
      }

      if (d.accountId === null || c.accountId === null || distinctAccounts) {
        suspectedIds.add(d.id);
        suspectedIds.add(c.id);
        usedCreditIds.add(c.id);
        break;
      }
    }
  }

  return { confirmedIds, suspectedIds };
}
