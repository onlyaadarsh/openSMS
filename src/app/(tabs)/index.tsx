import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  Plus,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  AppText,
  Badge,
  Button,
  Card,
  CategoryIcon,
  ManualMessageSheet,
  SpendTrendChart,
  TransactionDetailSheet,
  TransactionRow,
} from '@/components';
import {
  type DashboardSummary,
  getDashboardSummary,
  seedSampleDataset,
  type TransactionDetailItem,
} from '@/db';
import { useAppStore, useFilterStore } from '@/store';
import { useTheme } from '@/theme';
import { formatCurrency } from '@/utils/currency';
import { formatMonthYear } from '@/utils/date';

export default function DashboardScreen() {
  const { theme } = useTheme();
  const dataVersion = useAppStore((s) => s.dataVersion);
  const bumpDataVersion = useAppStore((s) => s.bumpDataVersion);
  const setDemoSeeded = useAppStore((s) => s.setDemoSeeded);
  const setCategoryId = useFilterStore((s) => s.setCategoryId);

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedTxn, setSelectedTxn] = useState<TransactionDetailItem | null>(null);
  const [showSimulate, setShowSimulate] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const load = useCallback(async () => {
    const data = await getDashboardSummary();
    setSummary(data);
  }, []);

  useEffect(() => {
    load().catch(() => {});
  }, [load, dataVersion]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  };

  const handleSeedDemo = async () => {
    setSeeding(true);
    try {
      await seedSampleDataset();
      setDemoSeeded(true);
      bumpDataVersion();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } finally {
      setSeeding(false);
    }
  };

  const handleCategoryPress = (categoryId: number) => {
    Haptics.selectionAsync().catch(() => {});
    setCategoryId(categoryId);
    router.push('/(tabs)/ledger');
  };

  const delta = summary?.spendDeltaPercent ?? null;
  const deltaImproved = delta !== null && delta <= 0;

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View style={styles.topHeader}>
        <View>
          <View style={styles.brandRow}>
            <AppText variant="title" weight="700">
              openSMS
            </AppText>
            <View
              style={[
                styles.offlinePill,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: theme.colors.border,
                },
              ]}>
              <ShieldCheck size={12} color={theme.colors.primary} />
              <AppText variant="caption" colorRole="secondary" style={{ fontSize: 11 }}>
                On-Device
              </AppText>
            </View>
          </View>
          <AppText variant="caption" colorRole="muted" style={{ marginTop: 2 }}>
            {formatMonthYear()} · Local SQLite Ledger
          </AppText>
        </View>

        <Pressable
          onPress={() => {
            Haptics.selectionAsync().catch(() => {});
            setShowSimulate(true);
          }}
          style={({ pressed }) => [
            styles.simBtn,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              opacity: pressed ? 0.75 : 1,
            },
          ]}>
          <Plus size={16} color={theme.colors.primary} strokeWidth={2} />
          <AppText variant="caption" weight="600" colorRole="accent">
            Test Alert
          </AppText>
        </Pressable>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.colors.primary}
          />
        }
        contentContainerStyle={styles.scrollContent}>
        {/* Hero Metric Card */}
        <Card padding="lg">
          <View style={styles.heroTopRow}>
            <AppText variant="label" colorRole="secondary">
              MONTHLY SPEND
            </AppText>
            {delta !== null ? (
              <View
                style={[
                  styles.deltaPill,
                  {
                    backgroundColor: deltaImproved
                      ? theme.colors.positiveMuted
                      : theme.colors.negativeMuted,
                  },
                ]}>
                {deltaImproved ? (
                  <TrendingDown size={12} color={theme.colors.positive} />
                ) : (
                  <TrendingUp size={12} color={theme.colors.negative} />
                )}
                <AppText
                  variant="caption"
                  weight="600"
                  tabular
                  style={{
                    color: deltaImproved ? theme.colors.positive : theme.colors.negative,
                    fontSize: 11,
                  }}>
                  {delta > 0 ? `+${delta}%` : `${delta}%`} vs last mo
                </AppText>
              </View>
            ) : (
              <Badge label="First tracked month" tone="neutral" />
            )}
          </View>

          <AppText variant="hero" tabular style={{ marginTop: 8 }}>
            {formatCurrency(summary?.monthSpend ?? 0)}
          </AppText>

          {/* Budget Progress Bar */}
          {summary && summary.totalMonthlyBudget > 0 ? (
            <View style={styles.budgetSection}>
              <View style={styles.budgetLabels}>
                <AppText variant="caption" colorRole="secondary" tabular>
                  {formatCurrency(summary.budgetRemaining, { decimals: 0 })} remaining
                </AppText>
                <AppText variant="caption" colorRole="muted" tabular>
                  {Math.round(summary.budgetUsedPercent)}% of{' '}
                  {formatCurrency(summary.totalMonthlyBudget, { compact: true })} budget
                </AppText>
              </View>
              <View
                style={[
                  styles.progressTrack,
                  { backgroundColor: theme.colors.surfaceElevated },
                ]}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${Math.min(100, summary.budgetUsedPercent)}%`,
                      backgroundColor:
                        summary.budgetUsedPercent >= 95
                          ? theme.colors.negative
                          : theme.colors.primary,
                    },
                  ]}
                />
              </View>
            </View>
          ) : null}

          <View
            style={[
              styles.flowRow,
              { borderTopColor: theme.colors.border },
            ]}>
            <View style={styles.flowItem}>
              <ArrowDownLeft size={14} color={theme.colors.positive} />
              <AppText variant="caption" colorRole="secondary">
                Income
              </AppText>
              <AppText variant="caption" weight="600" tabular>
                {formatCurrency(summary?.monthIncome ?? 0, { decimals: 0 })}
              </AppText>
            </View>
            <View style={[styles.flowDivider, { backgroundColor: theme.colors.border }]} />
            <View style={styles.flowItem}>
              <ArrowUpRight size={14} color={theme.colors.textSecondary} />
              <AppText variant="caption" colorRole="secondary">
                Transactions
              </AppText>
              <AppText variant="caption" weight="600" tabular>
                {summary?.transactionCount ?? 0}
              </AppText>
            </View>
          </View>
        </Card>

        {/* Empty State CTA when no transactions exist yet */}
        {summary && summary.recentTransactions.length === 0 ? (
          <Card elevated padding="lg" style={{ gap: 12 }}>
            <AppText variant="subtitle">No transactions tracked yet</AppText>
            <AppText variant="body" colorRole="secondary">
              Load realistic Indian bank & UPI sample messages, simulate an SMS alert, or grant
              SMS/Notification permissions to backfill your history.
            </AppText>
            <View style={{ gap: 8, marginTop: 4 }}>
              <Button
                label="Load Sample Dataset"
                icon={<Sparkles size={15} color={theme.colors.onPrimary} />}
                onPress={handleSeedDemo}
                loading={seeding}
                fullWidth
              />
              <Button
                label="Simulate Incoming SMS / UPI"
                variant="secondary"
                onPress={() => setShowSimulate(true)}
                fullWidth
              />
            </View>
          </Card>
        ) : null}

        {/* Daily Spend Trend Chart */}
        {summary && summary.dailyTrend.length > 0 ? (
          <SpendTrendChart points={summary.dailyTrend} />
        ) : null}

        {/* Top Categories Breakdown */}
        {summary && summary.topCategories.length > 0 ? (
          <Card padding="md">
            <View style={styles.sectionHeader}>
              <AppText variant="label" colorRole="secondary">
                TOP CATEGORIES THIS MONTH
              </AppText>
              <Pressable onPress={() => router.push('/(tabs)/ledger')}>
                <AppText variant="caption" weight="600" colorRole="accent">
                  Insights
                </AppText>
              </Pressable>
            </View>

            <View style={{ gap: 14, marginTop: 12 }}>
              {summary.topCategories.slice(0, 5).map((cat) => (
                <Pressable
                  key={cat.categoryId}
                  onPress={() => handleCategoryPress(cat.categoryId)}
                  style={({ pressed }) => [pressed && { opacity: 0.72 }]}>
                  <View style={styles.catRowTop}>
                    <View style={styles.catLabelLeft}>
                      <View
                        style={[
                          styles.catDotIcon,
                          { backgroundColor: `${cat.color}1A` },
                        ]}>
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
                  <View
                    style={[
                      styles.catBarTrack,
                      { backgroundColor: theme.colors.surfaceElevated },
                    ]}>
                    <View
                      style={[
                        styles.catBarFill,
                        {
                          width: `${Math.max(4, cat.sharePercent)}%`,
                          backgroundColor: cat.color,
                        },
                      ]}
                    />
                  </View>
                </Pressable>
              ))}
            </View>
          </Card>
        ) : null}

        {/* Accounts Balance Strip */}
        {summary && summary.accounts.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.accountsStrip}>
            {summary.accounts.map((acct) => (
              <Card key={acct.id} padding="md" style={styles.accountCard}>
                <AppText variant="caption" colorRole="secondary" numberOfLines={1}>
                  {acct.bankName}
                </AppText>
                <AppText variant="caption" colorRole="muted" tabular>
                  {acct.type === 'credit_card' ? 'Card' : 'A/C'} ••{acct.last4Digits}
                </AppText>
                <AppText variant="subtitle" tabular style={{ marginTop: 8 }}>
                  {acct.currentBalance !== null
                    ? formatCurrency(acct.currentBalance, { decimals: 0 })
                    : 'Synced'}
                </AppText>
              </Card>
            ))}
          </ScrollView>
        ) : null}

        {/* Recent Transactions */}
        {summary && summary.recentTransactions.length > 0 ? (
          <Card padding="md">
            <View style={styles.sectionHeader}>
              <AppText variant="label" colorRole="secondary">
                RECENT TRANSACTIONS
              </AppText>
              <Pressable
                onPress={() => router.push('/(tabs)/ledger')}
                style={styles.viewAllBtn}>
                <AppText variant="caption" weight="600" colorRole="accent">
                  View all
                </AppText>
                <ChevronRight size={14} color={theme.colors.primary} />
              </Pressable>
            </View>

            <View style={{ marginTop: 4 }}>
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

      <TransactionDetailSheet
        transaction={selectedTxn}
        visible={Boolean(selectedTxn)}
        onClose={() => setSelectedTxn(null)}
      />

      <ManualMessageSheet
        visible={showSimulate}
        onClose={() => setShowSimulate(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  offlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  simBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 28,
    gap: 14,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  deltaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  budgetSection: {
    marginTop: 14,
  },
  budgetLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: 6,
    borderRadius: 3,
  },
  flowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  flowItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  flowDivider: {
    width: 1,
    height: 16,
    marginHorizontal: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  viewAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  catRowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  catLabelLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  catDotIcon: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catBarTrack: {
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
  },
  catBarFill: {
    height: 5,
    borderRadius: 3,
  },
  accountsStrip: {
    gap: 10,
  },
  accountCard: {
    width: 152,
  },
});
