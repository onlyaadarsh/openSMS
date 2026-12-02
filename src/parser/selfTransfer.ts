import type { TransactionType } from './types';
import { appConfig } from '../config';
import { getParserRules } from './configRules';

export type SelfTransferStatus = 'none' | 'suspected' | 'confirmed' | 'not_self_transfer';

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
  const rules = getParserRules();

  if (rules.externalNonSelfTransfer.test(haystack)) {
    return 'none';
  }

  if (rules.confirmedSelfTransfer.test(haystack)) {
    return 'confirmed';
  }

  if (catLower === 'transfer' || rules.suspectedSelfTransfer.test(haystack)) {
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
  const rules = getParserRules();
  const { selfTransferConfirmedWindowMs, selfTransferSuspectedWindowMs, selfTransferAmountTolerance } =
    appConfig.parser;

  for (const d of debits) {
    const dText = `${d.merchant} ${d.rawBody ?? ''}`;
    if (rules.externalNonSelfTransfer.test(dText)) continue;

    for (const c of credits) {
      if (usedCreditIds.has(c.id)) continue;
      const diffMs = Math.abs(c.timestamp - d.timestamp);
      if (diffMs > selfTransferSuspectedWindowMs) continue;
      if (Math.abs(c.amount - d.amount) > selfTransferAmountTolerance) continue;

      const cText = `${c.merchant} ${c.rawBody ?? ''}`;
      if (rules.externalNonSelfTransfer.test(cText)) continue;

      const distinctAccounts =
        d.accountId !== null && c.accountId !== null && d.accountId !== c.accountId;

      if (distinctAccounts && diffMs <= selfTransferConfirmedWindowMs) {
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
