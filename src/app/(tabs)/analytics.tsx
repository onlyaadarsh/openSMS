import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ChevronRight,
  TrendingDown,
  TrendingUp,
} from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  AppText,
  Badge,
  Button,
  Card,
  CategoryIcon,
  SpendTrendChart,
  TransactionDetailSheet,
  TransactionRow,
} from '@/components';

import {
  resolveSelfTransferStatus,
  type TransactionDetailItem,
  useLiveDashboardData,
} from '@/db';

import { useAppStore, useFilterStore } from '@/store';
import { useTheme } from '@/theme';
import { formatCurrency } from '@/utils/currency';
import { formatShortDate } from '@/utils/date';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const HERO_LABEL_STYLE = { opacity: 0.78 } as const;
const HERO_AMOUNT_STYLE = { fontSize: 28, lineHeight: 33 } as const;
const HERO_CHIP_STYLE = { backgroundColor: 'rgba(0,0,0,0.14)' } as const;
const HERO_CHIP_TEXT_STYLE = { fontSize: 11 } as const;
const HERO_BUDGET_TEXT_STYLE = { fontSize: 11, opacity: 0.85 } as const;
const HERO_TRACK_STYLE = { backgroundColor: 'rgba(0,0,0,0.18)' } as const;
const ANALYTICS_SCROLL_STYLE = { paddingHorizontal: 16, paddingBottom: 28, gap: 14 } as const;
const ACCOUNTS_STRIP_STYLE = { gap: 10 } as const;

export default function AnalyticsScreen() {
  const { theme } = useTheme();
  const bumpDataVersion = useAppStore((s) => s.bumpDataVersion);
  const setCategoryId = useFilterStore((s) => s.setCategoryId);

  const summary = useLiveDashboardData();
  const isBackgroundSyncing = useAppStore((s) => s.isBackgroundSyncing);
  const backgroundSyncPhase = useAppStore((s) => s.backgroundSyncPhase);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedTxn, setSelectedTxn] = useState<TransactionDetailItem | null>(null);

  const { dayNum, monthLabel, weekdayLabel } = useMemo(() => {
    const nowDate = new Date();
    return {
      dayNum: String(nowDate.getDate()).padStart(2, '0'),
      monthLabel: `${MONTHS[nowDate.getMonth()]} '${String(nowDate.getFullYear()).slice(-2)}`,
      weekdayLabel: WEEKDAYS[nowDate.getDay()],
    };
  }, []);

  const handleCategoryPress = useCallback(
    (categoryId: number) => {
      Haptics.selectionAsync().catch(() => { });
      setCategoryId(categoryId);
      router.navigate('/(tabs)/ledger');
    },
    [setCategoryId]
  );

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    bumpDataVersion();
    setTimeout(() => setRefreshing(false), 350);
  }, [bumpDataVersion]);

  const handleCloseSheet = useCallback(() => setSelectedTxn(null), []);

  const delta = summary.spendDeltaPercent;
  const deltaImproved = delta !== null && delta <= 0;

  const invertedBg = theme.isDark ? '#FFFFFF' : '#111311';
  const invertedText = theme.isDark ? '#0B0D0A' : '#FAFAFA';
  const invertedMuted = theme.isDark ? '#52525B' : '#A1A1AA';

  const showInitialLoader =
    summary.isLoading ||
    (isBackgroundSyncing &&
      summary.transactionCount === 0 &&
      summary.recentTransactions.length === 0 &&
      summary.accounts.length === 0);

  const hasAnyFinancialData =
    summary.transactionCount > 0 ||
    summary.monthSpend > 0 ||
    summary.monthIncome > 0 ||
    summary.recentTransactions.length > 0 ||
    summary.accounts.length > 0;

  const suspectedList = summary.suspectedSelfTransfers ?? [];
  const topSuspected = suspectedList[0] ?? null;

  const handleResolveSelfTransfer = useCallback(
    async (txnId: number, isSelf: boolean) => {
      Haptics.selectionAsync().catch(() => { });
      await resolveSelfTransferStatus(txnId, isSelf);
      bumpDataVersion();
    },
    [bumpDataVersion]
  );

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-bg">
      {/* Uncluttered Single-Title Top Bar */}
      <View className="px-4 pt-3 pb-3">
        <AppText variant="title" weight="700">
          Analytics
        </AppText>
      </View>

      {showInitialLoader ? (
        <View className="flex-1 items-center justify-center px-8">
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <AppText variant="subtitle" weight="700" className="mt-4 text-center">
            Loading Analytics...
          </AppText>
          <AppText
            variant="caption"
            colorRole="secondary"
            className="mt-1.5 text-center leading-[18px]">
            {backgroundSyncPhase === 'quick_30d'
              ? 'Scanning your last 30 days of alerts on-device.'
              : 'Organizing spends, accounts, and monthly insights on-device.'}
          </AppText>
        </View>
      ) : !hasAnyFinancialData ? (
        <View className="flex-1 justify-center px-4">
          <Card elevated padding="lg" className="gap-3">
            <AppText variant="subtitle">No financial alerts detected yet</AppText>
            <AppText variant="body" colorRole="secondary">
              Grant SMS or Notification Access in Settings to automatically track UPI debits, bank
              alerts, and card bills on-device.
            </AppText>
            <Button
              label="Manage Sync & Permissions"
              onPress={() => router.push('/settings/permissions')}
              fullWidth
            />
          </Card>
        </View>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={theme.colors.primary}
            />
          }
          contentContainerStyle={ANALYTICS_SCROLL_STYLE}>
          {/* Split Dual-Tone Hero Spend Card */}
          <View className="overflow-hidden rounded-3xl border border-border">
            <View className="flex-row">
              <View className="flex-[1.75] justify-between bg-accent p-4">
                <View>
                  <AppText variant="label" colorRole="onPrimary" style={HERO_LABEL_STYLE}>
                    MONTHLY SPEND
                  </AppText>
                  <AppText
                    variant="hero"
                    colorRole="onPrimary"
                    tabular
                    className="mt-1"
                    style={HERO_AMOUNT_STYLE}>
                    {formatCurrency(summary.monthSpend, { decimals: 0 })}
                  </AppText>
                </View>

                <View className="mt-3 flex-row flex-wrap gap-1.5">
                  {delta !== null ? (
                    <View
                      className="flex-row items-center gap-1 rounded-full px-2 py-0.5"
                      style={HERO_CHIP_STYLE}>
                      {deltaImproved ? (
                        <TrendingDown size={11} color={theme.colors.onPrimary} />
                      ) : (
                        <TrendingUp size={11} color={theme.colors.onPrimary} />
                      )}
                      <AppText
                        variant="caption"
                        colorRole="onPrimary"
                        weight="700"
                        tabular
                        style={HERO_CHIP_TEXT_STYLE}>
                        {delta > 0 ? `+${delta}%` : `${delta}%`} vs last mo
                      </AppText>
                    </View>
                  ) : (
                    <View
                      className="rounded-full px-2 py-0.5"
                      style={HERO_CHIP_STYLE}>
                      <AppText
                        variant="caption"
                        colorRole="onPrimary"
                        weight="600"
                        style={HERO_CHIP_TEXT_STYLE}>
                        {summary.transactionCount} debits
                      </AppText>
                    </View>
                  )}

                  <View
                    className="flex-row items-center gap-1 rounded-full px-2 py-0.5"
                    style={HERO_CHIP_STYLE}>
                    <ArrowDownLeft size={11} color={theme.colors.onPrimary} />
                    <AppText
                      variant="caption"
                      colorRole="onPrimary"
                      weight="600"
                      tabular
                      style={HERO_CHIP_TEXT_STYLE}>
                      In {formatCurrency(summary.monthIncome, { compact: true })}
                    </AppText>
                  </View>
                </View>

                {summary.totalMonthlyBudget > 0 ? (
                  <View className="mt-3">
                    <View className="mb-1 flex-row justify-between">
                      <AppText
                        variant="caption"
                        colorRole="onPrimary"
                        weight="600"
                        tabular
                        style={HERO_BUDGET_TEXT_STYLE}>
                        {formatCurrency(summary.budgetRemaining, { compact: true })} left
                      </AppText>
                      <AppText
                        variant="caption"
                        colorRole="onPrimary"
                        weight="700"
                        tabular
                        style={HERO_CHIP_TEXT_STYLE}>
                        {Math.round(summary.budgetUsedPercent)}%
                      </AppText>
                    </View>
                    <View
                      className="h-1.5 w-full overflow-hidden rounded-full"
                      style={HERO_TRACK_STYLE}>
                      <View
                        className="h-1.5 rounded-full"
                        style={{
                          width: `${Math.min(100, summary.budgetUsedPercent)}%`,
                          backgroundColor: theme.colors.onPrimary,
                        }}
                      />
                    </View>
                  </View>
                ) : null}
              </View>

              <Pressable
                onPress={() => {
                  Haptics.selectionAsync().catch(() => { });
                  if (summary.nextBill) {
                    router.push({
                      pathname: '/chat/[address]',
                      params: { address: encodeURIComponent(summary.nextBill.sender) },
                    });
                  } else {
                    router.navigate('/(tabs)/ledger');
                  }
                }}
                className="flex-1 justify-between p-4 active:opacity-90"
                style={{ backgroundColor: invertedBg }}>
                <View>
                  <AppText
                    variant="hero"
                    tabular
                    style={{ color: invertedText, fontSize: 32, lineHeight: 36 }}>
                    {dayNum}
                  </AppText>
                  <AppText
                    variant="caption"
                    weight="600"
                    style={{ color: invertedText, marginTop: 2 }}>
                    {monthLabel}
                  </AppText>
                  <AppText variant="caption" style={{ color: invertedMuted, fontSize: 11 }}>
                    {weekdayLabel}
                  </AppText>
                </View>

                <View className="mt-3">
                  {summary.nextBill ? (
                    <View className="mb-2">
                      <AppText variant="label" style={{ color: invertedMuted, fontSize: 9 }}>
                        NEXT BILL
                      </AppText>
                      <AppText
                        variant="caption"
                        weight="700"
                        numberOfLines={1}
                        style={{ color: invertedText }}>
                        {summary.nextBill.issuer}
                      </AppText>
                      {summary.nextBill.dueDate ? (
                        <AppText variant="caption" style={{ color: invertedMuted, fontSize: 10 }}>
                          Due {summary.nextBill.dueDate}
                        </AppText>
                      ) : null}
                    </View>
                  ) : null}

                  <View className="flex-row items-center gap-0.5">
                    <AppText variant="caption" weight="700" style={{ color: invertedText, fontSize: 12 }}>
                      {summary.nextBill ? 'Read SMS' : 'Ledger'}
                    </AppText>
                    <ChevronRight size={13} color={invertedText} />
                  </View>
                </View>
              </Pressable>
            </View>
          </View>

          {/* Possible Self-Transfer Prompt */}
          {topSuspected ? (
            <Card elevated padding="md" className="gap-3">
              <View className="flex-row items-center justify-between gap-2">
                <View className="flex-row items-center gap-2">
                  <ArrowLeftRight size={15} color={theme.colors.primary} />
                  <AppText variant="label" colorRole="secondary">
                    IS THIS YOUR SELF TRANSFER?
                  </AppText>
                </View>
                {suspectedList.length > 1 ? (
                  <Badge label={`1 of ${suspectedList.length}`} tone="accent" />
                ) : null}
              </View>

              <Pressable
                onPress={() => setSelectedTxn(topSuspected)}
                className="flex-row items-center justify-between gap-3 rounded-xl border border-border bg-surface px-3 py-2.5 active:opacity-75">
                <View className="flex-1">
                  <AppText variant="body" weight="600" numberOfLines={1}>
                    {topSuspected.merchant}
                  </AppText>
                  <AppText variant="caption" colorRole="secondary" numberOfLines={1}>
                    {topSuspected.bankName}
                    {topSuspected.accountLast4 !== '0000' ? ` ••${topSuspected.accountLast4}` : ''} ·{' '}
                    {formatShortDate(topSuspected.timestamp)}
                  </AppText>
                </View>
                <AppText variant="body" weight="700" tabular>
                  {formatCurrency(topSuspected.amount, { decimals: 0 })}
                </AppText>
              </Pressable>

              <View className="flex-row gap-2">
                <View className="flex-1">
                  <Button
                    label="Yes, Self Transfer"
                    size="sm"
                    onPress={() => handleResolveSelfTransfer(topSuspected.id, true)}
                    fullWidth
                  />
                </View>
                <View className="flex-1">
                  <Button
                    label="Not Self Transfer"
                    size="sm"
                    variant="secondary"
                    onPress={() => handleResolveSelfTransfer(topSuspected.id, false)}
                    fullWidth
                  />
                </View>
              </View>
            </Card>
          ) : null}

          {/* Spend Trend Chart */}
          {summary.dailyTrend.length > 0 && summary.recentTransactions.length > 0 ? (
            <SpendTrendChart points={summary.dailyTrend} />
          ) : null}

          {/* Top Categories */}
          {summary.topCategories.length > 0 ? (
            <Card padding="md">
              <View className="flex-row items-center justify-between">
                <AppText variant="label" colorRole="secondary">
                  TOP CATEGORIES THIS MONTH
                </AppText>
                <Pressable onPress={() => router.navigate('/(tabs)/ledger')}>
                  <AppText variant="caption" weight="600" colorRole="accent">
                    Ledger
                  </AppText>
                </Pressable>
              </View>

              <View className="mt-3 gap-3.5">
                {summary.topCategories.slice(0, 5).map((cat) => (
                  <Pressable
                    key={cat.categoryId}
                    onPress={() => handleCategoryPress(cat.categoryId)}
                    className="active:opacity-75">
                    <View className="mb-1.5 flex-row items-center justify-between">
                      <View className="flex-row items-center gap-2">
                        <View
                          className="h-6.5 w-6.5 items-center justify-center rounded-lg p-1"
                          style={{ backgroundColor: `${cat.color}1A` }}>
                          <CategoryIcon name={cat.icon} size={14} color={cat.color} />
                        </View>
                        <AppText variant="body" weight="500">
                          {cat.name}
                        </AppText>
                        <AppText variant="caption" colorRole="muted" tabular>
                          {cat.sharePercent}%
                        </AppText>
                      </View>
                      <AppText variant="body" weight="600" tabular>
                        {formatCurrency(cat.spent, { decimals: 0 })}
                      </AppText>
                    </View>
                    <View className="h-1.5 overflow-hidden rounded-full bg-elevated">
                      <View
                        className="h-1.5 rounded-full"
                        style={{
                          width: `${Math.max(4, cat.sharePercent)}%`,
                          backgroundColor: cat.color,
                        }}
                      />
                    </View>
                  </Pressable>
                ))}
              </View>
            </Card>
          ) : null}

          {/* Synced Accounts Balance Strip */}
          {summary.accounts.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={ACCOUNTS_STRIP_STYLE}>
              {summary.accounts.map((acct) => (
                <Card key={acct.id} padding="md" className="w-[154px]">
                  <AppText variant="caption" colorRole="secondary" numberOfLines={1}>
                    {acct.bankName}
                  </AppText>
                  <AppText variant="caption" colorRole="muted" tabular>
                    {acct.type === 'credit_card' ? 'Card' : 'A/C'} ••{acct.last4Digits}
                  </AppText>
                  <AppText variant="subtitle" tabular className="mt-2">
                    {acct.currentBalance !== null
                      ? formatCurrency(acct.currentBalance, { decimals: 0 })
                      : 'Synced'}
                  </AppText>
                </Card>
              ))}
            </ScrollView>
          ) : null}

          {/* Recent Transactions (Last 5) */}
          {summary.recentTransactions.length > 0 ? (
            <Card padding="md">
              <View className="flex-row items-center justify-between">
                <AppText variant="label" colorRole="secondary">
                  RECENT TRANSACTIONS
                </AppText>
                <Pressable
                  onPress={() => router.navigate('/(tabs)/ledger')}
                  className="flex-row items-center gap-0.5">
                  <AppText variant="caption" weight="600" colorRole="accent">
                    View all
                  </AppText>
                  <ChevronRight size={14} color={theme.colors.primary} />
                </Pressable>
              </View>

              <View className="mt-1">
                {summary.recentTransactions.map((txn, idx) => (
                  <TransactionRow
                    key={txn.id}
                    item={txn}
                    onPress={setSelectedTxn}
                    showDivider={idx < summary.recentTransactions.length - 1}
                  />
                ))}
              </View>
            </Card>
          ) : null}
        </ScrollView>
      )}

      {selectedTxn ? (
        <TransactionDetailSheet
          transaction={selectedTxn}
          visible
          onClose={handleCloseSheet}
        />
      ) : null}
    </SafeAreaView>
  );
}
