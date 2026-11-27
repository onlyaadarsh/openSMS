import { and, desc, eq, gte, lte, sql } from 'drizzle-orm';

import {
  computeEnrichmentPatch,
  DEFAULT_CATEGORIES,
  DEFAULT_CATEGORY_KEYWORDS,
  DEDUP_WINDOW_MS,
  findDuplicateTransaction,
  type ParseResult,
  parseMessage,
  type RawInputMessage,
  resolveCategoryId,
} from '@/parser';
import {
  type ExportableTransaction,
  type FullBackupPayload,
} from '@/utils/exportFormat';
import {
  daysAgoMs,
  endOfMonthMs,
  formatShortDate,
  isWithinMinutes,
  previousMonthRangeMs,
  startOfDayMs,
  startOfMonthMs,
} from '@/utils/date';
import { computeMessageFingerprint } from '@/utils/hash';

import { db } from './client';
import {
  type AccountRow,
  accounts,
  categories,
  type CategoryRow,
  merchantRules,
  type RawMessageRow,
  rawMessages,
  transactions,
} from './schema';
import { buildSampleMessages } from './seed';

export async function ensureBaseSeeds(): Promise<void> {
  const existingCats = await db.select().from(categories);
  if (existingCats.length === 0) {
    await db
      .insert(categories)
      .values(
        DEFAULT_CATEGORIES.map((c) => ({
          name: c.name,
          icon: c.icon,
          color: c.color,
          monthlyBudget: c.monthlyBudget,
          isDefault: true,
        }))
      )
      .onConflictDoNothing();
  }

  const allCats = await db.select().from(categories);
  const byName = new Map(allCats.map((c) => [c.name.toLowerCase(), c.id]));

  const existingRules = await db.select().from(merchantRules);
  if (existingRules.length === 0) {
    const ruleValues: Array<{ keyword: string; categoryId: number; isCustom: boolean }> = [];
    for (const [catName, keywords] of Object.entries(DEFAULT_CATEGORY_KEYWORDS)) {
      const catId = byName.get(catName.toLowerCase());
      if (!catId) continue;
      for (const kw of keywords) {
        ruleValues.push({ keyword: kw, categoryId: catId, isCustom: false });
      }
    }
    if (ruleValues.length > 0) {
      await db.insert(merchantRules).values(ruleValues).onConflictDoNothing();
    }
  }
}

type DbExecutor = Pick<typeof db, 'select' | 'insert' | 'update' | 'delete'>;

function upsertAccountSync(
  executor: DbExecutor,
  bankName: string,
  last4: string | undefined,
  accountType: 'bank' | 'credit_card' | 'wallet',
  balance: number | undefined,
  timestamp: number
): number {
  const cleanLast4 = last4 || '0000';
  const existing = executor
    .select()
    .from(accounts)
    .where(and(eq(accounts.bankName, bankName), eq(accounts.last4Digits, cleanLast4)))
    .limit(1)
    .get();

  if (existing) {
    if (balance !== undefined && timestamp >= existing.updatedAt) {
      executor
        .update(accounts)
        .set({ currentBalance: balance, updatedAt: timestamp })
        .where(eq(accounts.id, existing.id))
        .run();
    }
    return existing.id;
  }

  const inserted = executor
    .insert(accounts)
    .values({
      bankName,
      last4Digits: cleanLast4,
      type: accountType,
      currentBalance: balance ?? null,
      updatedAt: timestamp,
    })
    .returning({ id: accounts.id })
    .get();
  return inserted.id;
}

export interface IngestOutcome {
  status: 'inserted' | 'deduplicated' | 'classified' | 'skipped_existing';
  parseResult: ParseResult;
  transactionId?: number;
  rawMessageId?: number;
}

/**
 * Parses an incoming SMS or notification and inserts the raw_messages row and
 * (when applicable) deduplicated transaction + account balance atomically in SQLite.
 */
export async function insertRawMessageAndTransaction(
  msg: RawInputMessage
): Promise<IngestOutcome> {
  await ensureBaseSeeds();
  const parseResult = parseMessage(msg);
  const fingerprint = computeMessageFingerprint(
    msg.source,
    msg.sender,
    msg.body,
    msg.receivedAt
  );

  return db.transaction((tx) => {
    const duplicateRaw = tx
      .select({ id: rawMessages.id })
      .from(rawMessages)
      .where(eq(rawMessages.fingerprint, fingerprint))
      .limit(1)
      .get();

    if (duplicateRaw) {
      return { status: 'skipped_existing', parseResult, rawMessageId: duplicateRaw.id };
    }

    const insertedRaw = tx
      .insert(rawMessages)
      .values({
        source: msg.source,
        sender: msg.sender,
        body: msg.body,
        receivedAt: msg.receivedAt,
        bucket: parseResult.bucket,
        isParsed: parseResult.bucket === 'transaction' && Boolean(parseResult.transaction),
        otpCode: parseResult.otp?.code ?? null,
        billAmount: parseResult.bill?.amount ?? null,
        billDueDate: parseResult.bill?.dueDate ?? null,
        isArchived:
          parseResult.bucket === 'otp' ? !isWithinMinutes(msg.receivedAt, 15) : false,
        fingerprint,
      })
      .returning({ id: rawMessages.id })
      .get();

    const rawMessageId = insertedRaw.id;

    if (parseResult.bucket !== 'transaction' || !parseResult.transaction) {
      return { status: 'classified', parseResult, rawMessageId };
    }

    const parsed = parseResult.transaction;
    const accountId = upsertAccountSync(
      tx,
      parsed.bankName,
      parsed.accountLast4,
      parsed.accountType ?? 'bank',
      parsed.balance,
      parsed.timestamp
    );

    const windowStart = parsed.timestamp - DEDUP_WINDOW_MS;
    const windowEnd = parsed.timestamp + DEDUP_WINDOW_MS;

    const nearbyCandidates = tx
      .select({
        id: transactions.id,
        amount: transactions.amount,
        type: transactions.type,
        merchant: transactions.merchant,
        paymentMethod: transactions.paymentMethod,
        accountId: transactions.accountId,
        referenceId: transactions.referenceId,
        timestamp: transactions.timestamp,
      })
      .from(transactions)
      .where(
        parsed.referenceId
          ? sql`(${transactions.timestamp} BETWEEN ${windowStart} AND ${windowEnd}) OR (${transactions.referenceId} = ${parsed.referenceId})`
          : and(
              gte(transactions.timestamp, windowStart),
              lte(transactions.timestamp, windowEnd)
            )
      )
      .all();

    const dup = findDuplicateTransaction(parsed, nearbyCandidates);
    if (dup) {
      const patch = computeEnrichmentPatch(dup.matchedTransaction, parsed, accountId);
      if (Object.keys(patch).length > 0) {
        tx.update(transactions)
          .set(patch)
          .where(eq(transactions.id, dup.matchedTransaction.id))
          .run();
      }
      return {
        status: 'deduplicated',
        parseResult,
        transactionId: dup.matchedTransaction.id,
        rawMessageId,
      };
    }

    const allCategories = tx.select().from(categories).all();
    const allRules = tx.select().from(merchantRules).all();

    const categoryId = resolveCategoryId(
      parsed.merchant,
      msg.body,
      parsed.type,
      allRules,
      allCategories
    );

    const insertedTxn = tx
      .insert(transactions)
      .values({
        amount: parsed.amount,
        currency: parsed.currency,
        type: parsed.type,
        merchant: parsed.merchant,
        categoryId,
        accountId,
        paymentMethod: parsed.paymentMethod,
        referenceId: parsed.referenceId ?? null,
        timestamp: parsed.timestamp,
        isExcluded: false,
        notes: null,
        rawMessageId,
        createdAt: Date.now(),
      })
      .returning({ id: transactions.id })
      .get();

    return {
      status: 'inserted',
      parseResult,
      transactionId: insertedTxn.id,
      rawMessageId,
    };
  });
}

export const ingestMessage = insertRawMessageAndTransaction;

export interface BatchIngestSummary {
  inserted: number;
  deduplicated: number;
  otp: number;
  bill: number;
  promo: number;
  skipped: number;
}

export async function ingestBatchMessages(
  messages: RawInputMessage[]
): Promise<BatchIngestSummary> {
  const sorted = [...messages].sort((a, b) => a.receivedAt - b.receivedAt);
  const summary: BatchIngestSummary = {
    inserted: 0,
    deduplicated: 0,
    otp: 0,
    bill: 0,
    promo: 0,
    skipped: 0,
  };

  for (const msg of sorted) {
    const res = await ingestMessage(msg);
    if (res.status === 'skipped_existing') {
      summary.skipped++;
    } else if (res.status === 'inserted') {
      summary.inserted++;
    } else if (res.status === 'deduplicated') {
      summary.deduplicated++;
    } else if (res.parseResult.bucket === 'otp') {
      summary.otp++;
    } else if (res.parseResult.bucket === 'bill') {
      summary.bill++;
    } else {
      summary.promo++;
    }
  }
  return summary;
}

export async function seedSampleDataset(): Promise<BatchIngestSummary> {
  await ensureBaseSeeds();
  return ingestBatchMessages(buildSampleMessages());
}

export interface TransactionDetailItem {
  id: number;
  amount: number;
  currency: string;
  type: 'debit' | 'credit';
  merchant: string;
  categoryId: number | null;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  accountId: number | null;
  bankName: string;
  accountLast4: string;
  paymentMethod: string;
  referenceId: string | null;
  timestamp: number;
  isExcluded: boolean;
  notes: string | null;
  rawMessageId: number | null;
  rawSender: string | null;
  rawBody: string | null;
  rawSource: 'sms' | 'notification' | null;
}

export interface TransactionFilterOptions {
  search?: string;
  type?: 'all' | 'debit' | 'credit';
  categoryId?: number | null;
  accountId?: number | null;
  startDate?: number | null;
  endDate?: number | null;
  includeExcluded?: boolean;
  limit?: number;
}

export async function getTransactionsWithDetails(
  filters: TransactionFilterOptions = {}
): Promise<TransactionDetailItem[]> {
  const rows = await db
    .select({
      id: transactions.id,
      amount: transactions.amount,
      currency: transactions.currency,
      type: transactions.type,
      merchant: transactions.merchant,
      categoryId: transactions.categoryId,
      categoryName: categories.name,
      categoryIcon: categories.icon,
      categoryColor: categories.color,
      accountId: transactions.accountId,
      bankName: accounts.bankName,
      accountLast4: accounts.last4Digits,
      paymentMethod: transactions.paymentMethod,
      referenceId: transactions.referenceId,
      timestamp: transactions.timestamp,
      isExcluded: transactions.isExcluded,
      notes: transactions.notes,
      rawMessageId: transactions.rawMessageId,
      rawSender: rawMessages.sender,
      rawBody: rawMessages.body,
      rawSource: rawMessages.source,
    })
    .from(transactions)
    .leftJoin(categories, eq(transactions.categoryId, categories.id))
    .leftJoin(accounts, eq(transactions.accountId, accounts.id))
    .leftJoin(rawMessages, eq(transactions.rawMessageId, rawMessages.id))
    .orderBy(desc(transactions.timestamp));

  const query = filters.search?.trim().toLowerCase() ?? '';
  const filtered = rows.filter((row) => {
    if (filters.includeExcluded === false && row.isExcluded) return false;
    if (filters.type && filters.type !== 'all' && row.type !== filters.type) return false;
    if (filters.categoryId && row.categoryId !== filters.categoryId) return false;
    if (filters.accountId && row.accountId !== filters.accountId) return false;
    if (filters.startDate && row.timestamp < filters.startDate) return false;
    if (filters.endDate && row.timestamp > filters.endDate) return false;
    if (query) {
      const hay = `${row.merchant} ${row.categoryName ?? ''} ${row.bankName ?? ''} ${row.notes ?? ''} ${row.referenceId ?? ''}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  const sliced = filters.limit ? filtered.slice(0, filters.limit) : filtered;
  return sliced.map((r) => ({
    ...r,
    categoryName: r.categoryName ?? 'Other',
    categoryIcon: r.categoryIcon ?? 'Sparkles',
    categoryColor: r.categoryColor ?? '#71717A',
    bankName: r.bankName ?? 'Unknown Bank',
    accountLast4: r.accountLast4 ?? '0000',
    rawSender: r.rawSender ?? null,
    rawBody: r.rawBody ?? null,
    rawSource: r.rawSource ?? null,
  }));
}

export interface CategoryBreakdownItem {
  categoryId: number;
  name: string;
  icon: string;
  color: string;
  spent: number;
  monthlyBudget: number;
  count: number;
  sharePercent: number;
}

export interface DailySpendPoint {
  dateMs: number;
  label: string;
  amount: number;
}

export interface DashboardSummary {
  monthSpend: number;
  prevMonthSpend: number;
  spendDeltaPercent: number | null;
  monthIncome: number;
  totalMonthlyBudget: number;
  budgetRemaining: number;
  budgetUsedPercent: number;
  transactionCount: number;
  dailyTrend: DailySpendPoint[];
  topCategories: CategoryBreakdownItem[];
  recentTransactions: TransactionDetailItem[];
  accounts: AccountRow[];
}

export interface MonthlySpendTotals {
  monthSpend: number;
  prevMonthSpend: number;
  spendDeltaPercent: number | null;
  monthIncome: number;
  transactionCount: number;
}

export async function getMonthlySpendTotals(now = Date.now()): Promise<MonthlySpendTotals> {
  const currentDate = new Date(now);
  const monthStart = startOfMonthMs(currentDate);
  const monthEnd = endOfMonthMs(currentDate);
  const prevRange = previousMonthRangeMs(currentDate);

  const rows = await db
    .select({
      amount: transactions.amount,
      type: transactions.type,
      timestamp: transactions.timestamp,
      isExcluded: transactions.isExcluded,
    })
    .from(transactions)
    .where(gte(transactions.timestamp, prevRange.start));

  let monthSpend = 0;
  let prevMonthSpend = 0;
  let monthIncome = 0;
  let transactionCount = 0;

  for (const row of rows) {
    if (row.isExcluded) continue;
    if (row.timestamp >= monthStart && row.timestamp <= monthEnd) {
      if (row.type === 'debit') {
        monthSpend += row.amount;
        transactionCount++;
      } else {
        monthIncome += row.amount;
      }
    } else if (
      row.type === 'debit' &&
      row.timestamp >= prevRange.start &&
      row.timestamp <= prevRange.end
    ) {
      prevMonthSpend += row.amount;
    }
  }

  const spendDeltaPercent =
    prevMonthSpend > 0
      ? Math.round(((monthSpend - prevMonthSpend) / prevMonthSpend) * 1000) / 10
      : null;

  return {
    monthSpend: Math.round(monthSpend * 100) / 100,
    prevMonthSpend: Math.round(prevMonthSpend * 100) / 100,
    spendDeltaPercent,
    monthIncome: Math.round(monthIncome * 100) / 100,
    transactionCount,
  };
}

export async function getCategoryBreakdown(now = Date.now()): Promise<CategoryBreakdownItem[]> {
  await ensureBaseSeeds();
  const currentDate = new Date(now);
  const monthStart = startOfMonthMs(currentDate);
  const monthEnd = endOfMonthMs(currentDate);

  const [monthDebits, allCats] = await Promise.all([
    db
      .select({
        amount: transactions.amount,
        categoryId: transactions.categoryId,
        isExcluded: transactions.isExcluded,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.type, 'debit'),
          gte(transactions.timestamp, monthStart),
          lte(transactions.timestamp, monthEnd)
        )
      ),
    db.select().from(categories),
  ]);

  let totalSpend = 0;
  const catSpendMap = new Map<number, { spent: number; count: number }>();

  for (const row of monthDebits) {
    if (row.isExcluded) continue;
    totalSpend += row.amount;
    if (row.categoryId) {
      const prev = catSpendMap.get(row.categoryId) ?? { spent: 0, count: 0 };
      catSpendMap.set(row.categoryId, {
        spent: prev.spent + row.amount,
        count: prev.count + 1,
      });
    }
  }

  return allCats
    .map((cat) => {
      const stats = catSpendMap.get(cat.id) ?? { spent: 0, count: 0 };
      return {
        categoryId: cat.id,
        name: cat.name,
        icon: cat.icon,
        color: cat.color,
        spent: Math.round(stats.spent * 100) / 100,
        monthlyBudget: cat.monthlyBudget,
        count: stats.count,
        sharePercent: totalSpend > 0 ? Math.round((stats.spent / totalSpend) * 100) : 0,
      };
    })
    .filter((c) => c.spent > 0)
    .sort((a, b) => b.spent - a.spent);
}

export async function getRecentTransactions(limit = 6): Promise<TransactionDetailItem[]> {
  return getTransactionsWithDetails({ includeExcluded: true, limit });
}

export async function getDashboardSummary(now = Date.now()): Promise<DashboardSummary> {
  await ensureBaseSeeds();
  const trendDays = 14;
  const todayStart = startOfDayMs(now);

  const [totals, topCategories, recentTransactions, allCats, allAccounts, trendDebits] =
    await Promise.all([
      getMonthlySpendTotals(now),
      getCategoryBreakdown(now),
      getRecentTransactions(6),
      db.select().from(categories),
      db.select().from(accounts).orderBy(desc(accounts.updatedAt)),
      db
        .select({
          amount: transactions.amount,
          timestamp: transactions.timestamp,
          isExcluded: transactions.isExcluded,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.type, 'debit'),
            gte(transactions.timestamp, daysAgoMs(trendDays - 1, todayStart))
          )
        ),
    ]);

  const dayBuckets = new Map<number, number>();
  for (let i = trendDays - 1; i >= 0; i--) {
    dayBuckets.set(todayStart - i * 86_400_000, 0);
  }

  for (const row of trendDebits) {
    if (row.isExcluded) continue;
    const bucketKey = startOfDayMs(row.timestamp);
    if (dayBuckets.has(bucketKey)) {
      dayBuckets.set(bucketKey, (dayBuckets.get(bucketKey) ?? 0) + row.amount);
    }
  }

  const totalMonthlyBudget = allCats.reduce((acc, c) => acc + (c.monthlyBudget || 0), 0);
  const budgetRemaining = Math.max(0, totalMonthlyBudget - totals.monthSpend);
  const budgetUsedPercent =
    totalMonthlyBudget > 0 ? Math.min(100, (totals.monthSpend / totalMonthlyBudget) * 100) : 0;

  const dailyTrend: DailySpendPoint[] = Array.from(dayBuckets.entries()).map(
    ([dateMs, amount]) => ({
      dateMs,
      label: formatShortDate(dateMs).split(' ')[0],
      amount: Math.round(amount * 100) / 100,
    })
  );

  return {
    monthSpend: totals.monthSpend,
    prevMonthSpend: totals.prevMonthSpend,
    spendDeltaPercent: totals.spendDeltaPercent,
    monthIncome: totals.monthIncome,
    totalMonthlyBudget,
    budgetRemaining: Math.round(budgetRemaining * 100) / 100,
    budgetUsedPercent,
    transactionCount: totals.transactionCount,
    dailyTrend,
    topCategories,
    recentTransactions,
    accounts: allAccounts,
  };
}

export interface MerchantSummary {
  merchant: string;
  totalSpent: number;
  count: number;
  lastTimestamp: number;
}

export interface RecurringSubscriptionItem {
  merchant: string;
  estimatedAmount: number;
  cadenceLabel: string;
  occurrences: number;
  categoryName: string;
  categoryColor: string;
  lastPaidAt: number;
}

export interface CategoryComparisonItem {
  categoryId: number;
  name: string;
  color: string;
  currentMonth: number;
  previousMonth: number;
  deltaPercent: number | null;
}

export interface InsightsSummary {
  topMerchants: MerchantSummary[];
  recurringSubscriptions: RecurringSubscriptionItem[];
  categoryComparisons: CategoryComparisonItem[];
}

export async function getInsightsSummary(now = Date.now()): Promise<InsightsSummary> {
  const currentDate = new Date(now);
  const monthStart = startOfMonthMs(currentDate);
  const monthEnd = endOfMonthMs(currentDate);
  const prevRange = previousMonthRangeMs(currentDate);

  const [allTxns, allCats] = await Promise.all([
    getTransactionsWithDetails({ includeExcluded: false, type: 'debit' }),
    db.select().from(categories),
  ]);

  const merchantMap = new Map<
    string,
    {
      displayName: string;
      total: number;
      count: number;
      lastTs: number;
      amounts: number[];
      timestamps: number[];
      categoryName: string;
      categoryColor: string;
    }
  >();

  const curCatMap = new Map<number, number>();
  const prevCatMap = new Map<number, number>();

  for (const txn of allTxns) {
    const key = txn.merchant.trim().toLowerCase();
    const existing = merchantMap.get(key) ?? {
      displayName: txn.merchant,
      total: 0,
      count: 0,
      lastTs: 0,
      amounts: [],
      timestamps: [],
      categoryName: txn.categoryName,
      categoryColor: txn.categoryColor,
    };
    existing.total += txn.amount;
    existing.count++;
    existing.lastTs = Math.max(existing.lastTs, txn.timestamp);
    existing.amounts.push(txn.amount);
    existing.timestamps.push(txn.timestamp);
    merchantMap.set(key, existing);

    if (txn.categoryId) {
      if (txn.timestamp >= monthStart && txn.timestamp <= monthEnd) {
        curCatMap.set(txn.categoryId, (curCatMap.get(txn.categoryId) ?? 0) + txn.amount);
      } else if (txn.timestamp >= prevRange.start && txn.timestamp <= prevRange.end) {
        prevCatMap.set(txn.categoryId, (prevCatMap.get(txn.categoryId) ?? 0) + txn.amount);
      }
    }
  }

  const topMerchants: MerchantSummary[] = Array.from(merchantMap.values())
    .map((m) => ({
      merchant: m.displayName,
      totalSpent: Math.round(m.total * 100) / 100,
      count: m.count,
      lastTimestamp: m.lastTs,
    }))
    .sort((a, b) => b.totalSpent - a.totalSpent)
    .slice(0, 6);

  const recurringSubscriptions: RecurringSubscriptionItem[] = [];
  for (const m of merchantMap.values()) {
    const isSubscriptionCat = m.categoryName.toLowerCase() === 'subscriptions';
    const hasRepeat = m.count >= 2;
    if (!hasRepeat && !isSubscriptionCat) continue;

    const avg = m.total / m.count;
    const isConsistentAmount = m.amounts.every(
      (a) => Math.abs(a - avg) <= Math.max(50, avg * 0.15)
    );
    const spanDays =
      m.timestamps.length >= 2
        ? (Math.max(...m.timestamps) - Math.min(...m.timestamps)) / 86_400_000
        : 0;

    if ((hasRepeat && isConsistentAmount && spanDays >= 18) || isSubscriptionCat) {
      recurringSubscriptions.push({
        merchant: m.displayName,
        estimatedAmount: Math.round(avg * 100) / 100,
        cadenceLabel: spanDays >= 20 || isSubscriptionCat ? 'Monthly' : 'Recurring',
        occurrences: m.count,
        categoryName: m.categoryName,
        categoryColor: m.categoryColor,
        lastPaidAt: m.lastTs,
      });
    }
  }
  recurringSubscriptions.sort((a, b) => b.estimatedAmount - a.estimatedAmount);

  const categoryComparisons: CategoryComparisonItem[] = allCats
    .map((c) => {
      const currentMonth = Math.round((curCatMap.get(c.id) ?? 0) * 100) / 100;
      const previousMonth = Math.round((prevCatMap.get(c.id) ?? 0) * 100) / 100;
      const deltaPercent =
        previousMonth > 0
          ? Math.round(((currentMonth - previousMonth) / previousMonth) * 100)
          : null;
      return {
        categoryId: c.id,
        name: c.name,
        color: c.color,
        currentMonth,
        previousMonth,
        deltaPercent,
      };
    })
    .filter((c) => c.currentMonth > 0 || c.previousMonth > 0)
    .sort((a, b) => b.currentMonth - a.currentMonth);

  return {
    topMerchants,
    recurringSubscriptions,
    categoryComparisons,
  };
}

export async function updateTransactionCategory(
  id: number,
  categoryId: number,
  learnMerchant?: string
): Promise<void> {
  await updateTransactionDetails(
    id,
    { categoryId },
    learnMerchant ? { merchant: learnMerchant, categoryId } : undefined
  );
}

export async function toggleTransactionExcluded(
  id: number,
  explicitValue?: boolean
): Promise<boolean> {
  let nextValue = explicitValue;
  if (nextValue === undefined) {
    const existing = await db
      .select({ isExcluded: transactions.isExcluded })
      .from(transactions)
      .where(eq(transactions.id, id))
      .limit(1);
    nextValue = existing[0] ? !existing[0].isExcluded : true;
  }
  await updateTransactionDetails(id, { isExcluded: nextValue });
  return nextValue;
}

export async function updateTransactionDetails(
  id: number,
  patch: {
    categoryId?: number | null;
    notes?: string | null;
    isExcluded?: boolean;
  },
  learnRule?: { merchant: string; categoryId: number }
): Promise<void> {
  await db.update(transactions).set(patch).where(eq(transactions.id, id));

  if (learnRule) {
    const keyword = learnRule.merchant.trim().toLowerCase();
    if (keyword.length >= 2) {
      const existing = await db
        .select()
        .from(merchantRules)
        .where(eq(merchantRules.keyword, keyword))
        .limit(1);
      if (existing[0]) {
        await db
          .update(merchantRules)
          .set({ categoryId: learnRule.categoryId, isCustom: true })
          .where(eq(merchantRules.id, existing[0].id));
      } else {
        await db.insert(merchantRules).values({
          keyword,
          categoryId: learnRule.categoryId,
          isCustom: true,
        });
      }
    }
  }
}

export interface InboxData {
  messages: RawMessageRow[];
  counts: {
    transaction: number;
    otp: number;
    bill: number;
    promo: number;
  };
}

export async function getTriageBucketMessages(
  bucket: 'transaction' | 'otp' | 'bill' | 'promo',
  now = Date.now()
): Promise<InboxData> {
  // Auto-archive OTPs older than 15 minutes
  const otpCutoff = now - 15 * 60_000;
  await db
    .update(rawMessages)
    .set({ isArchived: true })
    .where(
      and(
        eq(rawMessages.bucket, 'otp'),
        eq(rawMessages.isArchived, false),
        lte(rawMessages.receivedAt, otpCutoff)
      )
    );

  const all = await db
    .select()
    .from(rawMessages)
    .orderBy(desc(rawMessages.receivedAt));

  const counts = {
    transaction: 0,
    otp: 0,
    bill: 0,
    promo: 0,
  };

  for (const m of all) {
    if (m.bucket === 'otp') {
      if (!m.isArchived) counts.otp++;
    } else {
      counts[m.bucket]++;
    }
  }

  return {
    messages: all.filter((m) => m.bucket === bucket),
    counts,
  };
}

export const getInboxMessages = getTriageBucketMessages;

export async function setRawMessageArchived(id: number, archived: boolean): Promise<void> {
  await db
    .update(rawMessages)
    .set({ isArchived: archived })
    .where(eq(rawMessages.id, id));
}

export async function getAllCategories(): Promise<CategoryRow[]> {
  await ensureBaseSeeds();
  return db.select().from(categories);
}

export async function updateCategoryBudget(id: number, monthlyBudget: number): Promise<void> {
  await db
    .update(categories)
    .set({ monthlyBudget: Math.max(0, Math.round(monthlyBudget)) })
    .where(eq(categories.id, id));
}

export async function getAllAccounts(): Promise<AccountRow[]> {
  return db.select().from(accounts).orderBy(desc(accounts.updatedAt));
}

export async function getExportableTransactions(): Promise<ExportableTransaction[]> {
  const details = await getTransactionsWithDetails({ includeExcluded: true });
  return details.map((d) => ({
    id: d.id,
    timestamp: d.timestamp,
    type: d.type,
    amount: d.amount,
    currency: d.currency,
    merchant: d.merchant,
    categoryName: d.categoryName,
    paymentMethod: d.paymentMethod,
    bankName: d.bankName,
    accountLast4: d.accountLast4,
    referenceId: d.referenceId,
    isExcluded: d.isExcluded,
    notes: d.notes,
  }));
}

export async function getFullBackupData(): Promise<
  Omit<FullBackupPayload, 'version' | 'app' | 'exportedAt'>
> {
  const [cats, accts, rules, raw, txns] = await Promise.all([
    db.select().from(categories),
    db.select().from(accounts),
    db.select().from(merchantRules),
    db.select().from(rawMessages),
    db.select().from(transactions),
  ]);
  return {
    categories: cats,
    accounts: accts,
    merchantRules: rules,
    rawMessages: raw,
    transactions: txns,
  };
}

export async function restoreFullBackupData(payload: FullBackupPayload): Promise<void> {
  db.transaction((tx) => {
    tx.delete(transactions).run();
    tx.delete(merchantRules).run();
    tx.delete(rawMessages).run();
    tx.delete(accounts).run();
    tx.delete(categories).run();

    if (payload.categories.length > 0) {
      tx.insert(categories).values(payload.categories).run();
    }
    if (payload.accounts.length > 0) {
      tx.insert(accounts).values(payload.accounts).run();
    }
    if (payload.rawMessages.length > 0) {
      tx.insert(rawMessages).values(payload.rawMessages).run();
    }
    if (payload.merchantRules.length > 0) {
      tx.insert(merchantRules).values(payload.merchantRules).run();
    }
    if (payload.transactions.length > 0) {
      tx.insert(transactions).values(payload.transactions).run();
    }
  });
}

export async function clearAllUserData(): Promise<void> {
  db.transaction((tx) => {
    tx.delete(transactions).run();
    tx.delete(rawMessages).run();
    tx.delete(accounts).run();
    tx.delete(merchantRules).where(eq(merchantRules.isCustom, true)).run();
  });
  await ensureBaseSeeds();
}
