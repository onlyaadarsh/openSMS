import * as Haptics from 'expo-haptics';
import {
  Calendar,
  CalendarClock,
  ChevronRight,
  Clock,
  CreditCard,
  Layers,
  Repeat,
  Search,
  SlidersHorizontal,
  Store,
  X,
} from 'lucide-react-native';
import React, {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  SectionList,
  Switch,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  AppText,
  Badge,
  Button,
  CalendarSpendModal,
  Card,
  QuickPresetsModal,
  Sheet,
  TransactionDetailSheet,
  TransactionRow,
} from '@/components';
import {
  INITIAL_LEDGER_PAGE_SIZE,
  type InsightsSummary,
  LEDGER_PAGE_STEP,
  type MerchantSummary,
  type RecurringSubscriptionItem,
  type SpendChannelBreakdownItem,
  type TransactionDetailItem,
  useLiveLedgerFeed,
  useLiveLedgerInsights,
} from '@/db';
import { type DateRangePreset, useFilterStore } from '@/store';
import { useTheme } from '@/theme';
import { formatCurrency } from '@/utils/currency';
import {
  daysAgoMs,
  endOfMonthMs,
  formatShortDate,
  previousMonthRangeMs,
  startOfDayMs,
  startOfMonthMs,
} from '@/utils/date';

function resolveDateRange(preset: DateRangePreset): { start: number | null; end: number | null } {
  const now = Date.now();
  switch (preset) {
    case '7d':
      return { start: daysAgoMs(7, now), end: now };
    case '30d':
      return { start: daysAgoMs(30, now), end: now };
    case 'this_month':
      return { start: startOfMonthMs(new Date(now)), end: endOfMonthMs(new Date(now)) };
    case 'last_month':
      return previousMonthRangeMs(new Date(now));
    default:
      return { start: null, end: null };
  }
}

type InsightsDrawerSource =
  | { kind: 'merchant'; key: string; title: string }
  | { kind: 'subscription'; key: string; title: string }
  | { kind: 'channel'; key: string; title: string }
  | { kind: 'cc_repayments'; title: string };

const PRESET_LABEL: Record<DateRangePreset, string> = {
  all: 'All Time',
  '7d': '7D',
  '30d': '30D',
  this_month: 'This Month',
  last_month: 'Last Month',
};

const PRESET_HEADING_LABEL: Record<DateRangePreset, string> = {
  all: 'ALL TIME',
  '7d': 'LAST 7 DAYS',
  '30d': 'LAST 30 DAYS',
  this_month: 'THIS MONTH',
  last_month: 'LAST MONTH',
};

interface DateSection {
  title: string;
  dayKey: number;
  dailyDebitTotal: number;
  data: TransactionDetailItem[];
}

function formatDateSectionTitle(dayStartMs: number, todayStart: number): string {
  if (dayStartMs === todayStart) return 'Today';
  if (dayStartMs === todayStart - 86_400_000) return 'Yesterday';
  return formatShortDate(dayStartMs);
}

interface LedgerFeedSectionListProps {
  listKey: string;
  sections: DateSection[];
  totalCount: number;
  isLoading: boolean;
  isLoadingMore: boolean;
  hasMore: boolean;
  activeFilterCount: number;
  hasSearch: boolean;
  mutedColor: string;
  onSelectTransaction: (txn: TransactionDetailItem) => void;
  onLoadMore: () => void;
  onResetFilters: () => void;
}

const LedgerFeedSectionList = memo(function LedgerFeedSectionList({
  listKey,
  sections,
  totalCount,
  isLoading,
  isLoadingMore,
  hasMore,
  activeFilterCount,
  hasSearch,
  mutedColor,
  onSelectTransaction,
  onLoadMore,
  onResetFilters,
}: LedgerFeedSectionListProps) {
  const keyExtractor = useCallback((item: TransactionDetailItem) => String(item.id), []);

  const renderSectionHeader = useCallback(
    ({ section }: { section: DateSection }) => (
      <View className="mt-3 mb-1.5 flex-row items-center justify-between px-1">
        <AppText variant="label" colorRole="secondary">
          {section.title.toUpperCase()}
        </AppText>
        {section.dailyDebitTotal > 0 ? (
          <AppText variant="caption" weight="600" colorRole="muted" tabular>
            -{formatCurrency(section.dailyDebitTotal, { decimals: 0 })}
          </AppText>
        ) : null}
      </View>
    ),
    []
  );

  const renderItem = useCallback(
    ({
      item,
      index,
      section,
    }: {
      item: TransactionDetailItem;
      index: number;
      section: DateSection;
    }) => (
      <View
        className={`border-x border-b border-border bg-surface px-3.5 ${
          index === 0 ? 'rounded-t-2xl border-t' : ''
        } ${index === section.data.length - 1 ? 'rounded-b-2xl' : ''}`}>
        <TransactionRow
          item={item}
          onPress={onSelectTransaction}
          showDivider={index < section.data.length - 1}
        />
      </View>
    ),
    [onSelectTransaction]
  );

  if (isLoading && sections.length === 0) {
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator size="small" color={mutedColor} />
      </View>
    );
  }

  return (
    <SectionList
      key={listKey}
      sections={sections}
      keyExtractor={keyExtractor}
      stickySectionHeadersEnabled={false}
      showsVerticalScrollIndicator={false}
      onEndReached={onLoadMore}
      onEndReachedThreshold={0.75}
      initialNumToRender={12}
      maxToRenderPerBatch={10}
      updateCellsBatchingPeriod={40}
      windowSize={7}
      removeClippedSubviews={Platform.OS === 'android'}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 28 }}
      renderSectionHeader={renderSectionHeader}
      renderItem={renderItem}
      ListFooterComponent={
        totalCount > 0 ? (
          isLoadingMore ? (
            <View className="flex-row items-center justify-center gap-2 py-4">
              <ActivityIndicator size="small" color={mutedColor} />
              <AppText variant="caption" colorRole="muted">
                Loading more...
              </AppText>
            </View>
          ) : hasMore ? (
            <Pressable
              onPress={onLoadMore}
              className="items-center justify-center py-4 active:opacity-75">
              <AppText variant="caption" weight="600" colorRole="accent">
                Load more transactions
              </AppText>
            </Pressable>
          ) : (
            <View className="items-center justify-center py-4">
              <AppText variant="caption" colorRole="muted">
                Showing all {totalCount} transaction{totalCount === 1 ? '' : 's'}
              </AppText>
            </View>
          )
        ) : undefined
      }
      ListEmptyComponent={
        <Card padding="lg" className="mt-3 items-center gap-2">
          <AppText variant="subtitle">No matching transactions</AppText>
          <AppText variant="caption" colorRole="secondary" className="text-center">
            Try clearing active filters or simulating a new SMS/notification.
          </AppText>
          {activeFilterCount > 0 || hasSearch ? (
            <Button
              label="Reset Filters"
              size="sm"
              variant="secondary"
              onPress={onResetFilters}
            />
          ) : null}
        </Card>
      }
    />
  );
});

const LedgerInsightsView = memo(function LedgerInsightsView({
  insights,
  isLoading,
  datePreset,
  primaryColor,
  mutedColor,
  onSelectMerchant,
  onSelectSubscription,
  onSelectChannel,
  onSelectCcRepayments,
}: {
  insights: InsightsSummary;
  isLoading: boolean;
  datePreset: DateRangePreset;
  primaryColor: string;
  mutedColor: string;
  onSelectMerchant: (m: MerchantSummary) => void;
  onSelectSubscription: (s: RecurringSubscriptionItem) => void;
  onSelectChannel: (ch: SpendChannelBreakdownItem) => void;
  onSelectCcRepayments: () => void;
}) {
  const spendChannels = insights.spendChannels ?? [];
  const ccRepaidTotal = insights.creditCardRepaymentsTotal ?? 0;
  const ccRepaidCount = insights.creditCardRepaymentsCount ?? 0;
  const monthlySubEstimate = useMemo(
    () =>
      insights.recurringSubscriptions.reduce((sum, s) => {
        if (s.cadenceLabel === 'Yearly') return sum + s.estimatedAmount / 12;
        if (s.cadenceLabel === 'Quarterly') return sum + s.estimatedAmount / 3;
        if (s.cadenceLabel === 'Weekly') return sum + s.estimatedAmount * 4.33;
        return sum + s.estimatedAmount;
      }, 0),
    [insights.recurringSubscriptions]
  );

  if (
    isLoading &&
    insights.topMerchants.length === 0 &&
    insights.recurringSubscriptions.length === 0 &&
    insights.categoryComparisons.length === 0 &&
    spendChannels.length === 0
  ) {
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator size="small" color={mutedColor} />
      </View>
    );
  }

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 28, gap: 14 }}>
      {/* Credit Card Bills & Online Spend Channels */}
      <Card padding="md">
        <View className="flex-row items-center justify-between gap-2">
          <View className="flex-row items-center gap-2">
            <Layers size={16} color={primaryColor} />
            <AppText variant="label" colorRole="secondary">
              CREDIT CARD & ONLINE SPEND
            </AppText>
          </View>
          <Badge label={PRESET_LABEL[datePreset]} tone="neutral" />
        </View>

        {spendChannels.length > 0 ? (
          <View className="mt-2.5">
            {spendChannels.map((ch, idx) => (
              <Pressable
                key={ch.key}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  onSelectChannel(ch);
                }}
                className={`flex-row items-center justify-between gap-3 py-3 active:opacity-75 ${
                  idx < spendChannels.length - 1 || ccRepaidCount > 0
                    ? 'border-b border-border'
                    : ''
                }`}>
                <View className="flex-1 flex-row items-center gap-2.5">
                  <View
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: ch.color }}
                  />
                  <View className="flex-1">
                    <AppText variant="body" weight="600">
                      {ch.label}
                    </AppText>
                    <AppText variant="caption" colorRole="secondary" numberOfLines={1}>
                      {ch.count} txn{ch.count > 1 ? 's' : ''} · {ch.sharePercent}% · {ch.subtitle}
                    </AppText>
                  </View>
                </View>
                <View className="flex-row items-center gap-1.5">
                  <AppText variant="body" weight="600" tabular>
                    {formatCurrency(ch.totalSpent, { decimals: 0 })}
                  </AppText>
                  <ChevronRight size={15} color={mutedColor} />
                </View>
              </Pressable>
            ))}

            {ccRepaidCount > 0 ? (
              <Pressable
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  onSelectCcRepayments();
                }}
                className="flex-row items-center justify-between gap-3 pt-3 pb-1 active:opacity-75">
                <View className="flex-1 flex-row items-center gap-2.5">
                  <CreditCard size={14} color={primaryColor} />
                  <View className="flex-1">
                    <AppText variant="caption" weight="600" colorRole="secondary">
                      Card Bill Payments Confirmed
                    </AppText>
                    <AppText variant="caption" colorRole="muted">
                      {ccRepaidCount} credit card repayment receipt{ccRepaidCount > 1 ? 's' : ''}
                    </AppText>
                  </View>
                </View>
                <View className="flex-row items-center gap-1.5">
                  <AppText variant="caption" weight="700" colorRole="accent" tabular>
                    {formatCurrency(ccRepaidTotal, { decimals: 0 })}
                  </AppText>
                  <ChevronRight size={14} color={mutedColor} />
                </View>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <AppText variant="caption" colorRole="secondary" className="mt-2.5">
            No transactions tracked in {PRESET_LABEL[datePreset].toLowerCase()}.
          </AppText>
        )}
      </Card>

      {/* Top Merchants */}
      <Card padding="md">
        <View className="flex-row items-center justify-between gap-2">
          <View className="flex-row items-center gap-2">
            <Store size={16} color={primaryColor} />
            <AppText variant="label" colorRole="secondary">
              TOP MERCHANTS ({PRESET_HEADING_LABEL[datePreset]})
            </AppText>
          </View>
          <AppText variant="caption" colorRole="muted">
            Tap to view
          </AppText>
        </View>

        {insights.topMerchants.length > 0 ? (
          <View className="mt-2.5">
            {insights.topMerchants.map((m, idx) => (
              <Pressable
                key={m.merchant}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  onSelectMerchant(m);
                }}
                className={`flex-row items-center justify-between gap-3 py-3 active:opacity-75 ${
                  idx < insights.topMerchants.length - 1 ? 'border-b border-border' : ''
                }`}>
                <View className="flex-1">
                  <AppText variant="body" weight="600" numberOfLines={1}>
                    {idx + 1}. {m.merchant}
                  </AppText>
                  <AppText variant="caption" colorRole="secondary">
                    {m.count} transaction{m.count > 1 ? 's' : ''}
                    {m.categoryName ? ` · ${m.categoryName}` : ''}
                  </AppText>
                </View>
                <View className="flex-row items-center gap-1.5">
                  <AppText variant="body" weight="600" tabular>
                    {formatCurrency(m.totalSpent, { decimals: 0 })}
                  </AppText>
                  <ChevronRight size={15} color={mutedColor} />
                </View>
              </Pressable>
            ))}
          </View>
        ) : (
          <AppText variant="caption" colorRole="secondary" className="mt-2.5">
            No debit transactions tracked in this period.
          </AppText>
        )}
      </Card>

      {/* Subscriptions */}
      <Card padding="md">
        <View className="flex-row items-center justify-between gap-2">
          <View className="flex-row items-center gap-2">
            <Repeat size={16} color={primaryColor} />
            <AppText variant="label" colorRole="secondary">
              SUBSCRIPTIONS
            </AppText>
          </View>
          {insights.recurringSubscriptions.length > 0 ? (
            <Badge
              label={`~${formatCurrency(monthlySubEstimate, { decimals: 0 })}/mo`}
              tone="accent"
            />
          ) : null}
        </View>

        {insights.recurringSubscriptions.length > 0 ? (
          <View className="mt-2.5">
            {insights.recurringSubscriptions.map((sub, idx) => (
              <Pressable
                key={sub.merchant}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  onSelectSubscription(sub);
                }}
                className={`flex-row items-center justify-between gap-3 py-3 active:opacity-75 ${
                  idx < insights.recurringSubscriptions.length - 1
                    ? 'border-b border-border'
                    : ''
                }`}>
                <View className="flex-1">
                  <AppText variant="body" weight="600" numberOfLines={1}>
                    {sub.merchant}
                  </AppText>
                  <AppText variant="caption" colorRole="secondary">
                    {sub.cadenceLabel} · {sub.occurrences} payment
                    {sub.occurrences > 1 ? 's' : ''} · Last {formatShortDate(sub.lastPaidAt)}
                  </AppText>
                </View>
                <View className="flex-row items-center gap-1.5">
                  <AppText variant="body" weight="600" tabular>
                    {formatCurrency(sub.estimatedAmount, { decimals: 0 })}
                  </AppText>
                  <ChevronRight size={15} color={mutedColor} />
                </View>
              </Pressable>
            ))}
          </View>
        ) : (
          <AppText variant="caption" colorRole="secondary" className="mt-2.5">
            Detected OTT, SaaS, cloud, and AutoPay mandate subscriptions will appear here automatically.
          </AppText>
        )}
      </Card>

      {/* Period Category Comparisons */}
      <Card padding="md">
        <View className="flex-row items-center justify-between gap-2">
          <View className="flex-row items-center gap-2">
            <CalendarClock size={16} color={primaryColor} />
            <AppText variant="label" colorRole="secondary">
              {datePreset === 'all' || datePreset === 'this_month' || datePreset === 'last_month'
                ? 'MONTHLY CATEGORY COMPARISON'
                : `CATEGORY COMPARISON (${PRESET_HEADING_LABEL[datePreset]})`}
            </AppText>
          </View>
        </View>

        {insights.categoryComparisons.length > 0 ? (
          <View className="mt-3 gap-3.5">
            {insights.categoryComparisons.map((c) => {
              const maxVal = Math.max(c.currentMonth, c.previousMonth, 1);
              return (
                <View key={c.categoryId} className="gap-1.5">
                  <View className="flex-row items-center justify-between">
                    <AppText variant="body" weight="600">
                      {c.name}
                    </AppText>
                    <View className="flex-row items-center gap-2">
                      <AppText variant="caption" colorRole="muted" tabular>
                        Prev {formatCurrency(c.previousMonth, { compact: true })}
                      </AppText>
                      <AppText variant="caption" weight="600" tabular>
                        Now {formatCurrency(c.currentMonth, { compact: true })}
                      </AppText>
                      {c.deltaPercent !== null ? (
                        <Badge
                          label={`${c.deltaPercent > 0 ? '+' : ''}${c.deltaPercent}%`}
                          tone={c.deltaPercent <= 0 ? 'positive' : 'negative'}
                        />
                      ) : null}
                    </View>
                  </View>
                  <View className="h-1.5 overflow-hidden rounded-full bg-elevated">
                    <View
                      className="h-1.5 rounded-full"
                      style={{
                        width: `${Math.max(4, (c.currentMonth / maxVal) * 100)}%`,
                        backgroundColor: c.color,
                      }}
                    />
                  </View>
                </View>
              );
            })}
          </View>
        ) : (
          <AppText variant="caption" colorRole="secondary" className="mt-2.5">
            Category trends populate as expenses are logged for the selected period.
          </AppText>
        )}
      </Card>
    </ScrollView>
  );
});

export default function LedgerScreen() {
  const { theme } = useTheme();

  const search = useFilterStore((s) => s.search);
  const type = useFilterStore((s) => s.type);
  const categoryId = useFilterStore((s) => s.categoryId);
  const accountId = useFilterStore((s) => s.accountId);
  const datePreset = useFilterStore((s) => s.datePreset);
  const includeExcluded = useFilterStore((s) => s.includeExcluded);

  const setSearch = useFilterStore((s) => s.setSearch);
  const setType = useFilterStore((s) => s.setType);
  const setCategoryId = useFilterStore((s) => s.setCategoryId);
  const setAccountId = useFilterStore((s) => s.setAccountId);
  const setDatePreset = useFilterStore((s) => s.setDatePreset);
  const setIncludeExcluded = useFilterStore((s) => s.setIncludeExcluded);
  const resetFilters = useFilterStore((s) => s.resetFilters);

  const [selectedTab, setSelectedTab] = useState<'feed' | 'insights'>('feed');
  const [appliedTab, setAppliedTab] = useState<'feed' | 'insights'>('feed');
  const [isTabPending, startTabTransition] = useTransition();

  const [pageSize, setPageSize] = useState(INITIAL_LEDGER_PAGE_SIZE);
  const [selectedTxn, setSelectedTxn] = useState<TransactionDetailItem | null>(null);
  const [drawerSource, setDrawerSource] = useState<InsightsDrawerSource | null>(null);
  const [pausedDrawer, setPausedDrawer] = useState<InsightsDrawerSource | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [showPresets, setShowPresets] = useState(false);
  const [showCalendar, setShowCalendar] = useState(false);

  const deferredSearch = useDeferredValue(search);
  const urgentRange = useMemo(() => resolveDateRange(datePreset), [datePreset]);
  const filterPayload = useMemo(
    () => ({
      search: deferredSearch,
      type,
      categoryId,
      accountId,
      startDate: urgentRange.start,
      endDate: urgentRange.end,
      includeExcluded,
    }),
    [deferredSearch, type, categoryId, accountId, urgentRange.start, urgentRange.end, includeExcluded]
  );
  const deferredFilters = useDeferredValue(filterPayload);
  const isFilterStale = filterPayload !== deferredFilters;

  const filterListKey = [
    deferredFilters.search.trim().toLowerCase(),
    deferredFilters.type,
    deferredFilters.categoryId ?? '',
    deferredFilters.accountId ?? '',
    deferredFilters.startDate ?? '',
    deferredFilters.endDate ?? '',
    deferredFilters.includeExcluded ? '1' : '0',
  ].join('|');

  useEffect(() => {
    setPageSize(INITIAL_LEDGER_PAGE_SIZE);
  }, [filterListKey]);

  const {
    transactions: items,
    totalCount,
    netDebitTotal,
    categories,
    accounts,
    hasMore,
    isLoading,
    isLoadingMore,
  } = useLiveLedgerFeed(deferredFilters, pageSize);

  const insightsFilters = useMemo(
    () => ({
      startDate: urgentRange.start,
      endDate: urgentRange.end,
      accountId,
      includeExcluded,
    }),
    [urgentRange.start, urgentRange.end, accountId, includeExcluded]
  );

  const {
    insights,
    merchantTransactions,
    subscriptionTransactions,
    channelTransactions,
    ccRepaymentTransactions,
    isLoading: insightsLoading,
  } = useLiveLedgerInsights(appliedTab === 'insights', insightsFilters);

  const drawerItems = useMemo(() => {
    if (!drawerSource) return [];
    if (drawerSource.kind === 'merchant') {
      return merchantTransactions[drawerSource.key] ?? [];
    }
    if (drawerSource.kind === 'subscription') {
      return subscriptionTransactions[drawerSource.key] ?? [];
    }
    if (drawerSource.kind === 'channel') {
      return channelTransactions[drawerSource.key] ?? [];
    }
    return ccRepaymentTransactions;
  }, [
    drawerSource,
    merchantTransactions,
    subscriptionTransactions,
    channelTransactions,
    ccRepaymentTransactions,
  ]);

  const drawerSubtitle = useMemo(() => {
    if (!drawerSource) return undefined;
    const total = drawerItems.reduce((sum, txn) => sum + txn.amount, 0);
    return `${drawerItems.length} transaction${drawerItems.length === 1 ? '' : 's'} · ${formatCurrency(total, { decimals: 0 })} · ${PRESET_LABEL[datePreset]}`;
  }, [drawerSource, drawerItems, datePreset]);

  const handleOpenMerchantDrawer = useCallback((m: MerchantSummary) => {
    setDrawerSource({
      kind: 'merchant',
      key: m.merchant.trim().toLowerCase(),
      title: m.merchant,
    });
  }, []);

  const handleOpenSubscriptionDrawer = useCallback((s: RecurringSubscriptionItem) => {
    setDrawerSource({
      kind: 'subscription',
      key: s.merchant.trim().toLowerCase(),
      title: s.merchant,
    });
  }, []);

  const handleOpenChannelDrawer = useCallback((ch: SpendChannelBreakdownItem) => {
    setDrawerSource({
      kind: 'channel',
      key: ch.key,
      title: ch.label,
    });
  }, []);

  const handleOpenCcRepaymentsDrawer = useCallback(() => {
    setDrawerSource({
      kind: 'cc_repayments',
      title: 'Card Bill Payments Confirmed',
    });
  }, []);

  const handleSelectTxnFromDrawer = useCallback(
    (txn: TransactionDetailItem) => {
      setPausedDrawer(drawerSource);
      setDrawerSource(null);
      setSelectedTxn(txn);
    },
    [drawerSource]
  );

  const handleCloseDetailSheet = useCallback(() => {
    setSelectedTxn(null);
    if (pausedDrawer) {
      setDrawerSource(pausedDrawer);
      setPausedDrawer(null);
    }
  }, [pausedDrawer]);

  const activeFilterCount = useMemo(() => {
    let c = 0;
    if (type !== 'all') c++;
    if (categoryId !== null) c++;
    if (accountId !== null) c++;
    if (datePreset !== 'all') c++;
    if (!includeExcluded) c++;
    return c;
  }, [type, categoryId, accountId, datePreset, includeExcluded]);

  // Group only the loaded page by date with daily subtotals
  const sections: DateSection[] = useMemo(() => {
    const todayStart = startOfDayMs(Date.now());
    const map = new Map<number, TransactionDetailItem[]>();
    for (const txn of items) {
      const key = startOfDayMs(txn.timestamp);
      const list = map.get(key) ?? [];
      list.push(txn);
      map.set(key, list);
    }
    return Array.from(map.entries())
      .sort((a, b) => b[0] - a[0])
      .map(([dayKey, list]) => {
        const dailyDebitTotal = list
          .filter((t) => !t.isExcluded && t.type === 'debit')
          .reduce((sum, t) => sum + t.amount, 0);
        return {
          title: formatDateSectionTitle(dayKey, todayStart),
          dayKey,
          dailyDebitTotal,
          data: list,
        };
      });
  }, [items]);

  const handleSelectTab = useCallback(
    (mode: 'feed' | 'insights') => {
      Haptics.selectionAsync().catch(() => {});
      setSelectedTab(mode);
      if (mode === appliedTab) return;
      startTabTransition(() => {
        setAppliedTab(mode);
      });
    },
    [appliedTab, startTabTransition]
  );

  const handleLoadMore = useCallback(() => {
    if (!hasMore || isLoading || isLoadingMore) return;
    setPageSize((prev) => prev + LEDGER_PAGE_STEP);
  }, [hasMore, isLoading, isLoadingMore]);

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-bg">
      <View className="gap-3 px-4 pt-3 pb-3">
        <View className="flex-row items-center justify-between">
          <AppText variant="title" weight="700">
            Ledger
          </AppText>
          <View className="flex-row items-center gap-2">
            <Pressable
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setShowPresets(true);
              }}
              className="flex-row items-center gap-1 rounded-xl border border-border bg-surface px-2.5 py-1.5 active:opacity-75">
              <Clock size={14} color={theme.colors.primary} />
              <AppText variant="caption" weight="600" colorRole="accent">
                {PRESET_LABEL[datePreset]}
              </AppText>
            </Pressable>
            <Pressable
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setShowCalendar(true);
              }}
              className="h-8 w-8 items-center justify-center rounded-xl border border-border bg-surface active:opacity-75">
              <Calendar size={15} color={theme.colors.text} />
            </Pressable>
          </View>
        </View>

        <View className="flex-row gap-1 rounded-xl border border-border bg-elevated p-1">
          {(['feed', 'insights'] as const).map((mode) => {
            const active = selectedTab === mode;
            return (
              <Pressable
                key={mode}
                onPress={() => handleSelectTab(mode)}
                className={`flex-1 items-center rounded-lg py-2 ${active ? 'bg-surface' : ''}`}>
                <AppText
                  variant="caption"
                  weight="600"
                  colorRole={active ? 'primary' : 'muted'}>
                  {mode === 'feed' ? 'Transactions' : 'Insights'}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      </View>

      {appliedTab === 'feed' ? (
        <>
          <View className="flex-row gap-2 px-4">
            <View className="h-[42px] flex-1 flex-row items-center gap-2 rounded-xl border border-border bg-surface px-3">
              <Search size={16} color={theme.colors.textMuted} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Search merchant, bank, ref, notes..."
                placeholderTextColor={theme.colors.textMuted}
                className="flex-1 text-[14px] text-fg"
              />
              {search ? (
                <Pressable onPress={() => setSearch('')} hitSlop={8}>
                  <X size={15} color={theme.colors.textMuted} />
                </Pressable>
              ) : null}
            </View>

            <Pressable
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setShowFilters(true);
              }}
              className={`h-[42px] min-w-[44px] flex-row items-center justify-center gap-1 rounded-xl border px-3 ${
                activeFilterCount > 0
                  ? 'border-accent bg-accentMuted'
                  : 'border-border bg-surface'
              }`}>
              <SlidersHorizontal
                size={16}
                color={
                  activeFilterCount > 0 ? theme.colors.primary : theme.colors.textSecondary
                }
              />
              {activeFilterCount > 0 ? (
                <AppText variant="caption" weight="700" colorRole="accent" tabular>
                  {activeFilterCount}
                </AppText>
              ) : null}
            </Pressable>
          </View>

          {/* Horizontal Quick Filter Chips */}
          <View className="py-2.5">
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingHorizontal: 16, gap: 8, alignItems: 'center' }}>
              {(['all', 'debit', 'credit'] as const).map((t) => {
                const active = type === t;
                return (
                  <Pressable
                    key={t}
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      setType(t);
                    }}
                    className={`rounded-full border px-3 py-1.5 active:opacity-75 ${
                      active ? 'border-accent bg-accentMuted' : 'border-border bg-surface'
                    }`}>
                    <AppText
                      variant="caption"
                      weight="600"
                      colorRole={active ? 'accent' : 'secondary'}>
                      {t === 'all' ? 'All' : t === 'debit' ? 'Debits' : 'Credits'}
                    </AppText>
                  </Pressable>
                );
              })}

              {categories.map((cat) => {
                const active = categoryId === cat.id;
                return (
                  <Pressable
                    key={cat.id}
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      setCategoryId(active ? null : cat.id);
                    }}
                    className={`rounded-full border px-3 py-1.5 active:opacity-75 ${
                      active ? 'border-accent bg-accentMuted' : 'border-border bg-surface'
                    }`}>
                    <AppText
                      variant="caption"
                      weight="600"
                      colorRole={active ? 'accent' : 'secondary'}>
                      {cat.name}
                    </AppText>
                  </Pressable>
                );
              })}
            </ScrollView>

            <View className="mt-2 flex-row items-center justify-between px-4">
              <AppText variant="caption" colorRole="muted" tabular>
                {totalCount} transaction{totalCount === 1 ? '' : 's'}
              </AppText>
              <AppText variant="caption" weight="600" colorRole="secondary" tabular>
                Total Debit: {formatCurrency(netDebitTotal, { decimals: 0 })}
              </AppText>
            </View>
          </View>

          <View className={`flex-1 ${isFilterStale || isTabPending || isLoading ? 'opacity-80' : ''}`}>
            <LedgerFeedSectionList
              listKey={filterListKey}
              sections={sections}
              totalCount={totalCount}
              isLoading={isLoading}
              isLoadingMore={isLoadingMore}
              hasMore={hasMore}
              activeFilterCount={activeFilterCount}
              hasSearch={Boolean(search)}
              mutedColor={theme.colors.textMuted}
              onSelectTransaction={setSelectedTxn}
              onLoadMore={handleLoadMore}
              onResetFilters={resetFilters}
            />
          </View>
        </>
      ) : (
        <View className={`flex-1 ${isTabPending ? 'opacity-80' : ''}`}>
          <LedgerInsightsView
            insights={insights}
            isLoading={insightsLoading}
            datePreset={datePreset}
            primaryColor={theme.colors.primary}
            mutedColor={theme.colors.textMuted}
            onSelectMerchant={handleOpenMerchantDrawer}
            onSelectSubscription={handleOpenSubscriptionDrawer}
            onSelectChannel={handleOpenChannelDrawer}
            onSelectCcRepayments={handleOpenCcRepaymentsDrawer}
          />
        </View>
      )}

      {/* Filter Bottom Sheet (mounted lazily when opened) */}
      {showFilters ? (
        <Sheet
          visible
          onClose={() => setShowFilters(false)}
          title="Filter Ledger"
          subtitle="Narrow transactions by timeframe, account, category, or exclusion">
          <View className="gap-4">
            <View>
              <AppText variant="label" colorRole="secondary" className="mb-2">
                DATE RANGE
              </AppText>
              <View className="flex-row flex-wrap gap-2">
                {(
                  [
                    ['all', 'All Time'],
                    ['7d', 'Last 7 Days'],
                    ['30d', 'Last 30 Days'],
                    ['this_month', 'This Month'],
                    ['last_month', 'Last Month'],
                  ] as const
                ).map(([key, label]) => {
                  const active = datePreset === key;
                  return (
                    <Pressable
                      key={key}
                      onPress={() => setDatePreset(key)}
                      className={`rounded-xl border px-3 py-2 ${
                        active ? 'border-accent bg-accentMuted' : 'border-border bg-elevated'
                      }`}>
                      <AppText
                        variant="caption"
                        weight="600"
                        colorRole={active ? 'accent' : 'secondary'}>
                        {label}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View>
              <AppText variant="label" colorRole="secondary" className="mb-2">
                CATEGORY
              </AppText>
              <View className="flex-row flex-wrap gap-2">
                <Pressable
                  onPress={() => setCategoryId(null)}
                  className={`rounded-xl border px-3 py-2 ${
                    categoryId === null
                      ? 'border-accent bg-accentMuted'
                      : 'border-border bg-elevated'
                  }`}>
                  <AppText
                    variant="caption"
                    weight="600"
                    colorRole={categoryId === null ? 'accent' : 'secondary'}>
                    All Categories
                  </AppText>
                </Pressable>
                {categories.map((cat) => {
                  const active = categoryId === cat.id;
                  return (
                    <Pressable
                      key={cat.id}
                      onPress={() => setCategoryId(active ? null : cat.id)}
                      className={`rounded-xl border px-3 py-2 ${
                        active ? 'border-accent bg-accentMuted' : 'border-border bg-elevated'
                      }`}>
                      <AppText
                        variant="caption"
                        weight="600"
                        colorRole={active ? 'accent' : 'secondary'}>
                        {cat.name}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {accounts.length > 0 ? (
              <View>
                <AppText variant="label" colorRole="secondary" className="mb-2">
                  BANK / ACCOUNT
                </AppText>
                <View className="flex-row flex-wrap gap-2">
                  <Pressable
                    onPress={() => setAccountId(null)}
                    className={`rounded-xl border px-3 py-2 ${
                      accountId === null
                        ? 'border-accent bg-accentMuted'
                        : 'border-border bg-elevated'
                    }`}>
                    <AppText
                      variant="caption"
                      weight="600"
                      colorRole={accountId === null ? 'accent' : 'secondary'}>
                      All Accounts
                    </AppText>
                  </Pressable>
                  {accounts.map((acct) => {
                    const active = accountId === acct.id;
                    return (
                      <Pressable
                        key={acct.id}
                        onPress={() => setAccountId(active ? null : acct.id)}
                        className={`rounded-xl border px-3 py-2 ${
                          active ? 'border-accent bg-accentMuted' : 'border-border bg-elevated'
                        }`}>
                        <AppText
                          variant="caption"
                          weight="600"
                          colorRole={active ? 'accent' : 'secondary'}>
                          {acct.bankName} ••{acct.last4Digits}
                        </AppText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            <View className="flex-row items-center justify-between rounded-xl border border-border bg-elevated px-3.5 py-3">
              <AppText variant="body" weight="500">
                Show Excluded Transactions
              </AppText>
              <Switch
                value={includeExcluded}
                onValueChange={setIncludeExcluded}
                trackColor={{ false: theme.colors.borderStrong, true: theme.colors.primary }}
              />
            </View>

            <View className="mt-1 flex-row gap-2.5">
              <Button
                label="Reset"
                variant="secondary"
                onPress={resetFilters}
                style={{ flex: 1 }}
              />
              <Button
                label="Apply Filters"
                onPress={() => setShowFilters(false)}
                style={{ flex: 2 }}
              />
            </View>
          </View>
        </Sheet>
      ) : null}

      {showPresets ? (
        <QuickPresetsModal
          visible
          currentPreset={datePreset}
          onSelect={setDatePreset}
          onOpenCalendar={() => setShowCalendar(true)}
          onClose={() => setShowPresets(false)}
        />
      ) : null}

      {showCalendar ? (
        <CalendarSpendModal
          visible
          onSelectTransaction={setSelectedTxn}
          onClose={() => setShowCalendar(false)}
        />
      ) : null}

      {drawerSource ? (
        <Sheet
          visible
          onClose={() => {
            setDrawerSource(null);
            setPausedDrawer(null);
          }}
          title={drawerSource.title}
          subtitle={drawerSubtitle}
          scrollable={false}>
          <FlatList
            data={drawerItems}
            keyExtractor={(item) => String(item.id)}
            showsVerticalScrollIndicator={false}
            style={{ maxHeight: 460 }}
            contentContainerStyle={{ paddingBottom: 12 }}
            renderItem={({ item, index }) => (
              <View
                className={`border-x border-b border-border bg-elevated px-3.5 ${
                  index === 0 ? 'rounded-t-2xl border-t' : ''
                } ${index === drawerItems.length - 1 ? 'rounded-b-2xl' : ''}`}>
                <TransactionRow
                  item={item}
                  onPress={handleSelectTxnFromDrawer}
                  showDivider={false}
                />
              </View>
            )}
            ListEmptyComponent={
              <View className="items-center py-8">
                <AppText variant="caption" colorRole="muted">
                  No transactions in this group for {PRESET_LABEL[datePreset].toLowerCase()}.
                </AppText>
              </View>
            }
          />
        </Sheet>
      ) : null}

      {selectedTxn ? (
        <TransactionDetailSheet
          transaction={selectedTxn}
          visible
          onClose={handleCloseDetailSheet}
        />
      ) : null}
    </SafeAreaView>
  );
}
