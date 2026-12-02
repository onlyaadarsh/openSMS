import { DEFAULT_CATEGORY_KEYWORDS } from '@/shared/constants';
import { getParserRules } from '../config/parser/parserRules';
import type { TransactionType } from './types';

export interface CategoryRuleEntry {
  keyword: string;
  categoryId: number;
  isCustom: boolean;
}

export interface CategoryLookup {
  id: number;
  name: string;
}

export function resolveCategoryId(
  merchant: string,
  rawBody: string,
  type: TransactionType,
  rules: CategoryRuleEntry[],
  categories: CategoryLookup[]
): number | null {
  const haystack = `${merchant} ${rawBody}`.toLowerCase();
  const byName = new Map(categories.map((c) => [c.name.toLowerCase(), c.id]));
  const parserRules = getParserRules();

  // 1. User-taught custom rules always take highest priority (longest match first)
  const customRules = rules
    .filter((r) => r.isCustom)
    .sort((a, b) => b.keyword.length - a.keyword.length);

  for (const rule of customRules) {
    const kw = rule.keyword.trim().toLowerCase();
    if (kw && haystack.includes(kw)) {
      return rule.categoryId;
    }
  }

  // 2. Semantic transaction-type & banking-template rules (credit card bills, payroll salary, wallet/P2P transfers)
  if (parserRules.creditCardBillRe.test(merchant) || parserRules.creditCardBillRe.test(haystack)) {
    const billsId = byName.get('bills');
    if (billsId !== undefined) return billsId;
  }

  if (parserRules.transferContextRe.test(merchant) || parserRules.transferContextRe.test(haystack)) {
    const transferId = byName.get('transfer');
    if (transferId !== undefined) return transferId;
  }

  if (
    type === 'debit' &&
    (parserRules.subscriptionBrandOrMandateRe.test(merchant) ||
      parserRules.subscriptionBrandOrMandateRe.test(haystack))
  ) {
    const subId = byName.get('subscriptions');
    if (subId !== undefined) return subId;
  }

  if (type === 'credit' && (parserRules.salaryCreditRe.test(haystack) || parserRules.iciciPayrollCmsRe.test(haystack)) && !parserRules.loanPlccRe.test(haystack)) {
    const salaryId = byName.get('salary');
    if (salaryId !== undefined) return salaryId;
  }

  // 3. Built-in / synced merchant keyword rules (prefer merchant name match first so refunds match the store, e.g. Zomato/Blinkit)
  const defaultRules = rules
    .filter((r) => !r.isCustom)
    .sort((a, b) => b.keyword.length - a.keyword.length);

  const merchantLower = merchant.toLowerCase();
  for (const rule of defaultRules) {
    const kw = rule.keyword.trim().toLowerCase();
    if (kw && merchantLower.includes(kw)) {
      return rule.categoryId;
    }
  }

  for (const [catName, keywords] of Object.entries(DEFAULT_CATEGORY_KEYWORDS)) {
    for (const kw of keywords) {
      if (merchantLower.includes(kw)) {
        const id = byName.get(catName.toLowerCase());
        if (id !== undefined) return id;
      }
    }
  }

  // 4. Body-level keyword rules (longest keyword first)
  for (const rule of defaultRules) {
    const kw = rule.keyword.trim().toLowerCase();
    if (kw && haystack.includes(kw)) {
      return rule.categoryId;
    }
  }

  // Sort hardcoded categories by longest keyword globally so specific keywords like "jiosaavn" beat "jio"
  const sortedStaticEntries: Array<{ kw: string; catName: string }> = [];
  for (const [catName, keywords] of Object.entries(DEFAULT_CATEGORY_KEYWORDS)) {
    for (const kw of keywords) {
      sortedStaticEntries.push({ kw: kw.toLowerCase(), catName: catName.toLowerCase() });
    }
  }
  sortedStaticEntries.sort((a, b) => b.kw.length - a.kw.length);

  for (const entry of sortedStaticEntries) {
    if (haystack.includes(entry.kw)) {
      const id = byName.get(entry.catName);
      if (id !== undefined) return id;
    }
  }

  // 5. Credits without an explicit salary/payroll marker: P2P incoming transfers go to Transfer; others go to Other (never Salary).
  if (type === 'credit') {
    if (parserRules.p2pCreditContextRe.test(haystack)) {
      const transferId = byName.get('transfer');
      if (transferId !== undefined) return transferId;
    }
    return byName.get('other') ?? null;
  }

  return byName.get('other') ?? null;
}
