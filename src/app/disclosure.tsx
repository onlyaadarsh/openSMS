import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import {
  ArrowLeft,
  BellRing,
  CheckCircle2,
  History,
  MessageSquareLock,
  ShieldAlert,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Badge, Button, Card } from '@/components';
import { seedSampleDataset } from '@/db';
import {
  type BridgePermissionState,
  getNativePermissionState,
  openAndroidNotificationAccessSettings,
  requestAndroidSmsPermissions,
  runHistoricalSmsBackfill,
} from '@/services';
import { useAppStore } from '@/store';
import { useTheme } from '@/theme';

export default function ProminentDisclosureScreen() {
  const { theme } = useTheme();
  const hasCompletedOnboarding = useAppStore((s) => s.hasCompletedOnboarding);
  const setOnboardingComplete = useAppStore((s) => s.setOnboardingComplete);
  const setDisclosureAccepted = useAppStore((s) => s.setDisclosureAccepted);
  const setInitialBackfillDone = useAppStore((s) => s.setInitialBackfillDone);
  const setDemoSeeded = useAppStore((s) => s.setDemoSeeded);
  const bumpDataVersion = useAppStore((s) => s.bumpDataVersion);

  const [perms, setPerms] = useState<BridgePermissionState>({
    nativeAvailable: false,
    readSms: false,
    receiveSms: false,
    notificationAccess: false,
  });
  const [backfillMonths, setBackfillMonths] = useState<3 | 6>(3);
  const [backfillResult, setBackfillResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refreshPerms = useCallback(async () => {
    const status = await getNativePermissionState();
    setPerms(status);
  }, []);

  useEffect(() => {
    refreshPerms();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refreshPerms();
      }
    });
    return () => sub.remove();
  }, [refreshPerms]);

  const handleGrantSms = async () => {
    setDisclosureAccepted(true);
    const updated = await requestAndroidSmsPermissions();
    setPerms(updated);
    Haptics.selectionAsync().catch(() => {});
  };

  const handleOpenNotifSettings = async () => {
    setDisclosureAccepted(true);
    await openAndroidNotificationAccessSettings();
  };

  const handleRunBackfill = async () => {
    setBusy(true);
    try {
      const res = await runHistoricalSmsBackfill(backfillMonths);
      setInitialBackfillDone(Date.now());
      bumpDataVersion();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setBackfillResult(
        `Scanned ${backfillMonths}mo inbox: ${res.inserted} txns, ${res.deduplicated} deduped, ${res.bill} bills, ${res.otp} OTPs.`
      );
    } catch (e) {
      setBackfillResult(e instanceof Error ? e.message : 'Unable to read historical SMS.');
    } finally {
      setBusy(false);
    }
  };

  const handleFinish = async (withDemoIfEmpty: boolean) => {
    setBusy(true);
    try {
      setDisclosureAccepted(true);
      setOnboardingComplete(true);
      if (withDemoIfEmpty) {
        await seedSampleDataset();
        setDemoSeeded(true);
        bumpDataVersion();
      }
      router.replace('/(tabs)');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View style={styles.header}>
        {hasCompletedOnboarding ? (
          <Pressable onPress={() => router.back()} hitSlop={10} style={styles.backBtn}>
            <ArrowLeft size={20} color={theme.colors.text} />
          </Pressable>
        ) : (
          <View style={styles.backBtn} />
        )}
        <AppText variant="subtitle" weight="600">
          Prominent Disclosure
        </AppText>
        <Badge label="100% Offline" tone="positive" />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}>
        <Card elevated padding="md" style={{ gap: 10 }}>
          <View style={styles.disclosureTitleRow}>
            <ShieldAlert size={18} color={theme.colors.primary} />
            <AppText variant="subtitle">Why openSMS requests local access</AppText>
          </View>
          <AppText variant="body" colorRole="secondary" style={{ lineHeight: 21 }}>
            openSMS reads SMS messages (<AppText variant="mono">READ_SMS</AppText> /{' '}
            <AppText variant="mono">RECEIVE_SMS</AppText>) and Android notifications from
            banking/UPI apps (<AppText variant="mono">NotificationListenerService</AppText>) solely
            on your device to:
          </AppText>
          <View style={styles.pointList}>
            <AppText variant="body">• Track debits, credits, and account balances in local SQLite</AppText>
            <AppText variant="body">• Deduplicate matching bank SMS + UPI alerts automatically</AppText>
            <AppText variant="body">• Surface OTPs for 1-Tap Copy and alert you to bill due dates</AppText>
          </View>
          <AppText variant="caption" colorRole="muted" style={{ marginTop: 4 }}>
            Your messages are never transmitted to any server, cloud backup, or third-party SDK.
          </AppText>
        </Card>

        {!perms.nativeAvailable ? (
          <Card padding="md" style={{ marginTop: 14 }}>
            <Badge label="DEVELOPMENT / EXPO GO MODE" tone="warning" />
            <AppText variant="body" colorRole="secondary" style={{ marginTop: 8, lineHeight: 20 }}>
              The native Android Kotlin module (`OpenSmsNative`) activates when built via{' '}
              <AppText variant="mono">npx expo run:android</AppText>. You can still test the full
              database, parser, and sample dataset immediately right now.
            </AppText>
          </Card>
        ) : null}

        <Card padding="md" style={{ marginTop: 14, gap: 12 }}>
          <View style={styles.permHeader}>
            <View style={[styles.permIcon, { backgroundColor: theme.colors.primaryMuted }]}>
              <MessageSquareLock size={18} color={theme.colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText variant="body" weight="600">
                1. SMS Access (READ_SMS & RECEIVE_SMS)
              </AppText>
              <AppText variant="caption" colorRole="secondary">
                Backfill 3–6 months of spending & capture live bank SMS
              </AppText>
            </View>
            {perms.readSms && perms.receiveSms ? (
              <CheckCircle2 size={20} color={theme.colors.positive} />
            ) : null}
          </View>

          <Button
            label={
              perms.readSms && perms.receiveSms
                ? 'SMS Permissions Granted'
                : 'Grant SMS Permissions'
            }
            variant={perms.readSms && perms.receiveSms ? 'secondary' : 'primary'}
            onPress={handleGrantSms}
            disabled={!perms.nativeAvailable}
            fullWidth
          />

          {perms.readSms ? (
            <View style={styles.backfillBox}>
              <View style={styles.backfillRow}>
                <History size={15} color={theme.colors.textSecondary} />
                <AppText variant="caption" colorRole="secondary" style={{ flex: 1 }}>
                  One-time historical SMS scan window:
                </AppText>
                <View style={styles.monthsToggle}>
                  {([3, 6] as const).map((m) => (
                    <Pressable
                      key={m}
                      onPress={() => setBackfillMonths(m)}
                      style={[
                        styles.monthPill,
                        {
                          backgroundColor:
                            backfillMonths === m
                              ? theme.colors.primaryMuted
                              : theme.colors.surfaceElevated,
                          borderColor:
                            backfillMonths === m ? theme.colors.primary : theme.colors.border,
                        },
                      ]}>
                      <AppText
                        variant="caption"
                        weight="600"
                        style={{
                          color:
                            backfillMonths === m
                              ? theme.colors.primary
                              : theme.colors.textSecondary,
                        }}>
                        {m}M
                      </AppText>
                    </Pressable>
                  ))}
                </View>
              </View>
              <Button
                label={`Scan Last ${backfillMonths} Months of SMS`}
                variant="secondary"
                onPress={handleRunBackfill}
                loading={busy}
                fullWidth
              />
              {backfillResult ? (
                <AppText variant="caption" colorRole="accent">
                  {backfillResult}
                </AppText>
              ) : null}
            </View>
          ) : null}
        </Card>

        <Card padding="md" style={{ marginTop: 14, gap: 12 }}>
          <View style={styles.permHeader}>
            <View style={[styles.permIcon, { backgroundColor: theme.colors.primaryMuted }]}>
              <BellRing size={18} color={theme.colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText variant="body" weight="600">
                2. Notification Listener Access
              </AppText>
              <AppText variant="caption" colorRole="secondary">
                Captures instant GPay, PhonePe, Paytm & banking app alerts
              </AppText>
            </View>
            {perms.notificationAccess ? (
              <CheckCircle2 size={20} color={theme.colors.positive} />
            ) : null}
          </View>

          <Button
            label={
              perms.notificationAccess
                ? 'Notification Access Active'
                : 'Open Android Notification Access'
            }
            variant="secondary"
            onPress={handleOpenNotifSettings}
            disabled={!perms.nativeAvailable}
            fullWidth
          />
        </Card>
      </ScrollView>

      <View style={[styles.footer, { borderTopColor: theme.colors.border }]}>
        {!hasCompletedOnboarding ? (
          <>
            <Button
              label="Continue to Dashboard"
              onPress={() => handleFinish(false)}
              loading={busy}
              fullWidth
              size="lg"
            />
            <Button
              label="Continue with Sample Data"
              variant="ghost"
              onPress={() => handleFinish(true)}
              disabled={busy}
              fullWidth
            />
          </>
        ) : (
          <Button label="Done" onPress={() => router.back()} fullWidth />
        )}
      </View>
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
    paddingVertical: 12,
  },
  backBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  disclosureTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pointList: {
    gap: 6,
    paddingLeft: 4,
  },
  permHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  permIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backfillBox: {
    gap: 10,
    marginTop: 4,
  },
  backfillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  monthsToggle: {
    flexDirection: 'row',
    gap: 6,
  },
  monthPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
    borderTopWidth: 1,
    gap: 6,
  },
});
