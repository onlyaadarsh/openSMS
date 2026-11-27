import * as Haptics from 'expo-haptics';
import {
  CalendarClock,
  Repeat,
  Search,
  SlidersHorizontal,
  Store,
  X,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  AppText,
  Badge,
  Button,
  Card,
  Sheet,
  TransactionDetailSheet,
  TransactionRow,
} from '@/components';
import {
  type AccountRow,
  type CategoryRow,
  getAllAccounts,
  getAllCategories,
  getInsightsSummary,
  getTransactionsWithDetails,
  type InsightsSummary,
  type TransactionDetailItem,
} from '@/db';
import { type DateRangePreset, useAppStore, useFilterStore } from '@/store';
import { useTheme } from '@/theme';
import { formatCurrency } from '@/utils/currency';
import {
  daysAgoMs,
  endOfMonthMs,
  formatShortDate,
  previousMonthRangeMs,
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

export default function LedgerScreen() {
  const { theme } = useTheme();
  const dataVersion = useAppStore((s) => s.dataVersion);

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

  const [tab, setTab] = useState<'feed' | 'insights'>('feed');
  const [items, setItems] = useState<TransactionDetailItem[]>([]);
  const [insights, setInsights] = useState<InsightsSummary | null>(null);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [selectedTxn, setSelectedTxn] = useState<TransactionDetailItem | null>(null);
  const [showFilters, setShowFilters] = useState(false);

  const loadData = useCallback(async () => {
    const range = resolveDateRange(datePreset);
    const [txns, ins, cats, accts] = await Promise.all([
      getTransactionsWithDetails({
        search,
        type,
        categoryId,
        accountId,
        startDate: range.start,
        endDate: range.end,
        includeExcluded,
      }),
      getInsightsSummary(),
      getAllCategories(),
      getAllAccounts(),
    ]);
    setItems(txns);
    setInsights(ins);
    setCategories(cats);
    setAccounts(accts);
  }, [search, type, categoryId, accountId, datePreset, includeExcluded]);

  useEffect(() => {
    loadData().catch(() => {});
  }, [loadData, dataVersion]);

  const activeFilterCount = useMemo(() => {
    let c = 0;
    if (type !== 'all') c++;
    if (categoryId !== null) c++;
    if (accountId !== null) c++;
    if (datePreset !== 'all') c++;
    if (!includeExcluded) c++;
    return c;
  }, [type, categoryId, accountId, datePreset, includeExcluded]);

  const netDebitTotal = useMemo(
    () =>
      items
        .filter((t) => !t.isExcluded && t.type === 'debit')
        .reduce((acc, t) => acc + t.amount, 0),
    [items]
  );

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View style={styles.header}>
        <AppText variant="title" weight="700">
          Ledger & Analytics
        </AppText>

        <View
          style={[
            styles.segmentWrap,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.border,
            },
          ]}>
          {(['feed', 'insights'] as const).map((mode) => {
            const active = tab === mode;
            return (
              <Pressable
                key={mode}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setTab(mode);
                }}
                style={[
                  styles.segmentBtn,
                  active && { backgroundColor: theme.colors.surface },
                ]}>
                <AppText
                  variant="caption"
                  weight="600"
                  style={{
                    color: active ? theme.colors.text : theme.colors.textMuted,
                  }}>
                  {mode === 'feed' ? 'Transactions' : 'Insights'}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      </View>

      {tab === 'feed' ? (
        <>
          <View style={styles.searchRow}>
            <View
              style={[
                styles.searchInputWrap,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                },
              ]}>
              <Search size={16} color={theme.colors.textMuted} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Search merchant, bank, ref, notes..."
                placeholderTextColor={theme.colors.textMuted}
                style={[styles.searchInput, { color: theme.colors.text }]}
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
              style={[
                styles.filterBtn,
                {
                  backgroundColor:
                    activeFilterCount > 0 ? theme.colors.primaryMuted : theme.colors.surface,
                  borderColor:
                    activeFilterCount > 0 ? theme.colors.primary : theme.colors.border,
                },
              ]}>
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

          <View style={styles.quickChipRow}>
            {(['all', 'debit', 'credit'] as const).map((t) => {
              const active = type === t;
              return (
                <Pressable
                  key={t}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setType(t);
                  }}
                  style={[
                    styles.quickChip,
                    {
                      backgroundColor: active
                        ? theme.colors.primaryMuted
                        : theme.colors.surface,
                      borderColor: active ? theme.colors.primary : theme.colors.border,
                    },
                  ]}>
                  <AppText
                    variant="caption"
                    weight="600"
                    style={{
                      color: active ? theme.colors.primary : theme.colors.textSecondary,
                    }}>
                    {t === 'all' ? 'All' : t === 'debit' ? 'Debits' : 'Credits'}
                  </AppText>
                </Pressable>
              );
            })}

            {categoryId ? (
              <Pressable
                onPress={() => setCategoryId(null)}
                style={[
                  styles.quickChip,
                  {
                    backgroundColor: theme.colors.primaryMuted,
                    borderColor: theme.colors.primary,
                  },
                ]}>
                <AppText variant="caption" weight="600" colorRole="accent">
                  {categories.find((c) => c.id === categoryId)?.name ?? 'Category'} ×
                </AppText>
              </Pressable>
            ) : null}

            <View style={{ flex: 1 }} />
            <AppText variant="caption" colorRole="secondary" tabular>
              {items.length} txns · {formatCurrency(netDebitTotal, { decimals: 0 })}
            </AppText>
          </View>

          <FlatList
            data={items}
            keyExtractor={(item) => String(item.id)}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={
              <Card padding="lg" style={{ marginTop: 12, alignItems: 'center', gap: 8 }}>
                <AppText variant="subtitle">No matching transactions</AppText>
                <AppText variant="caption" colorRole="secondary" style={{ textAlign: 'center' }}>
                  Try clearing active filters or simulating a new SMS/notification.
                </AppText>
                {activeFilterCount > 0 || search ? (
                  <Button
                    label="Reset Filters"
                    size="sm"
                    variant="secondary"
                    onPress={resetFilters}
                  />
                ) : null}
              </Card>
            }
            renderItem={({ item, index }) => (
              <View
                style={[
                  styles.rowCardShell,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                    borderTopLeftRadius: index === 0 ? 16 : 0,
                    borderTopRightRadius: index === 0 ? 16 : 0,
                    borderBottomLeftRadius: index === items.length - 1 ? 16 : 0,
                    borderBottomRightRadius: index === items.length - 1 ? 16 : 0,
                    borderTopWidth: index === 0 ? 1 : 0,
                  },
                ]}>
                <TransactionRow
                  item={item}
                  onPress={setSelectedTxn}
                  showDivider={index < items.length - 1}
                />
              </View>
            )}
          />
        </>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.insightsContent}>
          {/* Recurring & Subscriptions */}
          <Card padding="md">
            <View style={styles.cardTitleRow}>
              <Repeat size={16} color={theme.colors.primary} />
              <AppText variant="label" colorRole="secondary">
                RECURRING & SUBSCRIPTIONS
              </AppText>
            </View>

            {insights && insights.recurringSubscriptions.length > 0 ? (
              <View style={{ marginTop: 10 }}>
                {insights.recurringSubscriptions.map((sub, idx) => (
                  <View
                    key={sub.merchant}
                    style={[
                      styles.insightRow,
                      idx < insights.recurringSubscriptions.length - 1 && {
                        borderBottomWidth: 1,
                        borderBottomColor: theme.colors.border,
                      },
                    ]}>
                    <View style={{ flex: 1 }}>
                      <AppText variant="body" weight="600">
                        {sub.merchant}
                      </AppText>
                      <AppText variant="caption" colorRole="secondary">
                        {sub.cadenceLabel} · {sub.occurrences} payment
                        {sub.occurrences > 1 ? 's' : ''} · Last {formatShortDate(sub.lastPaidAt)}
                      </AppText>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 4 }}>
                      <AppText variant="body" weight="600" tabular>
                        {formatCurrency(sub.estimatedAmount, { decimals: 0 })}
                      </AppText>
                      <Badge label={sub.categoryName} tone="neutral" />
                    </View>
                  </View>
                ))}
              </View>
            ) : (
              <AppText variant="caption" colorRole="secondary" style={{ marginTop: 10 }}>
                Recurring charges appear automatically once subscriptions repeat across cycles.
              </AppText>
            )}
          </Card>

          {/* Top Merchants */}
          <Card padding="md">
            <View style={styles.cardTitleRow}>
              <Store size={16} color={theme.colors.primary} />
              <AppText variant="label" colorRole="secondary">
                TOP MERCHANTS (ALL TIME)
              </AppText>
            </View>

            {insights && insights.topMerchants.length > 0 ? (
              <View style={{ marginTop: 10 }}>
                {insights.topMerchants.map((m, idx) => (
                  <View
                    key={m.merchant}
                    style={[
                      styles.insightRow,
                      idx < insights.topMerchants.length - 1 && {
                        borderBottomWidth: 1,
                        borderBottomColor: theme.colors.border,
                      },
                    ]}>
                    <View style={{ flex: 1 }}>
                      <AppText variant="body" weight="600">
                        {idx + 1}. {m.merchant}
                      </AppText>
                      <AppText variant="caption" colorRole="secondary">
                        {m.count} transaction{m.count > 1 ? 's' : ''}
                      </AppText>
                    </View>
                    <AppText variant="body" weight="600" tabular>
                      {formatCurrency(m.totalSpent, { decimals: 0 })}
                    </AppText>
                  </View>
                ))}
              </View>
            ) : (
              <AppText variant="caption" colorRole="secondary" style={{ marginTop: 10 }}>
                No debit transactions tracked yet.
              </AppText>
            )}
          </Card>

          {/* Monthly Category Comparisons */}
          <Card padding="md">
            <View style={styles.cardTitleRow}>
              <CalendarClock size={16} color={theme.colors.primary} />
              <AppText variant="label" colorRole="secondary">
                MONTHLY CATEGORY COMPARISON
              </AppText>
            </View>

            {insights && insights.categoryComparisons.length > 0 ? (
              <View style={{ marginTop: 12, gap: 14 }}>
                {insights.categoryComparisons.map((c) => {
                  const maxVal = Math.max(c.currentMonth, c.previousMonth, 1);
                  return (
                    <View key={c.categoryId} style={{ gap: 6 }}>
                      <View style={styles.compHeader}>
                        <AppText variant="body" weight="600">
                          {c.name}
                        </AppText>
                        <View style={styles.compValues}>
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
                      <View
                        style={[
                          styles.compTrack,
                          { backgroundColor: theme.colors.surfaceElevated },
                        ]}>
                        <View
                          style={[
                            styles.compBar,
                            {
                              width: `${Math.max(4, (c.currentMonth / maxVal) * 100)}%`,
                              backgroundColor: c.color,
                            },
                          ]}
                        />
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : (
              <AppText variant="caption" colorRole="secondary" style={{ marginTop: 10 }}>
                Category trends populate as you log expenses across months.
              </AppText>
            )}
          </Card>
        </ScrollView>
      )}

      {/* Filter Sheet */}
      <Sheet
        visible={showFilters}
        onClose={() => setShowFilters(false)}
        title="Filter Ledger"
        subtitle="Narrow transactions by timeframe, account, category, or exclusion">
        <View style={{ gap: 16 }}>
          <View>
            <AppText variant="label" colorRole="secondary" style={{ marginBottom: 8 }}>
              DATE RANGE
            </AppText>
            <View style={styles.filterChipGrid}>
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
                    style={[
                      styles.filterOption,
                      {
                        backgroundColor: active
                          ? theme.colors.primaryMuted
                          : theme.colors.surfaceElevated,
                        borderColor: active ? theme.colors.primary : theme.colors.border,
                      },
                    ]}>
                    <AppText
                      variant="caption"
                      weight="600"
                      style={{
                        color: active ? theme.colors.primary : theme.colors.textSecondary,
                      }}>
                      {label}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View>
            <AppText variant="label" colorRole="secondary" style={{ marginBottom: 8 }}>
              CATEGORY
            </AppText>
            <View style={styles.filterChipGrid}>
              <Pressable
                onPress={() => setCategoryId(null)}
                style={[
                  styles.filterOption,
                  {
                    backgroundColor:
                      categoryId === null
                        ? theme.colors.primaryMuted
                        : theme.colors.surfaceElevated,
                    borderColor:
                      categoryId === null ? theme.colors.primary : theme.colors.border,
                  },
                ]}>
                <AppText
                  variant="caption"
                  weight="600"
                  style={{
                    color:
                      categoryId === null ? theme.colors.primary : theme.colors.textSecondary,
                  }}>
                  All Categories
                </AppText>
              </Pressable>
              {categories.map((cat) => {
                const active = categoryId === cat.id;
                return (
                  <Pressable
                    key={cat.id}
                    onPress={() => setCategoryId(active ? null : cat.id)}
                    style={[
                      styles.filterOption,
                      {
                        backgroundColor: active
                          ? theme.colors.primaryMuted
                          : theme.colors.surfaceElevated,
                        borderColor: active ? theme.colors.primary : theme.colors.border,
                      },
                    ]}>
                    <AppText
                      variant="caption"
                      weight="600"
                      style={{
                        color: active ? theme.colors.primary : theme.colors.textSecondary,
                      }}>
                      {cat.name}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {accounts.length > 0 ? (
            <View>
              <AppText variant="label" colorRole="secondary" style={{ marginBottom: 8 }}>
                BANK / ACCOUNT
              </AppText>
              <View style={styles.filterChipGrid}>
                <Pressable
                  onPress={() => setAccountId(null)}
                  style={[
                    styles.filterOption,
                    {
                      backgroundColor:
                        accountId === null
                          ? theme.colors.primaryMuted
                          : theme.colors.surfaceElevated,
                      borderColor:
                        accountId === null ? theme.colors.primary : theme.colors.border,
                    },
                  ]}>
                  <AppText variant="caption" weight="600">
                    All Accounts
                  </AppText>
                </Pressable>
                {accounts.map((acct) => {
                  const active = accountId === acct.id;
                  return (
                    <Pressable
                      key={acct.id}
                      onPress={() => setAccountId(active ? null : acct.id)}
                      style={[
                        styles.filterOption,
                        {
                          backgroundColor: active
                            ? theme.colors.primaryMuted
                            : theme.colors.surfaceElevated,
                          borderColor: active ? theme.colors.primary : theme.colors.border,
                        },
                      ]}>
                      <AppText variant="caption" weight="600">
                        {acct.bankName} ••{acct.last4Digits}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          <View
            style={[
              styles.switchRow,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
              },
            ]}>
            <AppText variant="body" weight="500">
              Show Excluded Transactions
            </AppText>
            <Switch
              value={includeExcluded}
              onValueChange={setIncludeExcluded}
              trackColor={{ false: theme.colors.borderStrong, true: theme.colors.primary }}
            />
          </View>

          <View style={styles.sheetActions}>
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

      <TransactionDetailSheet
        transaction={selectedTxn}
        visible={Boolean(selectedTxn)}
        onClose={() => setSelectedTxn(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
    gap: 12,
  },
  segmentWrap: {
    flexDirection: 'row',
    borderRadius: 12,
    borderWidth: 1,
    padding: 3,
    gap: 3,
  },
  segmentBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: 9,
  },
  searchRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    gap: 8,
  },
  searchInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 42,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
  },
  filterBtn: {
    height: 42,
    minWidth: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  quickChipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
    flexWrap: 'wrap',
  },
  quickChip: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 28,
  },
  rowCardShell: {
    paddingHorizontal: 14,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderBottomWidth: 1,
  },
  insightsContent: {
    paddingHorizontal: 16,
    paddingBottom: 28,
    gap: 14,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  insightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    gap: 12,
  },
  compHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  compValues: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  compTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  compBar: {
    height: 6,
    borderRadius: 3,
  },
  filterChipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterOption: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  sheetActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
});
