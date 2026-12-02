import { appConfig } from '@/config';
import { CATEGORIES_CONFIG, type DefaultCategorySpec } from '../config/categories.config';
import { getParserRules } from './configRules';
import type { TransactionType } from './types';

export type { DefaultCategorySpec } from '../config/categories.config';

export const DEFAULT_CATEGORIES: DefaultCategorySpec[] = CATEGORIES_CONFIG.defaults;
export const DEFAULT_CATEGORY_KEYWORDS = CATEGORIES_CONFIG.keywords;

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
  const defaultCategoryKeywords = appConfig.categories.keywords;

  const customRules = rules
    .filter((r) => r.isCustom)
    .sort((a, b) => b.keyword.length - a.keyword.length);

  for (const rule of customRules) {
    const kw = rule.keyword.trim().toLowerCase();
    if (kw && haystack.includes(kw)) {
      return rule.categoryId;
    }
  }

  if (
    parserRules.creditCardBill.test(merchant) ||
    parserRules.creditCardBill.test(haystack)
  ) {
    const billsId = byName.get('bills');
    if (billsId !== undefined) return billsId;
  }

  if (
    parserRules.transferContext.test(merchant) ||
    parserRules.transferContext.test(haystack)
  ) {
    const transferId = byName.get('transfer');
    if (transferId !== undefined) return transferId;
  }

  if (
    type === 'debit' &&
    (parserRules.subscriptionBrandOrMandate.test(merchant) ||
      parserRules.subscriptionBrandOrMandate.test(haystack))
  ) {
    const subId = byName.get('subscriptions');
    if (subId !== undefined) return subId;
  }

  if (
    type === 'credit' &&
    (parserRules.salaryCredit.test(haystack) ||
      parserRules.iciciPayrollCms.test(haystack)) &&
    !parserRules.loanPlcc.test(haystack)
  ) {
    const salaryId = byName.get('salary');
    if (salaryId !== undefined) return salaryId;
  }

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

  for (const [catName, keywords] of Object.entries(defaultCategoryKeywords)) {
    for (const kw of keywords) {
      if (merchantLower.includes(kw)) {
        const id = byName.get(catName.toLowerCase());
        if (id !== undefined) return id;
      }
    }
  }

  for (const rule of defaultRules) {
    const kw = rule.keyword.trim().toLowerCase();
    if (kw && haystack.includes(kw)) {
      return rule.categoryId;
    }
  }

  const sortedStaticEntries: Array<{ kw: string; catName: string }> = [];
  for (const [catName, keywords] of Object.entries(defaultCategoryKeywords)) {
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

  if (type === 'credit') {
    if (parserRules.p2pCreditContext.test(haystack)) {
      const transferId = byName.get('transfer');
      if (transferId !== undefined) return transferId;
    }
    return byName.get('other') ?? null;
  }

  return byName.get('other') ?? null;
}
