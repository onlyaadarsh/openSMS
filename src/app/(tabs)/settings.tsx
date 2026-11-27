import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import {
  Check,
  ChevronRight,
  DatabaseBackup,
  Download,
  FlaskConical,
  History,
  Palette,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Wallet,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Badge, Button, Card, CategoryIcon, Sheet } from '@/components';
import {
  clearAllUserData,
  getAllCategories,
  getExportableTransactions,
  getFullBackupData,
  restoreFullBackupData,
  seedSampleDataset,
  updateCategoryBudget,
} from '@/db';
import type { CategoryRow } from '@/db/schema';
import {
  type BridgePermissionState,
  getNativePermissionState,
  runHistoricalSmsBackfill,
} from '@/services';
import { useAppStore } from '@/store';
import {
  ACCENT_PALETTES,
  type AccentPaletteId,
  type ThemeMode,
  useTheme,
} from '@/theme';
import { formatCurrency } from '@/utils/currency';
import {
  exportFullBackupJson,
  exportTransactionsCsv,
  pickAndReadBackupFile,
} from '@/utils/export';

const THEME_MODES: Array<{ id: ThemeMode; label: string }> = [
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'amoled', label: 'AMOLED' },
  { id: 'system', label: 'System' },
];

export default function SettingsScreen() {
  const { theme, mode, accentId, setMode, setAccentId } = useTheme();
  const dataVersion = useAppStore((s) => s.dataVersion);
  const bumpDataVersion = useAppStore((s) => s.bumpDataVersion);
  const resetAppState = useAppStore((s) => s.resetAppState);
  const setDemoSeeded = useAppStore((s) => s.setDemoSeeded);
  const setInitialBackfillDone = useAppStore((s) => s.setInitialBackfillDone);

  const [perms, setPerms] = useState<BridgePermissionState | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [showBudgets, setShowBudgets] = useState(false);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [budgetDrafts, setBudgetDrafts] = useState<Record<number, string>>({});

  const loadPerms = useCallback(async () => {
    const p = await getNativePermissionState();
    setPerms(p);
  }, []);

  useEffect(() => {
    loadPerms();
  }, [loadPerms, dataVersion]);

  const openBudgetEditor = async () => {
    const cats = await getAllCategories();
    setCategories(cats);
    const drafts: Record<number, string> = {};
    for (const c of cats) {
      drafts[c.id] = String(c.monthlyBudget || 0);
    }
    setBudgetDrafts(drafts);
    setShowBudgets(true);
  };

  const handleSaveBudgets = async () => {
    setBusy(true);
    try {
      for (const c of categories) {
        const val = Number.parseFloat(budgetDrafts[c.id] || '0');
        if (Number.isFinite(val)) {
          await updateCategoryBudget(c.id, val);
        }
      }
      bumpDataVersion();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setShowBudgets(false);
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = async () => {
    setBusy(true);
    try {
      const rows = await getExportableTransactions();
      await exportTransactionsCsv(rows);
      setStatusBanner(`Exported ${rows.length} transactions as CSV.`);
    } catch (e) {
      setStatusBanner(e instanceof Error ? e.message : 'CSV export failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleBackupJson = async () => {
    setBusy(true);
    try {
      const data = await getFullBackupData();
      await exportFullBackupJson(data);
      setStatusBanner(`Created local JSON backup (${data.transactions.length} transactions).`);
    } catch (e) {
      setStatusBanner(e instanceof Error ? e.message : 'JSON backup failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreJson = async () => {
    setBusy(true);
    try {
      const payload = await pickAndReadBackupFile();
      if (!payload) return;
      await restoreFullBackupData(payload);
      bumpDataVersion();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setStatusBanner(`Restored ${payload.transactions.length} transactions from backup.`);
    } catch (e) {
      setStatusBanner(e instanceof Error ? e.message : 'Invalid backup file.');
    } finally {
      setBusy(false);
    }
  };

  const handleSeedDemo = async () => {
    setBusy(true);
    try {
      const res = await seedSampleDataset();
      setDemoSeeded(true);
      bumpDataVersion();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setStatusBanner(
        `Sample dataset loaded: ${res.inserted} txns, ${res.deduplicated} deduped, ${res.bill} bills.`
      );
    } finally {
      setBusy(false);
    }
  };

  const handleBackfill = async () => {
    setBusy(true);
    try {
      const res = await runHistoricalSmsBackfill(3);
      setInitialBackfillDone(Date.now());
      bumpDataVersion();
      setStatusBanner(
        `SMS scan complete: ${res.inserted} new txns, ${res.deduplicated} deduped.`
      );
    } catch (e) {
      setStatusBanner(e instanceof Error ? e.message : 'SMS permission required.');
    } finally {
      setBusy(false);
    }
  };

  const handleClearAll = () => {
    Alert.alert(
      'Clear All Local Data',
      'This deletes all parsed transactions, accounts, custom merchant rules, and cached messages from SQLite. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear Everything',
          style: 'destructive',
          onPress: async () => {
            await clearAllUserData();
            resetAppState();
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
            setStatusBanner('All local SQLite records cleared.');
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View style={styles.header}>
        <AppText variant="title" weight="700">
          Settings & Theme Studio
        </AppText>
        <Badge label="Zero Cloud" tone="positive" />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}>
        {statusBanner ? (
          <Card elevated padding="sm" style={{ marginBottom: 4 }}>
            <AppText variant="caption" colorRole="accent" weight="600">
              {statusBanner}
            </AppText>
          </Card>
        ) : null}

        {/* Theme Studio */}
        <Card padding="md" style={{ gap: 16 }}>
          <View style={styles.sectionTitleRow}>
            <Palette size={16} color={theme.colors.primary} />
            <AppText variant="label" colorRole="secondary">
              APPEARANCE · THEME ENGINE
            </AppText>
          </View>

          <View>
            <AppText variant="caption" colorRole="muted" style={{ marginBottom: 8 }}>
              Surface Mode
            </AppText>
            <View style={styles.modeGrid}>
              {THEME_MODES.map((m) => {
                const active = mode === m.id;
                return (
                  <Pressable
                    key={m.id}
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      setMode(m.id);
                    }}
                    style={[
                      styles.modePill,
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
                      {m.label}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View>
            <AppText variant="caption" colorRole="muted" style={{ marginBottom: 10 }}>
              Accent Palette
            </AppText>
            <View style={styles.swatchRow}>
              {(Object.keys(ACCENT_PALETTES) as AccentPaletteId[]).map((id) => {
                const def = ACCENT_PALETTES[id];
                const active = accentId === id;
                return (
                  <Pressable
                    key={id}
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      setAccentId(id);
                    }}
                    style={styles.swatchItem}>
                    <View
                      style={[
                        styles.swatchOuter,
                        {
                          borderColor: active ? theme.colors.text : 'transparent',
                        },
                      ]}>
                      <View
                        style={[
                          styles.swatchCircle,
                          { backgroundColor: def.swatch },
                        ]}>
                        {active ? <Check size={14} color="#FFFFFF" strokeWidth={2.5} /> : null}
                      </View>
                    </View>
                    <AppText
                      variant="caption"
                      weight={active ? '600' : '400'}
                      colorRole={active ? 'primary' : 'secondary'}>
                      {def.label}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </Card>

        {/* Budgets & Parser Lab */}
        <Card padding="none">
          <Pressable
            onPress={openBudgetEditor}
            style={({ pressed }) => [
              styles.menuRow,
              { borderBottomColor: theme.colors.border, borderBottomWidth: 1 },
              pressed && styles.pressed,
            ]}>
            <View style={[styles.menuIcon, { backgroundColor: theme.colors.primaryMuted }]}>
              <Wallet size={17} color={theme.colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText variant="body" weight="600">
                Monthly Category Budgets
              </AppText>
              <AppText variant="caption" colorRole="secondary">
                Customize spend limits for Food, Travel, Shopping & Bills
              </AppText>
            </View>
            <ChevronRight size={16} color={theme.colors.textMuted} />
          </Pressable>

          <Pressable
            onPress={() => router.push('/parser-lab')}
            style={({ pressed }) => [styles.menuRow, pressed && styles.pressed]}>
            <View style={[styles.menuIcon, { backgroundColor: theme.colors.primaryMuted }]}>
              <FlaskConical size={17} color={theme.colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText variant="body" weight="600">
                Parser Lab
              </AppText>
              <AppText variant="caption" colorRole="secondary">
                Paste any bank SMS or notification to inspect regex extraction
              </AppText>
            </View>
            <ChevronRight size={16} color={theme.colors.textMuted} />
          </Pressable>
        </Card>

        {/* Native Ingestion & Permissions */}
        <Card padding="md" style={{ gap: 12 }}>
          <View style={styles.rowBetween}>
            <AppText variant="label" colorRole="secondary">
              ANDROID INGESTION BRIDGE
            </AppText>
            <Badge
              label={perms?.nativeAvailable ? 'Native Kotlin Ready' : 'Demo / JS Mode'}
              tone={perms?.nativeAvailable ? 'positive' : 'neutral'}
            />
          </View>

          <View style={styles.permSummary}>
            <Badge
              label={`SMS: ${perms?.readSms ? 'Granted' : 'Off'}`}
              tone={perms?.readSms ? 'positive' : 'neutral'}
            />
            <Badge
              label={`Notifications: ${perms?.notificationAccess ? 'Active' : 'Off'}`}
              tone={perms?.notificationAccess ? 'positive' : 'neutral'}
            />
          </View>

          <View style={styles.actionStack}>
            <Button
              label="Manage Permissions & Disclosure"
              variant="secondary"
              onPress={() => router.push('/disclosure')}
              fullWidth
            />
            {perms?.readSms ? (
              <Button
                label="Run 3-Month SMS Backfill"
                variant="secondary"
                icon={<History size={15} color={theme.colors.text} />}
                onPress={handleBackfill}
                loading={busy}
                fullWidth
              />
            ) : null}
            <Button
              label="Load / Refresh Sample Dataset"
              variant="secondary"
              icon={<Sparkles size={15} color={theme.colors.text} />}
              onPress={handleSeedDemo}
              loading={busy}
              fullWidth
            />
          </View>
        </Card>

        {/* Data & Privacy */}
        <Card padding="md" style={{ gap: 10 }}>
          <AppText variant="label" colorRole="secondary">
            DATA PORTABILITY & PRIVACY
          </AppText>

          <Button
            label="Export Transactions (CSV)"
            variant="secondary"
            icon={<Download size={15} color={theme.colors.text} />}
            onPress={handleExportCsv}
            loading={busy}
            fullWidth
          />
          <Button
            label="Export Local Backup (JSON)"
            variant="secondary"
            icon={<DatabaseBackup size={15} color={theme.colors.text} />}
            onPress={handleBackupJson}
            loading={busy}
            fullWidth
          />
          <Button
            label="Restore from Local Backup (JSON)"
            variant="secondary"
            icon={<Upload size={15} color={theme.colors.text} />}
            onPress={handleRestoreJson}
            loading={busy}
            fullWidth
          />
          <Button
            label="Clear All Local Data"
            variant="danger"
            icon={<Trash2 size={15} color={theme.colors.negative} />}
            onPress={handleClearAll}
            fullWidth
          />
        </Card>

        <Card elevated padding="md" style={{ gap: 6 }}>
          <View style={styles.sectionTitleRow}>
            <ShieldCheck size={16} color={theme.colors.positive} />
            <AppText variant="body" weight="600">
              Privacy Audit Guarantee
            </AppText>
          </View>
          <AppText variant="caption" colorRole="secondary" style={{ lineHeight: 18 }}>
            openSMS runs 100% offline using Expo SQLite + Drizzle ORM. Zero cloud sync, zero
            analytics SDKs, zero ad networks.
          </AppText>
        </Card>
      </ScrollView>

      {/* Budget Sheet */}
      <Sheet
        visible={showBudgets}
        onClose={() => setShowBudgets(false)}
        title="Category Budgets"
        subtitle="Set monthly INR targets for each category (0 = unbudgeted)">
        <View style={{ gap: 10 }}>
          {categories
            .filter((c) => c.name !== 'Salary' && c.name !== 'Transfer')
            .map((cat) => (
              <View
                key={cat.id}
                style={[
                  styles.budgetRow,
                  {
                    backgroundColor: theme.colors.surfaceElevated,
                    borderColor: theme.colors.border,
                  },
                ]}>
                <View style={styles.budgetLeft}>
                  <CategoryIcon name={cat.icon} size={16} color={cat.color} />
                  <View>
                    <AppText variant="body" weight="600">
                      {cat.name}
                    </AppText>
                    <AppText variant="caption" colorRole="muted" tabular>
                      Current: {formatCurrency(cat.monthlyBudget, { decimals: 0 })}
                    </AppText>
                  </View>
                </View>

                <TextInput
                  value={budgetDrafts[cat.id] ?? '0'}
                  onChangeText={(txt) =>
                    setBudgetDrafts((prev) => ({
                      ...prev,
                      [cat.id]: txt.replace(/[^0-9]/g, ''),
                    }))
                  }
                  keyboardType="numeric"
                  style={[
                    styles.budgetInput,
                    {
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.border,
                      color: theme.colors.text,
                    },
                  ]}
                />
              </View>
            ))}

          <Button
            label="Save Budgets"
            onPress={handleSaveBudgets}
            loading={busy}
            fullWidth
            style={{ marginTop: 8 }}
          />
        </View>
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 32,
    gap: 14,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modeGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  modePill: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  swatchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  swatchItem: {
    alignItems: 'center',
    gap: 6,
  },
  swatchOuter: {
    padding: 3,
    borderRadius: 999,
    borderWidth: 2,
  },
  swatchCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    gap: 12,
  },
  menuIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.72,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  permSummary: {
    flexDirection: 'row',
    gap: 8,
  },
  actionStack: {
    gap: 8,
  },
  budgetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  budgetLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  budgetInput: {
    width: 96,
    height: 38,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    textAlign: 'right',
    fontSize: 14,
    fontWeight: '600',
  },
});
