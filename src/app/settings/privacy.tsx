import * as Haptics from 'expo-haptics';
import {
  ArrowLeft,
  DatabaseBackup,
  Download,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react-native';
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Button, Card } from '@/components';
import {
  clearAllUserData,
  getExportableTransactions,
  getFullBackupData,
  restoreFullBackupData,
} from '@/db';
import { useAppStore } from '@/store';
import { useTheme } from '@/theme';
import {
  exportFullBackupJson,
  exportTransactionsCsv,
  pickAndReadBackupFile,
} from '@/utils/export';
import { navigateBackSafe } from '@/utils/navigation';

export default function PrivacySettingsScreen() {
  const { theme } = useTheme();
  const bumpDataVersion = useAppStore((s) => s.bumpDataVersion);
  const resetAppState = useAppStore((s) => s.resetAppState);

  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const handleExportCsv = async () => {
    setBusy(true);
    try {
      const rows = await getExportableTransactions();
      await exportTransactionsCsv(rows);
      setBanner(`Exported ${rows.length} transactions to CSV.`);
    } catch (e) {
      setBanner(e instanceof Error ? e.message : 'CSV export failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleBackupJson = async () => {
    setBusy(true);
    try {
      const data = await getFullBackupData();
      await exportFullBackupJson(data);
      setBanner(`Saved local JSON backup (${data.transactions.length} transactions).`);
    } catch (e) {
      setBanner(e instanceof Error ? e.message : 'JSON backup failed.');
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
      setBanner(`Restored ${payload.transactions.length} transactions from backup.`);
    } catch (e) {
      setBanner(e instanceof Error ? e.message : 'Invalid backup file.');
    } finally {
      setBusy(false);
    }
  };

  const handleClearDb = () => {
    Alert.alert(
      'Clear Local Database',
      'Delete all cached messages, parsed transactions, accounts, and custom merchant rules from openSMS? (System Android SMS messages remain untouched.)',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear Database',
          style: 'destructive',
          onPress: async () => {
            await clearAllUserData();
            resetAppState();
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
            setBanner('Local openSMS SQLite database cleared.');
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView className="flex-1 bg-bg">
      <View className="flex-row items-center gap-3 border-b border-border px-4 py-3">
        <Pressable
          onPress={navigateBackSafe}
          hitSlop={10}
          className="h-9 w-9 items-center justify-center rounded-full border border-border bg-surface active:opacity-75">
          <ArrowLeft size={18} color={theme.colors.text} />
        </Pressable>
        <AppText variant="subtitle" weight="700">
          Data & Privacy
        </AppText>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, gap: 14 }}>
        <Card elevated padding="md" className="gap-3">
          <View className="flex-row items-center gap-2">
            <ShieldCheck size={18} color={theme.colors.positive} />
            <AppText variant="body" weight="700">
              100% On-Device Privacy Guarantee
            </AppText>
          </View>
          <View className="gap-1.5">
            <AppText variant="caption" colorRole="secondary">
              • No cloud servers or remote databases — all parsing happens locally in SQLite.
            </AppText>
            <AppText variant="caption" colorRole="secondary">
              • Zero analytics SDKs, zero crash telemetry, and zero third-party ad networks.
            </AppText>
            <AppText variant="caption" colorRole="secondary">
              • Android cloud Auto Backup disabled (`allowBackup=false`).
            </AppText>
          </View>
        </Card>

        {banner ? (
          <Card padding="sm" className="border-accent bg-accentMuted">
            <AppText variant="caption" colorRole="accent" weight="600">
              {banner}
            </AppText>
          </Card>
        ) : null}

        <Card padding="md" className="gap-2.5">
          <AppText variant="label" colorRole="secondary">
            EXPORT & BACKUP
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
            label="Restore Local Backup (JSON)"
            variant="secondary"
            icon={<Upload size={15} color={theme.colors.text} />}
            onPress={handleRestoreJson}
            loading={busy}
            fullWidth
          />
        </Card>

        <Card padding="md" className="gap-2.5">
          <AppText variant="label" colorRole="negative">
            RESET
          </AppText>
          <Button
            label="Clear Local Database"
            variant="danger"
            icon={<Trash2 size={15} color={theme.colors.negative} />}
            onPress={handleClearDb}
            fullWidth
          />
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}
