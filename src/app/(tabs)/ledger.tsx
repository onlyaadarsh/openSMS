import * as Haptics from 'expo-haptics';
import {
    Calendar,
    Clock,
    Search,
    SlidersHorizontal,
    X
} from 'lucide-react-native';
import {
    useCallback,
    useDeferredValue,
    useEffect,
    useMemo,
    useState,
    useTransition
} from 'react';

import {
    FlatList,
    Pressable,
    ScrollView,
    TextInput,
    View
} from 'react-native';

import { SafeAreaView } from 'react-native-safe-area-context';

import {
    AppText,
    CalendarSpendModal,
    QuickPresetsModal,
    Sheet,
    TransactionDetailSheet,
    TransactionRow
} from '@/components';

import { FilterComponent } from '@/components/filter/FilterComponent';
import { DateSection, LedgerFeedSectionList } from '@/components/Ledger/LedgerFeedSectionList';
import { LedgerInsightsView } from '@/components/Ledger/LedgerInsightsView';

import {
    type MerchantSummary,
    type RecurringSubscriptionItem,
    type SpendChannelBreakdownItem,
    type TransactionDetailItem,
    useLiveLedgerFeed,
    useLiveLedgerInsights
} from '@/db';

import { appConfig } from '@/config';
import { PRESET_LABEL } from '@/shared/constants';
import { useFilterStore } from '@/store';
import { useTheme } from '@/theme';
import { formatCurrency } from '@/utils/currency';

import {
    formatShortDate,
    resolveDateRange,
    startOfDayMs
} from '@/utils/date';

type InsightsDrawerSource =
  | { kind: 'merchant'; key: string; title: string }
  | { kind: 'subscription'; key: string; title: string }
  | { kind: 'channel'; key: string; title: string }
  | { kind: 'cc_repayments'; title: string };

function formatDateSectionTitle(dayStartMs: number, todayStart: number): string {
  if (dayStartMs === todayStart) return 'Today';
  if (dayStartMs === todayStart - 86_400_000) return 'Yesterday';
  return formatShortDate(dayStartMs);
}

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

  const [pageSize, setPageSize] = useState(appConfig.db.transactionsPageSize);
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
    setPageSize(appConfig.db.transactionsPageSize);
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
      Haptics.selectionAsync().catch(() => { });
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
    setPageSize((prev) => prev + appConfig.db.transactionsPageStep);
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
                Haptics.selectionAsync().catch(() => { });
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
                Haptics.selectionAsync().catch(() => { });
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
                Haptics.selectionAsync().catch(() => { });
                setShowFilters(true);
              }}
              className={`h-[42px] min-w-[44px] flex-row items-center justify-center gap-1 rounded-xl border px-3 ${activeFilterCount > 0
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
                      Haptics.selectionAsync().catch(() => { });
                      setType(t);
                    }}
                    className={`rounded-full border px-3 py-1.5 active:opacity-75 ${active ? 'border-accent bg-accentMuted' : 'border-border bg-surface'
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
                      Haptics.selectionAsync().catch(() => { });
                      setCategoryId(active ? null : cat.id);
                    }}
                    className={`rounded-full border px-3 py-1.5 active:opacity-75 ${active ? 'border-accent bg-accentMuted' : 'border-border bg-surface'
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
        <FilterComponent
          title="Filter Transactions"
          subTitle="Select filters to narrow down your transactions"
          categories={categories}
          accounts={accounts}
          categoryId={categoryId}
          accountId={accountId}
          resetFilters={resetFilters}
          setCategoryId={setCategoryId}
          setAccountId={setAccountId}
          datePreset={datePreset}
          setDatePreset={setDatePreset}
          includeExcluded={false}
          setIncludeExcluded={setIncludeExcluded}
          setShowFilters={setShowFilters}
        />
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
                className={`border-x border-b border-border bg-elevated px-3.5 ${index === 0 ? 'rounded-t-2xl border-t' : ''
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
