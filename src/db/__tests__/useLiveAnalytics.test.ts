import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async () => null),
    setItem: vi.fn(async () => undefined),
    removeItem: vi.fn(async () => undefined),
  },
}));

vi.mock('expo-sqlite', () => ({
  openDatabaseSync: vi.fn(),
  addDatabaseChangeListener: vi.fn(() => ({ remove: vi.fn() })),
}));

vi.mock('drizzle-orm/expo-sqlite', () => ({
  drizzle: vi.fn(() => ({})),
  useLiveQuery: vi.fn(() => ({ data: [], updatedAt: undefined })),
}));

import { applyLocalConfigOverrides, resetRemoteConfig } from '../../config/remoteConfig';
import {
  buildDashboardSummaryFromWindow,
  buildLedgerInsights,
  buildRichLedgerInsights,
  formatChatThreadRows,
  reconcileChatThreadRows,
} from '../useLiveAnalytics';

describe('buildDashboardSummaryFromWindow', () => {
  it('computes monthly spend, delta vs previous month, exclusions, 14-day trend, categories, bill preview, and excludes Bills credits from income', () => {
    const now = new Date(2026, 10, 20, 14, 0, 0).getTime(); // Nov 20, 2026
    const todayNoon = new Date(2026, 10, 20, 12, 0, 0).getTime();
    const fiveDaysAgo = new Date(2026, 10, 15, 11, 0, 0).getTime();
    const prevMonthDay = new Date(2026, 9, 18, 10, 0, 0).getTime(); // Oct 18, 2026

    const summary = buildDashboardSummaryFromWindow({
      now,
      allCats: [
        { id: 1, name: 'Food', icon: 'Utensils', color: '#F97316', monthlyBudget: 3000 },
        { id: 2, name: 'Travel', icon: 'Car', color: '#3B82F6', monthlyBudget: 2000 },
        { id: 3, name: 'Bills', icon: 'Receipt', color: '#F59E0B', monthlyBudget: 5000 },
      ],
      allAccts: [
        {
          id: 1,
          bankName: 'HDFC',
          last4Digits: '4321',
          type: 'bank',
          currentBalance: 45000,
          updatedAt: todayNoon,
        },
      ],
      recentTransactions: [],
      latestBill: {
        id: 99,
        source: 'sms',
        sender: 'HDFC-CARD',
        body: 'Your HDFC Credit Card bill of Rs. 4,500 is due on 28 Nov 2026.',
        receivedAt: todayNoon,
        billAmount: 4500,
        billDueDate: '28 Nov 2026',
      },
      metricRows: [
        { amount: 600, type: 'debit', categoryId: 1, timestamp: todayNoon, isExcluded: false },
        { amount: 900, type: 'debit', categoryId: 2, timestamp: fiveDaysAgo, isExcluded: false },
        // Excluded row must not affect totals or category shares
        { amount: 5000, type: 'debit', categoryId: 1, timestamp: todayNoon, isExcluded: true },
        // Genuine salary/income row this month
        { amount: 25000, type: 'credit', categoryId: null, timestamp: fiveDaysAgo, isExcluded: false },
        // Credit card bill repayment confirmation (category Bills) must not inflate income
        { amount: 15000, type: 'credit', categoryId: 3, timestamp: todayNoon, isExcluded: false },
        // Previous month debit -> baseline = 1000 => delta +50%
        { amount: 1000, type: 'debit', categoryId: 1, timestamp: prevMonthDay, isExcluded: false },
      ],
    });

    expect(summary.monthSpend).toBe(1500);
    expect(summary.prevMonthSpend).toBe(1000);
    expect(summary.spendDeltaPercent).toBe(50);
    expect(summary.monthIncome).toBe(25000);
    expect(summary.transactionCount).toBe(2);
    expect(summary.totalMonthlyBudget).toBe(10000);
    expect(summary.budgetRemaining).toBe(8500);
    expect(summary.budgetUsedPercent).toBe(15);

    expect(summary.dailyTrend).toHaveLength(14);
    const trendTotal = summary.dailyTrend.reduce((acc, p) => acc + p.amount, 0);
    expect(trendTotal).toBe(1500);

    expect(summary.topCategories.map((c) => c.name)).toEqual(['Travel', 'Food']);
    expect(summary.topCategories[0]).toMatchObject({
      spent: 900,
      count: 1,
      sharePercent: 60,
    });
    expect(summary.topCategories[1]).toMatchObject({
      spent: 600,
      count: 1,
      sharePercent: 40,
    });

    expect(summary.nextBill).toMatchObject({
      id: 99,
      amount: 4500,
      dueDate: '28 Nov 2026',
    });
  });

  it('returns null delta when previous month has zero spend', () => {
    const now = new Date(2026, 10, 10, 12, 0, 0).getTime();
    const summary = buildDashboardSummaryFromWindow({
      now,
      allCats: [],
      allAccts: [],
      recentTransactions: [],
      latestBill: null,
      metricRows: [
        { amount: 250, type: 'debit', categoryId: null, timestamp: now, isExcluded: false },
      ],
    });

    expect(summary.monthSpend).toBe(250);
    expect(summary.prevMonthSpend).toBe(0);
    expect(summary.spendDeltaPercent).toBeNull();
    expect(summary.nextBill).toBeNull();
  });
});

describe('buildLedgerInsights & buildRichLedgerInsights', () => {
  it('uses the configured merchant pattern to identify known subscriptions', async () => {
    await resetRemoteConfig();
    const now = new Date(2026, 10, 25, 12, 0, 0).getTime();
    const row = {
      id: 1,
      merchant: 'ConfigCo',
      amount: 499,
      type: 'debit' as const,
      timestamp: now,
      categoryId: 1,
      categoryName: 'Food',
      categoryColor: '#10B981',
    };

    try {
      expect(
        buildRichLedgerInsights([row], [{ id: 1, name: 'Food', color: '#10B981' }], { now })
          .insights.recurringSubscriptions
      ).toHaveLength(0);

      await applyLocalConfigOverrides({
        analytics: { knownSubscriptionMerchantPattern: '\\bconfigco\\b' },
      });

      expect(
        buildRichLedgerInsights([row], [{ id: 1, name: 'Food', color: '#10B981' }], { now })
          .insights.recurringSubscriptions
      ).toMatchObject([{ merchant: 'ConfigCo', categoryName: 'Subscriptions' }]);
    } finally {
      await resetRemoteConfig();
    }
  });

  it('analyzes valid subscriptions via Subscriptions category, AutoPay mandates, and multi-month cadence while excluding irregular/discretionary charges', () => {
    const now = new Date(2026, 10, 25, 12, 0, 0).getTime(); // Nov 25, 2026
    const oct15 = new Date(2026, 9, 15, 10, 0, 0).getTime();
    const nov15 = new Date(2026, 10, 15, 10, 0, 0).getTime();
    const nov02 = new Date(2026, 10, 2, 10, 0, 0).getTime();
    const nov10 = new Date(2026, 10, 10, 10, 0, 0).getTime();
    const aug31 = new Date(2026, 7, 31, 10, 0, 0).getTime();
    const oct25 = new Date(2026, 9, 25, 10, 0, 0).getTime();

    const rich = buildRichLedgerInsights(
      [
        // True monthly recurring subscription (Oct 15 & Nov 15, consistent amount)
        {
          id: 1,
          merchant: 'Spotify',
          amount: 119,
          timestamp: oct15,
          categoryId: 1,
          categoryName: 'Subscriptions',
          categoryColor: '#EC4899',
        },
        {
          id: 2,
          merchant: 'spotify ',
          amount: 119,
          timestamp: nov15,
          categoryId: 1,
          categoryName: 'Subscriptions',
          categoryColor: '#EC4899',
        },
        // Same-month duplicate amount Food -> NOT a subscription
        {
          id: 3,
          merchant: 'Anil Kumar',
          amount: 40,
          timestamp: nov02,
          categoryId: 3,
          categoryName: 'Food',
          categoryColor: '#10B981',
        },
        {
          id: 4,
          merchant: 'Anil Kumar',
          amount: 40,
          timestamp: nov10,
          categoryId: 3,
          categoryName: 'Food',
          categoryColor: '#10B981',
        },
        // Irregular non-subscription payments -> NOT a subscription
        {
          id: 5,
          merchant: 'Mohd Ibrahim',
          amount: 120,
          timestamp: aug31,
          categoryId: 4,
          categoryName: 'Other',
          categoryColor: '#71717A',
        },
        {
          id: 6,
          merchant: 'Mohd Ibrahim',
          amount: 120,
          timestamp: oct25,
          categoryId: 4,
          categoryName: 'Other',
          categoryColor: '#71717A',
        },
        // Active explicit Subscription (even single cycle / recently synced) -> IS detected
        {
          id: 7,
          merchant: 'iCloud+',
          amount: 75,
          timestamp: nov10,
          categoryId: 1,
          categoryName: 'Subscriptions',
          categoryColor: '#EC4899',
        },
        // Explicit AutoPay / E-Mandate SMS -> IS detected as AutoPay subscription
        {
          id: 8,
          merchant: 'ChatGPT Plus',
          amount: 1950,
          timestamp: nov02,
          categoryId: 4,
          categoryName: 'Other',
          categoryColor: '#71717A',
          rawBody: 'Rs.1950.00 debited via UPI AutoPay e-mandate for ChatGPT Plus subscription.',
        },
      ],
      [
        { id: 1, name: 'Subscriptions', color: '#EC4899' },
        { id: 3, name: 'Food', color: '#10B981' },
        { id: 4, name: 'Other', color: '#71717A' },
      ],
      { now }
    );

    expect(rich.insights.recurringSubscriptions.map((s) => s.merchant)).toEqual([
      'ChatGPT Plus',
      'Spotify',
      'iCloud+',
    ]);
    expect(rich.insights.recurringSubscriptions[0]).toMatchObject({
      estimatedAmount: 1950,
      cadenceLabel: 'AutoPay',
    });
    expect(rich.insights.recurringSubscriptions[1]).toMatchObject({
      estimatedAmount: 119,
      cadenceLabel: 'Monthly',
      occurrences: 2,
    });
    expect(rich.insights.recurringSubscriptions[2]).toMatchObject({
      estimatedAmount: 75,
      cadenceLabel: 'Monthly',
    });
    expect(rich.subscriptionTransactions['chatgpt plus']?.map((t) => t.id)).toEqual([8]);
  });

  it('filters Top Merchants, Spend Channels, Category Comparison, and Drawer transactions when a date range (e.g. 7D) is active', () => {
    const now = new Date(2026, 10, 27, 12, 0, 0).getTime(); // Nov 27, 2026
    const sevenDaysStart = new Date(2026, 10, 20, 0, 0, 0).getTime();
    const recentNov25 = new Date(2026, 10, 25, 14, 0, 0).getTime();
    const recentNov22 = new Date(2026, 10, 22, 18, 0, 0).getTime();
    const olderNov05 = new Date(2026, 10, 5, 12, 0, 0).getTime();

    const rich = buildRichLedgerInsights(
      [
        {
          id: 101,
          merchant: 'CRED Club',
          amount: 27852,
          type: 'debit',
          timestamp: recentNov22,
          categoryId: 1,
          categoryName: 'Bills',
          categoryColor: '#F59E0B',
        },
        {
          id: 102,
          merchant: 'Axis Bank Credit Card',
          amount: 27856,
          type: 'credit',
          timestamp: recentNov22,
          categoryId: 1,
          categoryName: 'Bills',
          categoryColor: '#F59E0B',
        },
        {
          id: 103,
          merchant: 'Swiggy',
          amount: 450,
          type: 'debit',
          timestamp: recentNov25,
          categoryId: 2,
          categoryName: 'Food',
          categoryColor: '#10B981',
        },
        // Outside 7D window: should not appear in 7D topMerchants or spendChannels
        {
          id: 104,
          merchant: 'Flipkart',
          amount: 9000,
          type: 'debit',
          timestamp: olderNov05,
          categoryId: 3,
          categoryName: 'Shopping',
          categoryColor: '#8B5CF6',
        },
      ],
      [
        { id: 1, name: 'Bills', color: '#F59E0B' },
        { id: 2, name: 'Food', color: '#10B981' },
        { id: 3, name: 'Shopping', color: '#8B5CF6' },
      ],
      { now, startDate: sevenDaysStart, endDate: now }
    );

    expect(rich.insights.topMerchants.map((m) => m.merchant)).toEqual(['CRED Club', 'Swiggy']);
    expect(rich.insights.spendChannels?.map((c) => c.key)).toEqual(['cc_bills', 'food_online']);
    expect(rich.insights.creditCardRepaymentsTotal).toBe(27856);
    expect(rich.insights.creditCardRepaymentsCount).toBe(1);

    expect(rich.merchantTransactions['cred club']?.map((t) => t.id)).toEqual([101]);
    expect(rich.channelTransactions['food_online']?.map((t) => t.id)).toEqual([103]);
    expect(rich.ccRepaymentTransactions.map((t) => t.id)).toEqual([102]);
  });

  it('formats chat thread pages with precomputed timeLabel, accurate hasMore, and preserves unchanged object refs', () => {
    const t1 = new Date(2026, 10, 20, 9, 15, 0).getTime();
    const t2 = new Date(2026, 10, 20, 9, 10, 0).getTime();
    const t3 = new Date(2026, 10, 20, 9, 5, 0).getTime();

    const firstPage = formatChatThreadRows(
      [
        {
          id: 1,
          direction: 'inbound',
          deliveryStatus: 'received',
          body: 'Hello',
          mediaUri: null,
          receivedAt: t1,
          otpCode: null,
          isRead: false,
          isStarred: false,
        },
        {
          id: 2,
          direction: 'outbound',
          deliveryStatus: 'sent',
          body: 'Hi there',
          mediaUri: null,
          receivedAt: t2,
          otpCode: null,
          isRead: true,
          isStarred: true,
        },
        {
          id: 3,
          direction: 'inbound',
          deliveryStatus: 'received',
          body: 'OTP is 441290',
          mediaUri: null,
          receivedAt: t3,
          otpCode: '441290',
          isRead: true,
          isStarred: false,
        },
      ],
      2
    );

    expect(firstPage.hasMore).toBe(true);
    expect(firstPage.items).toHaveLength(2);
    expect(firstPage.items[0].timeLabel).toBe('9:15 AM');
    expect(firstPage.items[1].isStarred).toBe(true);

    const refreshed = reconcileChatThreadRows(firstPage.items, [
      { ...firstPage.items[0] },
      { ...firstPage.items[1] },
    ]);
    expect(refreshed).toBe(firstPage.items);
    expect(refreshed[0]).toBe(firstPage.items[0]);
  });
});
