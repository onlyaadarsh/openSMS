import { and, desc, eq, gte, inArray, lte, or, sql, type SQL } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { addDatabaseChangeListener } from 'expo-sqlite';
import { useEffect, useMemo, useRef, useState } from 'react';

import { appConfig } from '@/config';
import { extractBill, type SelfTransferStatus } from '@/parser';
import { useAppStore } from '@/store';
import {
    daysAgoMs,
    endOfMonthMs,
    formatShortDate,
    formatTimeOnly,
    previousMonthRangeMs,
    startOfDayMs,
    startOfMonthMs,
} from '@/utils/date';
import { normalizeThreadAddress } from '@/utils/phone';

import { MessageBucket, MessageFilterCategory } from '@/shared/constants/db.constant';
import { db } from './client';
import type {
    CategoryBreakdownItem,
    CategoryComparisonItem,
    DailySpendPoint,
    InsightsSummary,
    MerchantSummary,
    RecurringSubscriptionItem,
    SpendChannelBreakdownItem,
    TransactionDetailItem,
    TransactionFilterOptions,
} from './queries';
import {
    type AccountRow,
    accounts,
    categories,
    type RawMessageRow,
    rawMessages,
    transactions,
} from './schema';

export interface NextBillPreview {
  id: number;
  issuer: string;
  amount: number | null;
  dueDate: string | null;
  sender: string;
  body: string;
  receivedAt: number;
}

export interface LiveDashboardData {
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
  suspectedSelfTransfers?: TransactionDetailItem[];
  accounts: AccountRow[];
  nextBill: NextBillPreview | null;
  folderCounts: {
    personal: number;
    otp: number;
    bill: number;
    transaction: number;
    promo: number;
  };
  isLoading?: boolean;
}

function mapJoinedTransactionRow(r: {
  id: number;
  amount: number;
  currency: string;
  type: 'debit' | 'credit';
  merchant: string;
  categoryId: number | null;
  categoryName: string | null;
  categoryIcon: string | null;
  categoryColor: string | null;
  accountId: number | null;
  bankName: string | null;
  accountLast4: string | null;
  paymentMethod: string;
  referenceId: string | null;
  timestamp: number;
  isExcluded: boolean;
  selfTransferStatus?: SelfTransferStatus;
  notes: string | null;
  rawMessageId: number | null;
}): TransactionDetailItem {
  return {
    ...r,
    categoryName: r.categoryName ?? 'Other',
    categoryIcon: r.categoryIcon ?? 'Sparkles',
    categoryColor: r.categoryColor ?? '#71717A',
    bankName: r.bankName ?? 'Unknown Bank',
    accountLast4: r.accountLast4 ?? '0000',
    rawSender: null,
    rawBody: null,
    rawSource: null,
  };
}

export interface DashboardMetricRow {
  amount: number;
  type: 'debit' | 'credit';
  categoryId: number | null;
  timestamp: number;
  isExcluded: boolean;
}

/**
 * Pure dashboard computation over bounded metric rows (only current/prev month + 14d trend).
 */
export function buildDashboardSummaryFromWindow(params: {
  metricRows: DashboardMetricRow[];
  recentTransactions: TransactionDetailItem[];
  allCats: Array<{
    id: number;
    name: string;
    icon: string;
    color: string;
    monthlyBudget: number;
  }>;
  allAccts: AccountRow[];
  latestBill: {
    id: number;
    source: 'sms' | 'mms' | 'notification';
    sender: string;
    body: string;
    receivedAt: number;
    billAmount: number | null;
    billDueDate: string | null;
  } | null;
  now?: number;
}): LiveDashboardData {
  const now = params.now ?? Date.now();
  const currentDate = new Date(now);
  const monthStart = startOfMonthMs(currentDate);
  const monthEnd = endOfMonthMs(currentDate);
  const prevRange = previousMonthRangeMs(currentDate);

  let monthSpend = 0;
  let prevMonthSpend = 0;
  let monthIncome = 0;
  let transactionCount = 0;

  const nonIncomeCreditCatIds = new Set(
    params.allCats
      .filter((c) => c.name.toLowerCase() === 'bills')
      .map((c) => c.id)
  );

  const catSpendMap = new Map<number, { spent: number; count: number }>();
  const trendDays = appConfig.analytics.dashboardTrendDays;
  const todayStart = startOfDayMs(now);
  const trendStart = daysAgoMs(trendDays - 1, todayStart);
  const dayBuckets = new Map<number, number>();
  for (let i = trendDays - 1; i >= 0; i--) {
    dayBuckets.set(todayStart - i * 86_400_000, 0);
  }

  for (const txn of params.metricRows) {
    if (txn.isExcluded) continue;

    if (txn.timestamp >= monthStart && txn.timestamp <= monthEnd) {
      if (txn.type === 'debit') {
        monthSpend += txn.amount;
        transactionCount++;
        if (txn.categoryId) {
          const prev = catSpendMap.get(txn.categoryId) ?? { spent: 0, count: 0 };
          catSpendMap.set(txn.categoryId, {
            spent: prev.spent + txn.amount,
            count: prev.count + 1,
          });
        }
      } else if (!txn.categoryId || !nonIncomeCreditCatIds.has(txn.categoryId)) {
        monthIncome += txn.amount;
      }
    } else if (
      txn.type === 'debit' &&
      txn.timestamp >= prevRange.start &&
      txn.timestamp <= prevRange.end
    ) {
      prevMonthSpend += txn.amount;
    }

    if (txn.type === 'debit' && txn.timestamp >= trendStart) {
      const bucketKey = startOfDayMs(txn.timestamp);
      if (dayBuckets.has(bucketKey)) {
        dayBuckets.set(bucketKey, (dayBuckets.get(bucketKey) ?? 0) + txn.amount);
      }
    }
  }

  const spendDeltaPercent =
    prevMonthSpend > 0
      ? Math.round(((monthSpend - prevMonthSpend) / prevMonthSpend) * 1000) / 10
      : null;

  const totalMonthlyBudget = params.allCats.reduce((acc, c) => acc + (c.monthlyBudget || 0), 0);
  const budgetRemaining = Math.max(0, totalMonthlyBudget - monthSpend);
  const budgetUsedPercent =
    totalMonthlyBudget > 0 ? Math.min(100, (monthSpend / totalMonthlyBudget) * 100) : 0;

  const topCategories: CategoryBreakdownItem[] = params.allCats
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
        sharePercent: monthSpend > 0 ? Math.round((stats.spent / monthSpend) * 100) : 0,
      };
    })
    .filter((c) => c.spent > 0)
    .sort((a, b) => b.spent - a.spent);

  const dailyTrend: DailySpendPoint[] = Array.from(dayBuckets.entries()).map(
    ([dateMs, amount]) => ({
      dateMs,
      label: formatShortDate(dateMs).split(' ')[0],
      amount: Math.round(amount * 100) / 100,
    })
  );

  let nextBill: NextBillPreview | null = null;
  if (params.latestBill) {
    const parsed = extractBill({
      source: params.latestBill.source,
      sender: params.latestBill.sender,
      body: params.latestBill.body,
      receivedAt: params.latestBill.receivedAt,
    });
    nextBill = {
      id: params.latestBill.id,
      issuer: parsed?.issuer ?? params.latestBill.sender,
      amount: params.latestBill.billAmount ?? parsed?.amount ?? null,
      dueDate: params.latestBill.billDueDate ?? parsed?.dueDate ?? null,
      sender: params.latestBill.sender,
      body: params.latestBill.body,
      receivedAt: params.latestBill.receivedAt,
    };
  }

  return {
    monthSpend: Math.round(monthSpend * 100) / 100,
    prevMonthSpend: Math.round(prevMonthSpend * 100) / 100,
    spendDeltaPercent,
    monthIncome: Math.round(monthIncome * 100) / 100,
    totalMonthlyBudget,
    budgetRemaining: Math.round(budgetRemaining * 100) / 100,
    budgetUsedPercent,
    transactionCount,
    dailyTrend,
    topCategories,
    recentTransactions: params.recentTransactions,
    accounts: params.allAccts,
    nextBill,
    folderCounts: { personal: 0, otp: 0, bill: 0, transaction: 0, promo: 0 },
    isLoading: false,
  };
}

let cachedDashboardSummary: LiveDashboardData | null = null;
let cachedDashboardMeta: {
  version: number;
  windowStartMs: number;
  latestBillKey: string;
} | null = null;
let inFlightDashboardFetch: Promise<LiveDashboardData> | null = null;

function computeDashboardWindowStartMs(): number {
  const now = Date.now();
  const prevRange = previousMonthRangeMs(new Date(now));
  const trendStart = daysAgoMs(13, startOfDayMs(now));
  return Math.min(prevRange.start, trendStart);
}

function areDashboardSummariesEqual(a: LiveDashboardData | null, b: LiveDashboardData): boolean {
  if (!a || a.isLoading !== b.isLoading) return false;
  if (
    a.monthSpend !== b.monthSpend ||
    a.prevMonthSpend !== b.prevMonthSpend ||
    a.monthIncome !== b.monthIncome ||
    a.totalMonthlyBudget !== b.totalMonthlyBudget ||
    a.transactionCount !== b.transactionCount ||
    a.nextBill?.id !== b.nextBill?.id ||
    a.nextBill?.amount !== b.nextBill?.amount ||
    a.nextBill?.dueDate !== b.nextBill?.dueDate ||
    a.topCategories.length !== b.topCategories.length ||
    a.recentTransactions.length !== b.recentTransactions.length ||
    (a.suspectedSelfTransfers?.length ?? 0) !== (b.suspectedSelfTransfers?.length ?? 0) ||
    a.accounts.length !== b.accounts.length
  ) {
    return false;
  }
  const aSusp = a.suspectedSelfTransfers ?? [];
  const bSusp = b.suspectedSelfTransfers ?? [];
  for (let i = 0; i < bSusp.length; i++) {
    if (aSusp[i]?.id !== bSusp[i]?.id) {
      return false;
    }
  }
  for (let i = 0; i < b.recentTransactions.length; i++) {
    if (
      a.recentTransactions[i]?.id !== b.recentTransactions[i]?.id ||
      a.recentTransactions[i]?.amount !== b.recentTransactions[i]?.amount ||
      a.recentTransactions[i]?.categoryId !== b.recentTransactions[i]?.categoryId ||
      a.recentTransactions[i]?.isExcluded !== b.recentTransactions[i]?.isExcluded
    ) {
      return false;
    }
  }
  for (let i = 0; i < b.accounts.length; i++) {
    if (
      a.accounts[i]?.id !== b.accounts[i]?.id ||
      a.accounts[i]?.currentBalance !== b.accounts[i]?.currentBalance
    ) {
      return false;
    }
  }
  return true;
}

async function fetchDashboardSummarySnapshot(
  windowStartMs = computeDashboardWindowStartMs(),
  dataVersionSnapshot = useAppStore.getState().dataVersion
): Promise<LiveDashboardData> {
  if (inFlightDashboardFetch) {
    return inFlightDashboardFetch;
  }

  inFlightDashboardFetch = (async () => {
    const [metricRows, recentRows, suspectedRows, allCats, allAccts, latestBillRows] = await Promise.all([
      db
        .select({
          amount: transactions.amount,
          type: transactions.type,
          categoryId: transactions.categoryId,
          timestamp: transactions.timestamp,
          isExcluded: transactions.isExcluded,
        })
        .from(transactions)
        .where(gte(transactions.timestamp, windowStartMs)),
      db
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
          selfTransferStatus: transactions.selfTransferStatus,
          notes: transactions.notes,
          rawMessageId: transactions.rawMessageId,
        })
        .from(transactions)
        .leftJoin(categories, eq(transactions.categoryId, categories.id))
        .leftJoin(accounts, eq(transactions.accountId, accounts.id))
        .orderBy(desc(transactions.timestamp))
        .limit(appConfig.db.dashboardRecentTransactionsLimit),
      db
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
          selfTransferStatus: transactions.selfTransferStatus,
          notes: transactions.notes,
          rawMessageId: transactions.rawMessageId,
        })
        .from(transactions)
        .leftJoin(categories, eq(transactions.categoryId, categories.id))
        .leftJoin(accounts, eq(transactions.accountId, accounts.id))
        .where(eq(transactions.selfTransferStatus, 'suspected'))
        .orderBy(desc(transactions.timestamp))
        .limit(appConfig.db.suspectedSelfTransfersLimit),
      db.select().from(categories),
      db.select().from(accounts).orderBy(desc(accounts.updatedAt)),
      db
        .select({
          id: rawMessages.id,
          source: rawMessages.source,
          sender: rawMessages.sender,
          body: rawMessages.body,
          receivedAt: rawMessages.receivedAt,
          billAmount: rawMessages.billAmount,
          billDueDate: rawMessages.billDueDate,
        })
        .from(rawMessages)
        .where(and(eq(rawMessages.bucket, 'bill'), eq(rawMessages.isArchived, false)))
        .orderBy(desc(rawMessages.receivedAt))
        .limit(1),
    ]);

    const next = {
      ...buildDashboardSummaryFromWindow({
        metricRows,
        recentTransactions: recentRows.map(mapJoinedTransactionRow),
        allCats,
        allAccts,
        latestBill: latestBillRows[0] ?? null,
      }),
      suspectedSelfTransfers: suspectedRows.map(mapJoinedTransactionRow),
    };

    const bill = latestBillRows[0];
    const latestBillKey = bill
      ? `${bill.id}:${bill.billAmount ?? ''}:${bill.billDueDate ?? ''}`
      : 'none';

    const stabilized =
      cachedDashboardSummary && areDashboardSummariesEqual(cachedDashboardSummary, next)
        ? cachedDashboardSummary
        : next;

    cachedDashboardSummary = stabilized;
    cachedDashboardMeta = {
      version: dataVersionSnapshot,
      windowStartMs,
      latestBillKey,
    };
    return stabilized;
  })();

  try {
    return await inFlightDashboardFetch;
  } finally {
    inFlightDashboardFetch = null;
  }
}

export async function prefetchDashboardSummary(): Promise<void> {
  const version = useAppStore.getState().dataVersion;
  await fetchDashboardSummarySnapshot(computeDashboardWindowStartMs(), version).catch(() => {});
}

const EMPTY_DASHBOARD_SUMMARY: LiveDashboardData = {
  monthSpend: 0,
  prevMonthSpend: 0,
  spendDeltaPercent: null,
  monthIncome: 0,
  totalMonthlyBudget: 0,
  budgetRemaining: 0,
  budgetUsedPercent: 0,
  transactionCount: 0,
  dailyTrend: [],
  topCategories: [],
  recentTransactions: [],
  suspectedSelfTransfers: [],
  accounts: [],
  nextBill: null,
  folderCounts: { personal: 0, otp: 0, bill: 0, transaction: 0, promo: 0 },
  isLoading: true,
};

export function useLiveDashboardData(): LiveDashboardData {
  const dataVersion = useAppStore((s) => s.dataVersion);
  const windowStartMs = useMemo(() => computeDashboardWindowStartMs(), [dataVersion]);

  const [summary, setSummary] = useState<LiveDashboardData>(
    () => cachedDashboardSummary ?? EMPTY_DASHBOARD_SUMMARY
  );

  useEffect(() => {
    let cancelled = false;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const loadAll = () => {
      fetchDashboardSummarySnapshot(windowStartMs, dataVersion)
        .then((next) => {
          if (!cancelled) {
            setSummary((prev) => (prev === next ? prev : next));
          }
        })
        .catch(() => {
          if (!cancelled) {
            setSummary((prev) => (prev.isLoading ? { ...prev, isLoading: false } : prev));
          }
        });
    };

    const isCacheFresh =
      cachedDashboardSummary &&
      cachedDashboardMeta &&
      cachedDashboardMeta.version === dataVersion &&
      cachedDashboardMeta.windowStartMs === windowStartMs;

    if (isCacheFresh && cachedDashboardSummary) {
      setSummary((prev) => (prev === cachedDashboardSummary ? prev : cachedDashboardSummary!));
    } else {
      loadAll();
    }

    const scheduleReload = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        if (!cancelled) loadAll();
      }, 120);
    };

    const listener = addDatabaseChangeListener(({ tableName }) => {
      if (cancelled) return;
      if (tableName === 'transactions' || tableName === 'categories' || tableName === 'accounts') {
        cachedDashboardMeta = null;
        scheduleReload();
      } else if (tableName === 'raw_messages') {
        // Ignore read/star/personal SMS mutations; only reload if top unarchived bill changed.
        db.select({
          id: rawMessages.id,
          billAmount: rawMessages.billAmount,
          billDueDate: rawMessages.billDueDate,
        })
          .from(rawMessages)
          .where(and(eq(rawMessages.bucket, 'bill'), eq(rawMessages.isArchived, false)))
          .orderBy(desc(rawMessages.receivedAt))
          .limit(1)
          .then((rows) => {
            if (cancelled) return;
            const top = rows[0];
            const nextKey = top
              ? `${top.id}:${top.billAmount ?? ''}:${top.billDueDate ?? ''}`
              : 'none';
            if (cachedDashboardMeta?.latestBillKey !== nextKey) {
              cachedDashboardMeta = null;
              scheduleReload();
            }
          })
          .catch(() => {});
      }
    });

    return () => {
      cancelled = true;
      if (debounceTimer) clearTimeout(debounceTimer);
      listener?.remove();
    };
  }, [dataVersion, windowStartMs]);

  return summary;
}

function buildTransactionFilterWhere(filters: TransactionFilterOptions): SQL | undefined {
  const parts: SQL[] = [];
  if (filters.includeExcluded === false) {
    parts.push(eq(transactions.isExcluded, false));
  }
  if (filters.type && filters.type !== 'all') {
    parts.push(eq(transactions.type, filters.type));
  }
  if (filters.categoryId) {
    parts.push(eq(transactions.categoryId, filters.categoryId));
  }
  if (filters.accountId) {
    parts.push(eq(transactions.accountId, filters.accountId));
  }
  if (filters.startDate) {
    parts.push(gte(transactions.timestamp, filters.startDate));
  }
  if (filters.endDate) {
    parts.push(lte(transactions.timestamp, filters.endDate));
  }

  const trimmedSearch = filters.search?.trim().toLowerCase() ?? '';
  if (trimmedSearch) {
    const searchOr = or(
      sql`instr(lower(${transactions.merchant}), ${trimmedSearch}) > 0`,
      sql`instr(lower(coalesce(${categories.name}, 'other')), ${trimmedSearch}) > 0`,
      sql`instr(lower(coalesce(${accounts.bankName}, '')), ${trimmedSearch}) > 0`,
      sql`instr(lower(coalesce(${transactions.notes}, '')), ${trimmedSearch}) > 0`,
      sql`instr(lower(coalesce(${transactions.referenceId}, '')), ${trimmedSearch}) > 0`
    );
    if (searchOr) parts.push(searchOr);
  }

  if (parts.length === 0) return undefined;
  return parts.length === 1 ? parts[0] : and(...parts);
}

export function useLiveLedgerFeed(
  filters: TransactionFilterOptions,
  limit = appConfig.db.transactionsPageSize
) {
  const dataVersion = useAppStore((s) => s.dataVersion);
  const trimmedSearch = filters.search?.trim().toLowerCase() ?? '';

  const baseKey = [
    dataVersion,
    trimmedSearch,
    filters.type ?? 'all',
    filters.categoryId ?? '',
    filters.accountId ?? '',
    filters.startDate ?? '',
    filters.endDate ?? '',
    filters.includeExcluded === false ? '0' : '1',
  ].join(':');
  const queryKey = `${baseKey}:${limit}`;

  const whereClause = useMemo(
    () => buildTransactionFilterWhere({ ...filters, search: trimmedSearch }),
    [baseKey]
  );

  const { data: allCats } = useLiveQuery(db.select().from(categories), [dataVersion]);
  const { data: allAccts } = useLiveQuery(
    db.select().from(accounts).orderBy(desc(accounts.updatedAt)),
    [dataVersion]
  );

  const [resolved, setResolved] = useState<{
    baseKey: string;
    key: string;
    transactions: TransactionDetailItem[];
    totalCount: number;
    netDebitTotal: number;
    hasMore: boolean;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const targetBaseKey = baseKey;
    const targetKey = queryKey;
    const targetLimit = limit;

    const executeQuery = () => {
      Promise.all([
        db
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
            selfTransferStatus: transactions.selfTransferStatus,
            notes: transactions.notes,
            rawMessageId: transactions.rawMessageId,
          })
          .from(transactions)
          .leftJoin(categories, eq(transactions.categoryId, categories.id))
          .leftJoin(accounts, eq(transactions.accountId, accounts.id))
          .where(whereClause)
          .orderBy(desc(transactions.timestamp))
          .limit(targetLimit),
        db
          .select({
            totalCount: sql<number>`count(*)`,
            netDebitTotal: sql<number>`coalesce(sum(case when ${transactions.isExcluded} = 0 and ${transactions.type} = 'debit' then ${transactions.amount} else 0 end), 0)`,
          })
          .from(transactions)
          .leftJoin(categories, eq(transactions.categoryId, categories.id))
          .leftJoin(accounts, eq(transactions.accountId, accounts.id))
          .where(whereClause)
          .get(),
      ])
        .then(([rows, agg]) => {
          if (cancelled) return;
          const mapped = rows.map(mapJoinedTransactionRow);
          setResolved({
            baseKey: targetBaseKey,
            key: targetKey,
            transactions: mapped,
            totalCount: Number(agg?.totalCount ?? mapped.length),
            netDebitTotal: Number(agg?.netDebitTotal ?? 0),
            hasMore: rows.length >= targetLimit,
          });
        })
        .catch(() => {});
    };

    executeQuery();

    const listener = addDatabaseChangeListener(({ tableName }) => {
      if (
        !cancelled &&
        (tableName === 'transactions' || tableName === 'categories' || tableName === 'accounts')
      ) {
        executeQuery();
      }
    });

    return () => {
      cancelled = true;
      listener?.remove();
    };
  }, [baseKey, queryKey, whereClause, limit]);

  const isExactResolved = resolved?.key === queryKey;
  const isSameBaseResolved = resolved?.baseKey === baseKey;

  return {
    transactions: resolved?.transactions ?? [],
    totalCount: resolved?.totalCount ?? 0,
    netDebitTotal: resolved?.netDebitTotal ?? 0,
    categories: allCats,
    accounts: allAccts,
    hasMore: isExactResolved
      ? resolved.hasMore
      : isSameBaseResolved
        ? resolved.hasMore
        : false,
    isLoading: !isExactResolved && !isSameBaseResolved,
    isLoadingMore: !isExactResolved && isSameBaseResolved,
  };
}

export interface InsightDebitRow {
  id?: number;
  merchant: string;
  amount: number;
  currency?: string;
  type?: 'debit' | 'credit';
  timestamp: number;
  isExcluded?: boolean;
  categoryId: number | null;
  categoryName: string | null;
  categoryIcon?: string | null;
  categoryColor: string | null;
  accountId?: number | null;
  bankName?: string | null;
  accountLast4?: string | null;
  paymentMethod?: string;
  referenceId?: string | null;
  notes?: string | null;
  rawMessageId?: number | null;
  rawBody?: string | null;
}

export interface LedgerInsightsFilterOptions {
  now?: number;
  startDate?: number | null;
  endDate?: number | null;
  accountId?: number | null;
  includeExcluded?: boolean;
}

export interface RichInsightsResult {
  insights: InsightsSummary;
  merchantTransactions: Record<string, TransactionDetailItem[]>;
  subscriptionTransactions: Record<string, TransactionDetailItem[]>;
  channelTransactions: Record<string, TransactionDetailItem[]>;
  ccRepaymentTransactions: TransactionDetailItem[];
}

type AnalyticsRegexRules = {
  creditCardBillPaymentMerchant: RegExp;
  knownSubscriptionMerchant: RegExp;
  mandateOrSubscriptionSms: RegExp;
};

let cachedAnalyticsConfig: typeof appConfig.analytics | undefined;
let cachedAnalyticsRules: AnalyticsRegexRules | undefined;

function getAnalyticsRegexRules(): AnalyticsRegexRules {
  const config = appConfig.analytics;
  if (config === cachedAnalyticsConfig && cachedAnalyticsRules) {
    return cachedAnalyticsRules;
  }

  cachedAnalyticsConfig = config;
  cachedAnalyticsRules = {
    creditCardBillPaymentMerchant: new RegExp(
      config.creditCardBillPaymentMerchantPattern,
      'i'
    ),
    knownSubscriptionMerchant: new RegExp(config.knownSubscriptionMerchantPattern, 'i'),
    mandateOrSubscriptionSms: new RegExp(config.mandateOrSubscriptionSmsPattern, 'i'),
  };
  return cachedAnalyticsRules;
}

function toDetailItemFromInsightRow(row: InsightDebitRow, fallbackIndex: number): TransactionDetailItem {
  return {
    id: row.id ?? fallbackIndex,
    amount: row.amount,
    currency: row.currency ?? 'INR',
    type: row.type ?? 'debit',
    merchant: row.merchant,
    categoryId: row.categoryId,
    categoryName: row.categoryName ?? 'Other',
    categoryIcon: row.categoryIcon ?? 'Sparkles',
    categoryColor: row.categoryColor ?? '#71717A',
    accountId: row.accountId ?? null,
    bankName: row.bankName ?? 'Bank / UPI',
    accountLast4: row.accountLast4 ?? '0000',
    paymentMethod: row.paymentMethod ?? 'Unknown',
    referenceId: row.referenceId ?? null,
    timestamp: row.timestamp,
    isExcluded: row.isExcluded ?? false,
    notes: row.notes ?? null,
    rawMessageId: row.rawMessageId ?? null,
    rawSender: null,
    rawBody: null,
    rawSource: null,
  };
}

function getMonthIndex(ts: number): number {
  const d = new Date(ts);
  return d.getFullYear() * 12 + d.getMonth();
}

function getClampedDayDiff(tsA: number, tsB: number): number {
  const dA = new Date(tsA);
  const dB = new Date(tsB);
  const maxDayA = new Date(dA.getFullYear(), dA.getMonth() + 1, 0).getDate();
  const maxDayB = new Date(dB.getFullYear(), dB.getMonth() + 1, 0).getDate();
  if (dA.getDate() >= maxDayA - 1 && dB.getDate() >= maxDayB - 1) {
    return 0;
  }
  return Math.abs(dA.getDate() - dB.getDate());
}

/**
 * Detects recurring charges using the configured cadence windows and amount tolerances.
 */
function detectSubscriptionCadence(
  entries: Array<{ amount: number; timestamp: number }>
): {
  estimatedAmount: number;
  cadenceLabel: 'Weekly' | 'Monthly' | 'Quarterly' | 'Yearly';
  occurrences: number;
  lastPaidAt: number;
  timestamps: number[];
} | null {
  if (entries.length < 2) return null;
  const sorted = [...entries].sort((a, b) => a.timestamp - b.timestamp);

  // 1. Check strict monthly chain across consecutive calendar months
  let bestMonthly: Array<{ amount: number; timestamp: number }> = [];
  for (let startIdx = sorted.length - 1; startIdx >= 1; startIdx--) {
    const chain = [sorted[startIdx]];
    let cursor = sorted[startIdx];
    let targetMonth = getMonthIndex(cursor.timestamp) - 1;

    for (let j = startIdx - 1; j >= 0; j--) {
      const cand = sorted[j];
      const candMonth = getMonthIndex(cand.timestamp);
      if (candMonth > targetMonth) continue;
      if (candMonth < targetMonth) break;

      const deltaDays = (cursor.timestamp - cand.timestamp) / 86_400_000;
      const dayDiff = getClampedDayDiff(cand.timestamp, cursor.timestamp);
      const tolerance = Math.max(
        appConfig.analytics.recurringAmountAbsoluteTolerance,
        Math.min(cursor.amount, cand.amount) * appConfig.analytics.recurringAmountRelativeTolerance
      );
      const amountConsistent = Math.abs(cursor.amount - cand.amount) <= tolerance;

      if (
        deltaDays >= appConfig.analytics.monthlyCadenceMinimumDays &&
        deltaDays <= appConfig.analytics.monthlyCadenceMaximumDays &&
        dayDiff <= appConfig.analytics.monthlyCadenceDayTolerance &&
        amountConsistent
      ) {
        chain.push(cand);
        cursor = cand;
        targetMonth = candMonth - 1;
      }
    }

    if (chain.length > bestMonthly.length) {
      bestMonthly = chain;
    }
    if (bestMonthly.length >= appConfig.analytics.recurringMinimumOccurrences + 1) break;
  }

  if (bestMonthly.length >= appConfig.analytics.recurringMinimumOccurrences) {
    const avg = bestMonthly.reduce((sum, item) => sum + item.amount, 0) / bestMonthly.length;
    return {
      estimatedAmount: Math.round(avg * 100) / 100,
      cadenceLabel: 'Monthly',
      occurrences: bestMonthly.length,
      lastPaidAt: bestMonthly[0].timestamp,
      timestamps: bestMonthly.map((c) => c.timestamp),
    };
  }

  // 2. Check Weekly, Quarterly, and Yearly consistent-interval pairs from newest backward
  const latest = sorted[sorted.length - 1];
  for (let j = sorted.length - 2; j >= 0; j--) {
    const prev = sorted[j];
    const deltaDays = (latest.timestamp - prev.timestamp) / 86_400_000;
    const tolerance = Math.max(
      appConfig.analytics.recurringAmountAbsoluteTolerance,
      Math.min(latest.amount, prev.amount) * appConfig.analytics.recurringAmountRelativeTolerance
    );
    if (Math.abs(latest.amount - prev.amount) > tolerance) continue;

    let cadenceLabel: 'Weekly' | 'Quarterly' | 'Yearly' | null = null;
    if (
      deltaDays >= appConfig.analytics.weeklyCadenceMinimumDays &&
      deltaDays <= appConfig.analytics.weeklyCadenceMaximumDays
    ) cadenceLabel = 'Weekly';
    else if (
      deltaDays >= appConfig.analytics.quarterlyCadenceMinimumDays &&
      deltaDays <= appConfig.analytics.quarterlyCadenceMaximumDays
    ) cadenceLabel = 'Quarterly';
    else if (
      deltaDays >= appConfig.analytics.yearlyCadenceMinimumDays &&
      deltaDays <= appConfig.analytics.yearlyCadenceMaximumDays
    ) cadenceLabel = 'Yearly';

    if (cadenceLabel) {
      const avg = (latest.amount + prev.amount) / 2;
      return {
        estimatedAmount: Math.round(avg * 100) / 100,
        cadenceLabel,
        occurrences: 2,
        lastPaidAt: latest.timestamp,
        timestamps: [latest.timestamp, prev.timestamp],
      };
    }
  }

  return null;
}

function resolveSpendChannel(txn: InsightDebitRow): {
  key: string;
  label: string;
  subtitle: string;
  color: string;
} {
  const cat = (txn.categoryName ?? 'Other').toLowerCase();
  const merchant = txn.merchant.trim();
  const analyticsRules = getAnalyticsRegexRules();

  if (
    analyticsRules.creditCardBillPaymentMerchant.test(merchant) ||
    (cat === 'bills' && /\b(cred|card|cc)\b/i.test(merchant))
  ) {
    return {
      key: 'cc_bills',
      label: 'Credit Card Bill Payments',
      subtitle: 'CRED Club, Dreamplug & card dues',
      color: '#F59E0B',
    };
  }
  if (cat === 'food') {
    return {
      key: 'food_online',
      label: 'Food & Quick Commerce',
      subtitle: 'Swiggy, Zomato, Blinkit, Zepto & dining',
      color: '#10B981',
    };
  }
  if (cat === 'shopping') {
    return {
      key: 'shopping_online',
      label: 'Online Shopping & Pay Later',
      subtitle: 'Flipkart, Amazon Pay, Meesho & retail',
      color: '#8B5CF6',
    };
  }
  if (cat === 'subscriptions') {
    return {
      key: 'digital_saas',
      label: 'Cloud, SaaS & Subscriptions',
      subtitle: 'Domains, cloud, OTT & memberships',
      color: '#EC4899',
    };
  }
  if (cat === 'travel') {
    return {
      key: 'travel_fuel',
      label: 'Travel, Metro & Fuel',
      subtitle: 'Trains, metro, rides & fuel stations',
      color: '#3B82F6',
    };
  }
  if (cat === 'bills') {
    return {
      key: 'utility_bills',
      label: 'Utility & Education Bills',
      subtitle: 'Telecom, broadband & institutional bills',
      color: '#D97706',
    };
  }
  if (cat === 'transfer') {
    return {
      key: 'transfers',
      label: 'Transfers & Wallets',
      subtitle: 'Bank-to-bank, CRED Wallet & P2P transfers',
      color: '#64748B',
    };
  }
  return {
    key: 'retail_misc',
    label: 'Retail, Health & Miscellaneous',
    subtitle: 'Local stores, pharmacy & direct UPI',
    color: '#71717A',
  };
}

export function buildRichLedgerInsights(
  rows: InsightDebitRow[],
  allCats: Array<{ id: number; name: string; color: string }>,
  options: LedgerInsightsFilterOptions = {}
): RichInsightsResult {
  const analyticsRules = getAnalyticsRegexRules();
  const skipRecurringMerchants = new Set(
    appConfig.parser.genericMerchantNames.map((name) => name.toLowerCase())
  );
  const now = options.now ?? Date.now();
  const currentDate = new Date(now);
  const hasRangeFilter =
    options.startDate !== undefined &&
    options.startDate !== null &&
    options.endDate !== undefined &&
    options.endDate !== null;

  const activeStart = hasRangeFilter ? (options.startDate as number) : startOfMonthMs(currentDate);
  const activeEnd = hasRangeFilter ? (options.endDate as number) : endOfMonthMs(currentDate);

  let prevStart: number;
  let prevEnd: number;
  if (hasRangeFilter) {
    const startDateObj = new Date(activeStart);
    const endDateObj = new Date(activeEnd);
    const isWholeCalendarMonth =
      startDateObj.getDate() === 1 &&
      endDateObj.getDate() ===
        new Date(endDateObj.getFullYear(), endDateObj.getMonth() + 1, 0).getDate() &&
      startDateObj.getMonth() === endDateObj.getMonth() &&
      startDateObj.getFullYear() === endDateObj.getFullYear();
    if (isWholeCalendarMonth) {
      const prior = previousMonthRangeMs(startDateObj);
      prevStart = prior.start;
      prevEnd = prior.end;
    } else {
      const span = Math.max(86_400_000, activeEnd - activeStart + 1);
      prevEnd = activeStart - 1;
      prevStart = activeStart - span;
    }
  } else {
    const prior = previousMonthRangeMs(currentDate);
    prevStart = prior.start;
    prevEnd = prior.end;
  }

  const scopedRows = rows.filter((r) => {
    if (!options.includeExcluded && r.isExcluded) return false;
    if (options.accountId && r.accountId !== options.accountId) return false;
    return true;
  });

  const allDebits = scopedRows.filter((r) => (r.type ?? 'debit') === 'debit');
  const rangeDebits = hasRangeFilter
    ? allDebits.filter((d) => d.timestamp >= activeStart && d.timestamp <= activeEnd)
    : allDebits;

  const ccRepaymentCredits = scopedRows.filter((r) => {
    if (r.type !== 'credit') return false;
    if (hasRangeFilter && (r.timestamp < activeStart || r.timestamp > activeEnd)) return false;
    return (
      (r.categoryName ?? '').toLowerCase() === 'bills' &&
      analyticsRules.creditCardBillPaymentMerchant.test(r.merchant)
    );
  });

  const ccRepaymentTransactions = ccRepaymentCredits
    .map((r, i) => toDetailItemFromInsightRow(r, -(i + 1)))
    .sort((a, b) => b.timestamp - a.timestamp);

  // 1. Standard Subscription Analysis: prioritizes explicit Subscriptions category,
  //    OTT/SaaS/Cloud/AI/Membership merchants, and AutoPay / E-Mandate SMS alerts,
  //    enriched with cadence analysis (Monthly / Weekly / Quarterly / Yearly) across multi-month history.
  const historyMerchantMap = new Map<
    string,
    {
      displayName: string;
      categoryName: string;
      categoryColor: string;
      hasExplicitSubCategory: boolean;
      hasKnownSubBrand: boolean;
      hasMandateSms: boolean;
      entries: Array<{ amount: number; timestamp: number }>;
      detailItems: TransactionDetailItem[];
    }
  >();

  allDebits.forEach((txn, idx) => {
    const key = txn.merchant.trim().toLowerCase();
    if (!key || skipRecurringMerchants.has(key)) return;
    if (analyticsRules.creditCardBillPaymentMerchant.test(key)) return;
    const catName = txn.categoryName ?? 'Other';
    const catLower = catName.toLowerCase();
    if (catLower === 'transfer' || catLower === 'salary') return;

    const isSubCat = catLower === 'subscriptions';
    const isKnownSub = analyticsRules.knownSubscriptionMerchant.test(txn.merchant);
    const isMandate = Boolean(
      txn.rawBody && analyticsRules.mandateOrSubscriptionSms.test(`${txn.merchant} ${txn.rawBody}`)
    );

    const detailItem = toDetailItemFromInsightRow(txn, -(idx + 10_000));
    const existing = historyMerchantMap.get(key) ?? {
      displayName: txn.merchant,
      categoryName: catName,
      categoryColor: txn.categoryColor ?? '#EC4899',
      hasExplicitSubCategory: false,
      hasKnownSubBrand: false,
      hasMandateSms: false,
      entries: [],
      detailItems: [],
    };
    if (isSubCat) {
      existing.hasExplicitSubCategory = true;
      existing.categoryName = catName;
      existing.categoryColor = txn.categoryColor ?? existing.categoryColor;
    }
    if (isKnownSub) existing.hasKnownSubBrand = true;
    if (isMandate) existing.hasMandateSms = true;
    existing.entries.push({ amount: txn.amount, timestamp: txn.timestamp });
    existing.detailItems.push(detailItem);
    historyMerchantMap.set(key, existing);
  });

  const recurringSubscriptions: RecurringSubscriptionItem[] = [];
  const subscriptionTransactions: Record<string, TransactionDetailItem[]> = {};

  for (const [key, m] of historyMerchantMap.entries()) {
    const isGenuineSubscription =
      m.hasExplicitSubCategory || m.hasKnownSubBrand || m.hasMandateSms;
    if (!isGenuineSubscription) continue;

    const sortedEntries = [...m.entries].sort((a, b) => b.timestamp - a.timestamp);
    const detected = detectSubscriptionCadence(sortedEntries);
    const inRange =
      !hasRangeFilter ||
      (detected
        ? detected.timestamps.some((ts) => ts >= activeStart && ts <= activeEnd)
        : sortedEntries.some((e) => e.timestamp >= activeStart && e.timestamp <= activeEnd));
    if (!inRange) continue;

    const latestEntry = sortedEntries[0];
    const cadenceLabel = detected
      ? detected.cadenceLabel
      : m.hasMandateSms
        ? 'AutoPay'
        : m.hasKnownSubBrand
          ? 'Monthly'
          : 'Subscription';

    const avgRecent =
      detected?.estimatedAmount ??
      Math.round(
        (sortedEntries.reduce((sum, e) => sum + e.amount, 0) / sortedEntries.length) * 100
      ) / 100;

    subscriptionTransactions[key] = [...m.detailItems].sort(
      (a, b) => b.timestamp - a.timestamp
    );

    recurringSubscriptions.push({
      merchant: m.displayName,
      estimatedAmount: avgRecent,
      cadenceLabel,
      occurrences: detected ? detected.occurrences : sortedEntries.length,
      categoryName: m.hasExplicitSubCategory ? m.categoryName : 'Subscriptions',
      categoryColor: m.hasExplicitSubCategory ? m.categoryColor : '#EC4899',
      lastPaidAt: detected ? detected.lastPaidAt : latestEntry.timestamp,
    });
  }
  recurringSubscriptions.sort((a, b) => b.estimatedAmount - a.estimatedAmount);

  // 2. Top Merchants + clickable transaction lists (scoped to selected filter/date preset)
  const topMerchantMap = new Map<
    string,
    {
      displayName: string;
      total: number;
      count: number;
      lastTs: number;
      categoryCounts: Map<string, number>;
      items: TransactionDetailItem[];
    }
  >();

  const channelMap = new Map<
    string,
    {
      key: string;
      label: string;
      subtitle: string;
      color: string;
      total: number;
      count: number;
      items: TransactionDetailItem[];
    }
  >();

  let totalRangeSpend = 0;

  rangeDebits.forEach((txn, idx) => {
    const detailItem = toDetailItemFromInsightRow(txn, -(idx + 1));
    totalRangeSpend += txn.amount;

    const mKey = txn.merchant.trim().toLowerCase() || 'miscellaneous';
    const mGroup = topMerchantMap.get(mKey) ?? {
      displayName: txn.merchant.trim() || 'Miscellaneous',
      total: 0,
      count: 0,
      lastTs: 0,
      categoryCounts: new Map<string, number>(),
      items: [],
    };
    mGroup.total += txn.amount;
    mGroup.count++;
    mGroup.lastTs = Math.max(mGroup.lastTs, txn.timestamp);
    const catLabel = txn.categoryName ?? 'Other';
    mGroup.categoryCounts.set(catLabel, (mGroup.categoryCounts.get(catLabel) ?? 0) + 1);
    mGroup.items.push(detailItem);
    topMerchantMap.set(mKey, mGroup);

    const ch = resolveSpendChannel(txn);
    const cGroup = channelMap.get(ch.key) ?? {
      ...ch,
      total: 0,
      count: 0,
      items: [],
    };
    cGroup.total += txn.amount;
    cGroup.count++;
    cGroup.items.push(detailItem);
    channelMap.set(ch.key, cGroup);
  });

  const sortedMerchantGroups = Array.from(topMerchantMap.values()).sort(
    (a, b) => b.total - a.total
  );

  const merchantTransactions: Record<string, TransactionDetailItem[]> = {};
  const topMerchants: MerchantSummary[] = sortedMerchantGroups
    .slice(0, appConfig.analytics.dashboardTopMerchantsLimit)
    .map((m) => {
    let topCategory = 'Other';
    let topCatVotes = -1;
    for (const [name, votes] of m.categoryCounts.entries()) {
      if (votes > topCatVotes) {
        topCatVotes = votes;
        topCategory = name;
      }
    }
    const key = m.displayName.trim().toLowerCase();
    merchantTransactions[key] = [...m.items].sort((a, b) => b.timestamp - a.timestamp);
    return {
      merchant: m.displayName,
      totalSpent: Math.round(m.total * 100) / 100,
      count: m.count,
      lastTimestamp: m.lastTs,
      categoryName: topCategory,
    };
    });

  const channelTransactions: Record<string, TransactionDetailItem[]> = {};
  const spendChannels: SpendChannelBreakdownItem[] = Array.from(channelMap.values())
    .sort((a, b) => b.total - a.total)
    .map((ch) => {
      channelTransactions[ch.key] = [...ch.items].sort((a, b) => b.timestamp - a.timestamp);
      return {
        key: ch.key,
        label: ch.label,
        subtitle: ch.subtitle,
        totalSpent: Math.round(ch.total * 100) / 100,
        count: ch.count,
        sharePercent: totalRangeSpend > 0 ? Math.round((ch.total / totalRangeSpend) * 100) : 0,
        color: ch.color,
      };
    });

  // 3. Period vs Previous Period Category Comparison
  const curCatMap = new Map<number, number>();
  const prevCatMap = new Map<number, number>();

  for (const txn of allDebits) {
    if (!txn.categoryId) continue;
    if (txn.timestamp >= activeStart && txn.timestamp <= activeEnd) {
      curCatMap.set(txn.categoryId, (curCatMap.get(txn.categoryId) ?? 0) + txn.amount);
    } else if (txn.timestamp >= prevStart && txn.timestamp <= prevEnd) {
      prevCatMap.set(txn.categoryId, (prevCatMap.get(txn.categoryId) ?? 0) + txn.amount);
    }
  }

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

  const creditCardRepaymentsTotal =
    Math.round(ccRepaymentCredits.reduce((sum, r) => sum + r.amount, 0) * 100) / 100;

  return {
    insights: {
      topMerchants,
      recurringSubscriptions,
      categoryComparisons,
      spendChannels,
      creditCardRepaymentsTotal,
      creditCardRepaymentsCount: ccRepaymentCredits.length,
    },
    merchantTransactions,
    subscriptionTransactions,
    channelTransactions,
    ccRepaymentTransactions,
  };
}

export function buildLedgerInsights(
  debits: InsightDebitRow[],
  allCats: Array<{ id: number; name: string; color: string }>,
  nowOrOptions: number | LedgerInsightsFilterOptions = Date.now()
): InsightsSummary {
  const opts: LedgerInsightsFilterOptions =
    typeof nowOrOptions === 'number' ? { now: nowOrOptions } : nowOrOptions;
  return buildRichLedgerInsights(debits, allCats, opts).insights;
}

export function useLiveLedgerInsights(
  enabled: boolean,
  filters: LedgerInsightsFilterOptions = {}
): {
  insights: InsightsSummary;
  merchantTransactions: Record<string, TransactionDetailItem[]>;
  subscriptionTransactions: Record<string, TransactionDetailItem[]>;
  channelTransactions: Record<string, TransactionDetailItem[]>;
  ccRepaymentTransactions: TransactionDetailItem[];
  isLoading: boolean;
} {
  const dataVersion = useAppStore((s) => s.dataVersion);
  const [rawData, setRawData] = useState<{
    rows: InsightDebitRow[];
    allCats: Array<{ id: number; name: string; color: string }>;
  } | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setIsLoading(true);

    const load = () => {
      Promise.all([
        db
          .select({
            id: transactions.id,
            merchant: transactions.merchant,
            amount: transactions.amount,
            currency: transactions.currency,
            type: transactions.type,
            timestamp: transactions.timestamp,
            isExcluded: transactions.isExcluded,
            categoryId: transactions.categoryId,
            categoryName: categories.name,
            categoryIcon: categories.icon,
            categoryColor: categories.color,
            accountId: transactions.accountId,
            bankName: accounts.bankName,
            accountLast4: accounts.last4Digits,
            paymentMethod: transactions.paymentMethod,
            referenceId: transactions.referenceId,
            notes: transactions.notes,
            rawMessageId: transactions.rawMessageId,
            rawBody: rawMessages.body,
          })
          .from(transactions)
          .leftJoin(categories, eq(transactions.categoryId, categories.id))
          .leftJoin(accounts, eq(transactions.accountId, accounts.id))
          .leftJoin(rawMessages, eq(transactions.rawMessageId, rawMessages.id))
          .orderBy(desc(transactions.timestamp)),
        db
          .select({
            id: categories.id,
            name: categories.name,
            color: categories.color,
          })
          .from(categories),
      ])
        .then(([rows, allCats]) => {
          if (cancelled) return;
          setRawData({ rows, allCats });
          setIsLoading(false);
        })
        .catch(() => {
          if (!cancelled) setIsLoading(false);
        });
    };

    load();
    const listener = addDatabaseChangeListener(({ tableName }) => {
      if (
        !cancelled &&
        (tableName === 'transactions' || tableName === 'categories' || tableName === 'accounts')
      ) {
        load();
      }
    });

    return () => {
      cancelled = true;
      listener?.remove();
    };
  }, [enabled, dataVersion]);

  const computed = useMemo<RichInsightsResult>(() => {
    if (!rawData) {
      return {
        insights: {
          topMerchants: [],
          recurringSubscriptions: [],
          categoryComparisons: [],
          spendChannels: [],
          creditCardRepaymentsTotal: 0,
          creditCardRepaymentsCount: 0,
        },
        merchantTransactions: {},
        subscriptionTransactions: {},
        channelTransactions: {},
        ccRepaymentTransactions: [],
      };
    }
    return buildRichLedgerInsights(rawData.rows, rawData.allCats, filters);
  }, [
    rawData,
    filters.startDate,
    filters.endDate,
    filters.accountId,
    filters.includeExcluded,
  ]);

  return {
    insights: computed.insights,
    merchantTransactions: computed.merchantTransactions,
    subscriptionTransactions: computed.subscriptionTransactions,
    channelTransactions: computed.channelTransactions,
    ccRepaymentTransactions: computed.ccRepaymentTransactions,
    isLoading,
  };
}

export function useLiveCalendarMonthTransactions(
  year: number,
  month: number,
  enabled: boolean
): TransactionDetailItem[] {
  const dataVersion = useAppStore((s) => s.dataVersion);
  const [items, setItems] = useState<TransactionDetailItem[]>([]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const monthStart = new Date(year, month, 1, 0, 0, 0, 0).getTime();
    const monthEnd = new Date(year, month + 1, 0, 23, 59, 59, 999).getTime();

    const load = () => {
      db.select({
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
        selfTransferStatus: transactions.selfTransferStatus,
        notes: transactions.notes,
        rawMessageId: transactions.rawMessageId,
      })
        .from(transactions)
        .leftJoin(categories, eq(transactions.categoryId, categories.id))
        .leftJoin(accounts, eq(transactions.accountId, accounts.id))
        .where(and(gte(transactions.timestamp, monthStart), lte(transactions.timestamp, monthEnd)))
        .orderBy(desc(transactions.timestamp))
        .then((rows) => {
          if (!cancelled) setItems(rows.map(mapJoinedTransactionRow));
        })
        .catch(() => {});
    };

    load();
    const listener = addDatabaseChangeListener(({ tableName }) => {
      if (
        !cancelled &&
        (tableName === 'transactions' || tableName === 'categories' || tableName === 'accounts')
      ) {
        load();
      }
    });

    return () => {
      cancelled = true;
      listener?.remove();
    };
  }, [year, month, enabled, dataVersion]);

  return items;
}


export interface ConversationThreadItem {
  threadAddress: string;
  displayAddress: string;
  latestMessage: RawMessageRow;
  unreadCount: number;
  messageCount: number;
  buckets: MessageBucket[];
}

export interface GroupedThreadRowInput {
  id: number;
  source: 'sms' | 'mms' | 'notification';
  sender: string;
  threadAddress: string | null;
  direction: 'inbound' | 'outbound';
  deliveryStatus: 'received' | 'sending' | 'sent' | 'delivered' | 'failed';
  body: string;
  mediaUri: string | null;
  mediaMimeType: string | null;
  receivedAt: number;
  bucket: MessageBucket;
  isParsed: boolean;
  isRead: boolean;
  otpCode: string | null;
  billAmount: number | null;
  billDueDate: string | null;
  isArchived: boolean;
  isStarred?: boolean;
  systemSmsId: string | null;
  fingerprint: string | null;
  messageCount: number;
  unreadCount: number;
  bucketsCsv: string | null;
}

const VALID_BUCKETS = new Set<MessageBucket>([
  'personal',
  'transaction',
  'otp',
  'bill',
  'promo',
]);

function parseBucketsCsv(csv: string | null | undefined, fallback: MessageBucket): MessageBucket[] {
  if (!csv) return [fallback];
  const parsed = csv
    .split(',')
    .map((part) => part.trim() as MessageBucket)
    .filter((b) => VALID_BUCKETS.has(b));
  return parsed.length > 0 ? parsed : [fallback];
}

/**
 * Normalizes and merges a bounded SQLite page of grouped thread rows into list items.
 * Kept pure so only the active page (e.g. 25 rows initially) is processed in JS memory.
 */
export function mergeGroupedThreadRows(
  groupedRows: GroupedThreadRowInput[]
): ConversationThreadItem[] {
  const mergedMap = new Map<
    string,
    ConversationThreadItem & { bucketSet: Set<MessageBucket> }
  >();

  for (const row of groupedRows) {
    const msgCount = Number(row.messageCount || 0);
    const addr = row.threadAddress || normalizeThreadAddress(row.sender);
    const unread = Number(row.unreadCount || 0);
    const rowBuckets = parseBucketsCsv(row.bucketsCsv, row.bucket);
    const latestMessage: RawMessageRow = {
      id: row.id,
      source: row.source,
      sender: row.sender,
      threadAddress: row.threadAddress ?? addr,
      direction: row.direction,
      deliveryStatus: row.deliveryStatus,
      body: row.body,
      mediaUri: row.mediaUri,
      mediaMimeType: row.mediaMimeType,
      receivedAt: Number(row.receivedAt || 0),
      bucket: row.bucket,
      isParsed: Boolean(row.isParsed),
      isRead: Boolean(row.isRead),
      otpCode: row.otpCode,
      billAmount: row.billAmount,
      billDueDate: row.billDueDate,
      isArchived: Boolean(row.isArchived),
      isStarred: Boolean(row.isStarred),
      systemSmsId: row.systemSmsId,
      fingerprint: row.fingerprint,
    };

    const existing = mergedMap.get(addr);
    if (!existing) {
      mergedMap.set(addr, {
        threadAddress: addr,
        displayAddress: row.sender,
        latestMessage,
        unreadCount: unread,
        messageCount: msgCount,
        buckets: rowBuckets,
        bucketSet: new Set(rowBuckets),
      });
    } else {
      existing.unreadCount += unread;
      existing.messageCount += msgCount;
      for (const b of rowBuckets) existing.bucketSet.add(b);
      existing.buckets = Array.from(existing.bucketSet);
      if (latestMessage.receivedAt > existing.latestMessage.receivedAt) {
        existing.latestMessage = latestMessage;
        existing.displayAddress = row.sender;
      }
    }
  }

  return Array.from(mergedMap.values())
    .sort((a, b) => b.latestMessage.receivedAt - a.latestMessage.receivedAt)
    .map(({ bucketSet: _bucketSet, ...item }) => item);
}

export function sortPinnedThreadsFirst(
  items: ConversationThreadItem[],
  pinnedThreads: string[]
): ConversationThreadItem[] {
  if (pinnedThreads.length === 0 || items.length === 0) return items;
  const pinnedOrder = new Map<string, number>();
  pinnedThreads.forEach((addr, idx) => {
    const norm = normalizeThreadAddress(addr) || addr.trim();
    if (norm && !pinnedOrder.has(norm)) {
      pinnedOrder.set(norm, idx);
    }
  });

  return [...items].sort((a, b) => {
    const aNorm = normalizeThreadAddress(a.threadAddress) || a.threadAddress;
    const bNorm = normalizeThreadAddress(b.threadAddress) || b.threadAddress;
    const aRank = pinnedOrder.get(aNorm);
    const bRank = pinnedOrder.get(bNorm);
    if (aRank !== undefined && bRank !== undefined) {
      return aRank - bRank;
    }
    if (aRank !== undefined) return -1;
    if (bRank !== undefined) return 1;
    return b.latestMessage.receivedAt - a.latestMessage.receivedAt;
  });
}

function buildFilterWhere(filter: MessageFilterCategory): SQL | undefined {
  switch (filter) {
    case 'personal':
      return eq(rawMessages.bucket, 'personal');
    case 'finance':
      return inArray(rawMessages.bucket, ['transaction', 'bill']);
    case 'otp':
      return eq(rawMessages.bucket, 'otp');
    case 'promo':
      return eq(rawMessages.bucket, 'promo');
    default:
      return undefined;
  }
}

export function findMatchingContactAddresses(
  contactNames: Record<string, string>,
  trimmedSearch: string
): string[] {
  if (!trimmedSearch) return [];
  const matches: string[] = [];
  const seen = new Set<string>();
  for (const [addr, name] of Object.entries(contactNames)) {
    if (name.toLowerCase().includes(trimmedSearch)) {
      const normalized = normalizeThreadAddress(addr);
      if (!seen.has(normalized)) {
        seen.add(normalized);
        matches.push(normalized);
        if (matches.length >= appConfig.db.contactAddressSearchLimit) break;
      }
      if (addr !== normalized && !seen.has(addr)) {
        seen.add(addr);
        matches.push(addr);
        if (matches.length >= appConfig.db.contactAddressSearchLimit) break;
      }
    }
  }
  return matches;
}

export function useLiveConversationThreads(
  filter: MessageFilterCategory,
  search: string,
  contactNames: Record<string, string> = {},
  limit = appConfig.db.threadsPageSize,
  pinnedThreads: string[] = []
) {
  const messageVersion = useAppStore((s) => s.messageVersion);
  const trimmedSearch = search.trim().toLowerCase();

  const matchingContactAddrs = useMemo(
    () => findMatchingContactAddresses(contactNames, trimmedSearch),
    [contactNames, trimmedSearch]
  );

  const contactAddrKey = useMemo(
    () => matchingContactAddrs.join('\n'),
    [matchingContactAddrs]
  );
  const pinnedKey = useMemo(() => pinnedThreads.join('\n'), [pinnedThreads]);

  const whereClause = useMemo(() => {
    const bucketWhere = buildFilterWhere(filter);
    if (!trimmedSearch) return bucketWhere;

    const searchParts: SQL[] = [
      sql`instr(lower(${rawMessages.body}), ${trimmedSearch}) > 0`,
      sql`instr(lower(${rawMessages.sender}), ${trimmedSearch}) > 0`,
      sql`instr(lower(coalesce(${rawMessages.threadAddress}, '')), ${trimmedSearch}) > 0`,
    ];
    if (matchingContactAddrs.length > 0) {
      searchParts.push(inArray(rawMessages.threadAddress, matchingContactAddrs));
    }

    const searchWhere = or(...searchParts);
    return bucketWhere && searchWhere ? and(bucketWhere, searchWhere) : searchWhere ?? bucketWhere;
  }, [filter, trimmedSearch, matchingContactAddrs]);

  const baseQueryKey = `${messageVersion}:${filter}:${trimmedSearch}:${contactAddrKey}`;
  const queryKey = `${baseQueryKey}:${limit}:${pinnedKey}`;

  // O(1) existence check avoids scanning or holding all 1000+ messages in JS memory.
  const { data: anyMessageRow, updatedAt: countUpdatedAt } = useLiveQuery(
    db.select({ id: rawMessages.id }).from(rawMessages).limit(1),
    [messageVersion]
  );

  // Lightweight per-filter initial-page cache (max 25 rows per visited chip, cleared on DB changes).
  const initialPageCacheRef = useRef<{
    version: number;
    pages: Map<MessageFilterCategory, ConversationThreadItem[]>;
  }>({
    version: messageVersion,
    pages: new Map(),
  });

  if (initialPageCacheRef.current.version !== messageVersion) {
    initialPageCacheRef.current = {
      version: messageVersion,
      pages: new Map(),
    };
  }

  const [resolvedResult, setResolvedResult] = useState<{
    baseKey: string;
    key: string;
    items: ConversationThreadItem[];
    hasMore: boolean;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const targetBaseKey = baseQueryKey;
    const targetKey = queryKey;
    const targetLimit = limit;

    const executeQuery = () => {
      if (filter === 'fav') {
        setResolvedResult({
          baseKey: targetBaseKey,
          key: targetKey,
          items: [],
          hasMore: false,
        });
        return;
      }

      const selectCols = {
        id: rawMessages.id,
        source: rawMessages.source,
        sender: rawMessages.sender,
        threadAddress: rawMessages.threadAddress,
        direction: rawMessages.direction,
        deliveryStatus: rawMessages.deliveryStatus,
        body: rawMessages.body,
        mediaUri: rawMessages.mediaUri,
        mediaMimeType: rawMessages.mediaMimeType,
        receivedAt: sql<number>`max(${rawMessages.receivedAt})`,
        bucket: rawMessages.bucket,
        isParsed: rawMessages.isParsed,
        isRead: rawMessages.isRead,
        otpCode: rawMessages.otpCode,
        billAmount: rawMessages.billAmount,
        billDueDate: rawMessages.billDueDate,
        isArchived: rawMessages.isArchived,
        isStarred: rawMessages.isStarred,
        systemSmsId: rawMessages.systemSmsId,
        fingerprint: rawMessages.fingerprint,
        messageCount: sql<number>`count(*)`,
        unreadCount: sql<number>`coalesce(sum(case when ${rawMessages.isRead} = 0 then 1 else 0 end), 0)`,
        bucketsCsv: sql<string>`group_concat(distinct ${rawMessages.bucket})`,
      };

      const mainQuery = db
        .select(selectCols)
        .from(rawMessages)
        .where(whereClause)
        .groupBy(rawMessages.threadAddress)
        .orderBy(desc(sql`max(${rawMessages.receivedAt})`))
        .limit(targetLimit);

      const pinnedWhere =
        pinnedThreads.length > 0 && !trimmedSearch && filter === 'all'
          ? inArray(rawMessages.threadAddress, pinnedThreads)
          : null;

      const pinnedQuery = pinnedWhere
        ? db
            .select(selectCols)
            .from(rawMessages)
            .where(pinnedWhere)
            .groupBy(rawMessages.threadAddress)
        : Promise.resolve([]);

      Promise.all([mainQuery, pinnedQuery])
        .then(([rows, pinnedRows]) => {
          if (cancelled) return;
          const rawList = rows as GroupedThreadRowInput[];
          const combinedRaw = [...rawList, ...(pinnedRows as GroupedThreadRowInput[])];
          const items = sortPinnedThreadsFirst(
            mergeGroupedThreadRows(combinedRaw),
            pinnedThreads
          );
          if (!trimmedSearch && targetLimit <= appConfig.db.threadsPageSize) {
            initialPageCacheRef.current.pages.set(filter, items);
          }
          setResolvedResult({
            baseKey: targetBaseKey,
            key: targetKey,
            items,
            hasMore: rawList.length >= targetLimit,
          });
        })
        .catch(() => {});
    };

    executeQuery();

    const listener = addDatabaseChangeListener(({ tableName }) => {
      if (tableName === 'raw_messages' && !cancelled) {
        initialPageCacheRef.current.pages.clear();
        executeQuery();
      }
    });

    return () => {
      cancelled = true;
      listener?.remove();
    };
  }, [baseQueryKey, queryKey, whereClause, limit, filter, trimmedSearch, pinnedThreads]);

  const cachedInitialPage =
    !trimmedSearch && limit <= appConfig.db.threadsPageSize
      ? initialPageCacheRef.current.pages.get(filter)
      : undefined;

  const isExactResolved = resolvedResult?.key === queryKey;
  const isSameBaseResolved = resolvedResult?.baseKey === baseQueryKey;

  const activeItems = isExactResolved
    ? resolvedResult.items
    : isSameBaseResolved
      ? resolvedResult.items
      : cachedInitialPage ?? resolvedResult?.items ?? [];

  const hasMore = isExactResolved
    ? resolvedResult.hasMore
    : isSameBaseResolved
      ? resolvedResult.hasMore
      : cachedInitialPage
        ? cachedInitialPage.length >= appConfig.db.threadsPageSize
        : false;

  const isLoading = !isExactResolved && !isSameBaseResolved && !cachedInitialPage;
  const isLoadingMore = !isExactResolved && isSameBaseResolved;
  const totalMessageCount = !countUpdatedAt ? 1 : anyMessageRow.length;

  return {
    threads: activeItems,
    totalMessageCount,
    hasMore,
    isLoading,
    isLoadingMore,
  };
}

export interface ChatThreadMessageItem {
  id: number;
  direction: 'inbound' | 'outbound';
  deliveryStatus: 'received' | 'sending' | 'sent' | 'delivered' | 'failed';
  body: string;
  mediaUri: string | null;
  receivedAt: number;
  otpCode: string | null;
  isRead: boolean;
  isStarred: boolean;
  timeLabel: string;
}

export interface FavoriteMessageItem {
  id: number;
  sender: string;
  threadAddress: string;
  direction: 'inbound' | 'outbound';
  deliveryStatus: 'received' | 'sending' | 'sent' | 'delivered' | 'failed';
  body: string;
  mediaUri: string | null;
  receivedAt: number;
  bucket: MessageBucket;
  otpCode: string | null;
  isStarred: boolean;
}

export interface LiveChatThreadResult {
  messages: ChatThreadMessageItem[];
  hasMore: boolean;
  hasUnread: boolean;
  isLoading: boolean;
  isLoadingMore: boolean;
}

interface RawChatThreadProjectedRow {
  id: number;
  direction: 'inbound' | 'outbound';
  deliveryStatus: 'received' | 'sending' | 'sent' | 'delivered' | 'failed';
  body: string;
  mediaUri: string | null;
  receivedAt: number;
  otpCode: string | null;
  isRead: boolean;
  isStarred: boolean;
}

interface ChatThreadCacheEntry {
  version: number;
  items: ChatThreadMessageItem[];
  hasMore: boolean;
}

const chatThreadPageCache = new Map<string, ChatThreadCacheEntry>();
const inFlightChatPrefetches = new Map<string, Promise<void>>();

function touchChatThreadCache(key: string, entry: ChatThreadCacheEntry): void {
  if (chatThreadPageCache.has(key)) {
    chatThreadPageCache.delete(key);
  }
  chatThreadPageCache.set(key, entry);
  if (chatThreadPageCache.size > appConfig.db.chatThreadCacheMax) {
    const oldestKey = chatThreadPageCache.keys().next().value;
    if (oldestKey !== undefined) {
      chatThreadPageCache.delete(oldestKey);
    }
  }
}

export function buildChatThreadWhere(rawTarget: string, normalizedTarget: string): SQL | undefined {
  if (!normalizedTarget && !rawTarget) return undefined;
  if (!rawTarget || rawTarget === normalizedTarget) {
    return eq(rawMessages.threadAddress, normalizedTarget);
  }
  return inArray(rawMessages.threadAddress, [normalizedTarget, rawTarget]);
}

/**
 * Preserves existing row object references across live refreshes so React.memo
 * skips re-rendering unchanged message bubbles when unread status or tail pages update.
 */
export function reconcileChatThreadRows(
  prevItems: ChatThreadMessageItem[],
  nextItems: ChatThreadMessageItem[]
): ChatThreadMessageItem[] {
  if (prevItems.length === 0 || nextItems.length === 0) return nextItems;
  const prevById = new Map<number, ChatThreadMessageItem>();
  for (let i = 0; i < prevItems.length; i++) {
    prevById.set(prevItems[i].id, prevItems[i]);
  }

  let anyChanged = prevItems.length !== nextItems.length;
  const stabilized = nextItems.map((item, idx) => {
    const prev = prevById.get(item.id);
    if (
      prev &&
      prev.receivedAt === item.receivedAt &&
      prev.body === item.body &&
      prev.deliveryStatus === item.deliveryStatus &&
      prev.mediaUri === item.mediaUri &&
      prev.otpCode === item.otpCode &&
      prev.direction === item.direction &&
      prev.isRead === item.isRead &&
      prev.isStarred === item.isStarred
    ) {
      if (prevItems[idx] !== prev) anyChanged = true;
      return prev;
    }
    anyChanged = true;
    return item;
  });

  return anyChanged ? stabilized : prevItems;
}

export function formatChatThreadRows(
  rows: RawChatThreadProjectedRow[],
  limit: number,
  prevItems: ChatThreadMessageItem[] = []
): { items: ChatThreadMessageItem[]; hasMore: boolean } {
  const hasMore = rows.length > limit;
  const sliced = hasMore ? rows.slice(0, limit) : rows;
  const mapped: ChatThreadMessageItem[] = sliced.map((r) => ({
    id: r.id,
    direction: r.direction,
    deliveryStatus: r.deliveryStatus,
    body: r.body,
    mediaUri: r.mediaUri,
    receivedAt: r.receivedAt,
    otpCode: r.otpCode,
    isRead: r.isRead,
    isStarred: Boolean(r.isStarred),
    timeLabel: formatTimeOnly(r.receivedAt),
  }));
  return {
    items: reconcileChatThreadRows(prevItems, mapped),
    hasMore,
  };
}

async function queryChatThreadRows(
  rawTarget: string,
  normalizedTarget: string,
  limit: number
): Promise<RawChatThreadProjectedRow[]> {
  const where = buildChatThreadWhere(rawTarget, normalizedTarget);
  if (!where) return [];
  const rows = await db
    .select({
      id: rawMessages.id,
      direction: rawMessages.direction,
      deliveryStatus: rawMessages.deliveryStatus,
      body: rawMessages.body,
      mediaUri: rawMessages.mediaUri,
      receivedAt: rawMessages.receivedAt,
      otpCode: rawMessages.otpCode,
      isRead: rawMessages.isRead,
      isStarred: rawMessages.isStarred,
    })
    .from(rawMessages)
    .where(where)
    .orderBy(desc(rawMessages.receivedAt))
    .limit(limit + 1);
  return rows as RawChatThreadProjectedRow[];
}

/**
 * Warms the initial configured page of a chat thread while the screen transition plays,
 * eliminating empty flash when opening any conversation.
 */
export function prefetchChatThread(threadAddress: string): void {
  const rawTarget = threadAddress.trim();
  if (!rawTarget) return;
  const normalizedTarget = normalizeThreadAddress(rawTarget);
  const cacheKey = normalizedTarget || rawTarget;
  const version = useAppStore.getState().messageVersion;
  const cached = chatThreadPageCache.get(cacheKey);
  if (cached && cached.version === version) return;

  const inflightKey = `${version}:${cacheKey}`;
  if (inFlightChatPrefetches.has(inflightKey)) return;

  const task = queryChatThreadRows(rawTarget, normalizedTarget, appConfig.db.chatPageSize)
    .then((rows) => {
      const { items, hasMore } = formatChatThreadRows(rows, appConfig.db.chatPageSize);
      if (useAppStore.getState().messageVersion === version) {
        touchChatThreadCache(cacheKey, { version, items, hasMore });
      }
    })
    .catch(() => {})
    .finally(() => {
      inFlightChatPrefetches.delete(inflightKey);
    });

  inFlightChatPrefetches.set(inflightKey, task);
}

export function useLiveChatThread(
  threadAddress: string,
  limit = appConfig.db.chatPageSize
): LiveChatThreadResult {
  const messageVersion = useAppStore((s) => s.messageVersion);
  const rawTarget = threadAddress.trim();
  const normalizedTarget = useMemo(
    () => (rawTarget ? normalizeThreadAddress(rawTarget) : ''),
    [rawTarget]
  );
  const cacheKey = normalizedTarget || rawTarget;
  const queryKey = `${messageVersion}:${cacheKey}:${limit}`;

  const cachedEntry = cacheKey ? chatThreadPageCache.get(cacheKey) : undefined;
  const validInitialCache =
    cachedEntry && cachedEntry.version === messageVersion ? cachedEntry : undefined;

  const [resolved, setResolved] = useState<{
    cacheKey: string;
    key: string;
    items: ChatThreadMessageItem[];
    hasMore: boolean;
  } | null>(() =>
    validInitialCache
      ? {
          cacheKey,
          key: `${messageVersion}:${cacheKey}:${appConfig.db.chatPageSize}`,
          items: validInitialCache.items,
          hasMore: validInitialCache.hasMore,
        }
      : null
  );

  const itemsStateRef = useRef<{ cacheKey: string; items: ChatThreadMessageItem[] }>({
    cacheKey,
    items: validInitialCache?.items ?? [],
  });

  useEffect(() => {
    if (!cacheKey) return;
    let cancelled = false;
    const targetCacheKey = cacheKey;
    const targetKey = queryKey;
    const targetVersion = messageVersion;
    const targetLimit = limit;

    const executeQuery = () => {
      queryChatThreadRows(rawTarget, normalizedTarget, targetLimit)
        .then((rows) => {
          if (cancelled) return;
          const prevForStabilize =
            itemsStateRef.current.cacheKey === targetCacheKey
              ? itemsStateRef.current.items
              : [];
          const { items, hasMore } = formatChatThreadRows(rows, targetLimit, prevForStabilize);
          itemsStateRef.current = { cacheKey: targetCacheKey, items };
          if (targetLimit <= appConfig.db.chatPageSize) {
            touchChatThreadCache(targetCacheKey, {
              version: targetVersion,
              items,
              hasMore,
            });
          }
          setResolved({
            cacheKey: targetCacheKey,
            key: targetKey,
            items,
            hasMore,
          });
        })
        .catch(() => {});
    };

    executeQuery();

    const listener = addDatabaseChangeListener(({ tableName }) => {
      if (tableName === 'raw_messages' && !cancelled) {
        chatThreadPageCache.delete(targetCacheKey);
        executeQuery();
      }
    });

    return () => {
      cancelled = true;
      listener?.remove();
    };
  }, [cacheKey, queryKey, messageVersion, rawTarget, normalizedTarget, limit]);

  const isExactResolved = resolved?.key === queryKey;
  const isSameThreadResolved = resolved?.cacheKey === cacheKey;

  const activeItems = useMemo(() => {
    if (isExactResolved || isSameThreadResolved) {
      return resolved!.items;
    }
    return validInitialCache?.items ?? [];
  }, [isExactResolved, isSameThreadResolved, resolved, validInitialCache]);

  const hasMore = isExactResolved
    ? resolved!.hasMore
    : isSameThreadResolved
      ? resolved!.hasMore
      : validInitialCache?.hasMore ?? false;

  const isLoading = !isExactResolved && !isSameThreadResolved && !validInitialCache;
  const isLoadingMore = !isExactResolved && (isSameThreadResolved || Boolean(validInitialCache));
  const hasUnread = useMemo(
    () => activeItems.some((m) => !m.isRead),
    [activeItems]
  );

  return {
    messages: activeItems,
    hasMore,
    hasUnread,
    isLoading,
    isLoadingMore,
  };
}

/**
 * Queries starred ("Fav") individual SMS messages via `raw_messages_starred_idx`
 * so the Messages tab reveals the Fav tab whenever ≥ 1 favorite exists.
 */
export function useLiveFavoriteMessages(limit = appConfig.db.favoriteMessagesLimit) {
  const messageVersion = useAppStore((s) => s.messageVersion);
  const [state, setState] = useState<{
    messages: FavoriteMessageItem[];
    isLoading: boolean;
  }>({ messages: [], isLoading: true });

  useEffect(() => {
    let cancelled = false;

    const executeQuery = () => {
      db.select({
        id: rawMessages.id,
        sender: rawMessages.sender,
        threadAddress: rawMessages.threadAddress,
        direction: rawMessages.direction,
        deliveryStatus: rawMessages.deliveryStatus,
        body: rawMessages.body,
        mediaUri: rawMessages.mediaUri,
        receivedAt: rawMessages.receivedAt,
        bucket: rawMessages.bucket,
        otpCode: rawMessages.otpCode,
        isStarred: rawMessages.isStarred,
      })
        .from(rawMessages)
        .where(eq(rawMessages.isStarred, true))
        .orderBy(desc(rawMessages.receivedAt))
        .limit(limit)
        .then((rows) => {
          if (cancelled) return;
          const mapped: FavoriteMessageItem[] = rows.map((r) => ({
            id: r.id,
            sender: r.sender,
            threadAddress: r.threadAddress || normalizeThreadAddress(r.sender),
            direction: r.direction,
            deliveryStatus: r.deliveryStatus,
            body: r.body,
            mediaUri: r.mediaUri,
            receivedAt: r.receivedAt,
            bucket: r.bucket,
            otpCode: r.otpCode,
            isStarred: Boolean(r.isStarred),
          }));
          setState({ messages: mapped, isLoading: false });
        })
        .catch(() => {
          if (!cancelled) setState((prev) => ({ ...prev, isLoading: false }));
        });
    };

    executeQuery();

    const listener = addDatabaseChangeListener(({ tableName }) => {
      if (tableName === 'raw_messages' && !cancelled) {
        executeQuery();
      }
    });

    return () => {
      cancelled = true;
      listener?.remove();
    };
  }, [messageVersion, limit]);

  return {
    messages: state.messages,
    count: state.messages.length,
    isLoading: state.isLoading,
  };
}

export interface SenderThreadGroup {
  sender: string;
  latestMessage: RawMessageRow;
  messages: RawMessageRow[];
  count: number;
}

export function useLiveTriageInbox(
  bucket: 'personal' | 'transaction' | 'otp' | 'bill' | 'promo',
  nowMs: number
) {
  const dataVersion = useAppStore((s) => s.dataVersion);
  const { data: allMessages } = useLiveQuery(
    db.select().from(rawMessages).orderBy(desc(rawMessages.receivedAt)),
    [dataVersion]
  );

  return useMemo(() => {
    const counts = { personal: 0, transaction: 0, otp: 0, bill: 0, promo: 0 };
    const filtered: RawMessageRow[] = [];
    const threadMap = new Map<string, RawMessageRow[]>();

    for (const m of allMessages) {
      if (m.bucket === 'otp') {
        if (
          !m.isArchived &&
          nowMs - m.receivedAt < appConfig.parser.otpExpirationMinutes * 60_000
        ) {
          counts.otp++;
        }
      } else {
        counts[m.bucket]++;
      }

      if (m.bucket === bucket) {
        filtered.push(m);
        const key = m.sender.trim();
        const list = threadMap.get(key) ?? [];
        list.push(m);
        threadMap.set(key, list);
      }
    }

    const senderThreads: SenderThreadGroup[] = Array.from(threadMap.entries()).map(
      ([sender, msgs]) => ({
        sender,
        latestMessage: msgs[0],
        messages: [...msgs].sort((a, b) => a.receivedAt - b.receivedAt),
        count: msgs.length,
      })
    );

    return {
      messages: filtered,
      counts,
      senderThreads,
    };
  }, [allMessages, bucket, nowMs]);
}
