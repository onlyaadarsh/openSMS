import * as Haptics from 'expo-haptics';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Lock,
  MessageSquare,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Badge, Button, Card, Sheet } from '@/components';
import { appConfig } from '@/config';
import {
  type BridgePermissionState,
  drainPendingQueue,
  getNativePermissionState,
  openAndroidDefaultSmsSettings,
  requestAndroidSmsPermissions,
  requestDefaultSmsRole,
  startBackgroundProgressiveSync,
  subscribeDefaultSmsRoleState,
} from '@/services';
import { useAppStore } from '@/store';
import { useTheme } from '@/theme';

export default function OnboardingScreen() {
  const { theme } = useTheme();
  const setOnboardingComplete = useAppStore((s) => s.setOnboardingComplete);
  const setDisclosureAccepted = useAppStore((s) => s.setDisclosureAccepted);
  const setInitialBackfillDone = useAppStore((s) => s.setInitialBackfillDone);
  const setBackgroundSyncState = useAppStore((s) => s.setBackgroundSyncState);
  const bumpDataVersion = useAppStore((s) => s.bumpDataVersion);

  const [showHowItWorks, setShowHowItWorks] = useState(false);
  const [permissionNotice, setPermissionNotice] = useState<string | null>(null);
  const [showDefaultAppSettingsLink, setShowDefaultAppSettingsLink] = useState(false);
  const [busy, setBusy] = useState(false);
  const [perms, setPerms] = useState<BridgePermissionState>({
    nativeAvailable: false,
    defaultSmsApp: false,
    readSms: false,
    receiveSms: false,
    sendSms: false,
    readContacts: false,
    postNotifications: false,
  });

  const hasEnteredAppRef = useRef(false);

  const triggerSilentProgressiveSync = useCallback(() => {
    startBackgroundProgressiveSync({
      onDataUpdated: bumpDataVersion,
      onComplete: setInitialBackfillDone,
      onPhaseChange: setBackgroundSyncState,
      deepDays: appConfig.services.deepBackfillDays,
    }).catch(() => {});
  }, [bumpDataVersion, setInitialBackfillDone, setBackgroundSyncState]);

  const applyPermissionStatus = useCallback((status: BridgePermissionState) => {
    setPerms(status);
    if (status.defaultSmsApp) {
      setPermissionNotice(null);
      setShowDefaultAppSettingsLink(false);
    }
  }, []);

  const refreshPerms = useCallback(async () => {
    const status = await getNativePermissionState();
    applyPermissionStatus(status);
    return status;
  }, [applyPermissionStatus]);

  useEffect(() => {
    refreshPerms().catch(() => {});
    const unsubRole = subscribeDefaultSmsRoleState((status) => {
      applyPermissionStatus(status);
    });
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refreshPerms().catch(() => {});
      }
    });
    return () => {
      unsubRole();
      sub.remove();
    };
  }, [refreshPerms, applyPermissionStatus]);

  const enterMainApp = useCallback(
    (latestPerms: BridgePermissionState) => {
      if (hasEnteredAppRef.current) return;
      hasEnteredAppRef.current = true;
      setDisclosureAccepted(true);
      if (latestPerms.nativeAvailable && latestPerms.defaultSmsApp) {
        if (latestPerms.readSms) {
          triggerSilentProgressiveSync();
        }
        drainPendingQueue().catch(() => {});
      }
      bumpDataVersion();
      setOnboardingComplete(true);
    },
    [setDisclosureAccepted, triggerSilentProgressiveSync, bumpDataVersion, setOnboardingComplete]
  );

  const handleSetDefaultSms = async () => {
    if (busy) return;
    Haptics.selectionAsync().catch(() => {});
    setBusy(true);
    const startedAt = Date.now();
    try {
      const updated = await requestDefaultSmsRole();
      applyPermissionStatus(updated);

      if (!updated.defaultSmsApp) {
        const fastDismissed = Date.now() - startedAt < 250;
        setShowDefaultAppSettingsLink(fastDismissed);
        setPermissionNotice(
          fastDismissed
            ? 'Android suppressed the role prompt after earlier dismissals. Open Default Apps Settings to select openSMS as your SMS app.'
            : 'openSMS must be set as your Default SMS app to read, send, and organize your messages locally.'
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleContinue = async () => {
    if (busy) return;
    Haptics.selectionAsync().catch(() => {});

    if (!perms.nativeAvailable) {
      enterMainApp(perms);
      return;
    }

    if (!perms.defaultSmsApp) {
      await handleSetDefaultSms();
      return;
    }

    setBusy(true);
    try {
      let ready = perms;
      // Legacy Android < 10 fallback only if SMS permissions weren't auto-granted with role.
      if (!ready.readSms || !ready.receiveSms || !ready.sendSms) {
        ready = await requestAndroidSmsPermissions();
        applyPermissionStatus(ready);
      }
      if (!ready.defaultSmsApp) {
        return;
      }
      enterMainApp(ready);
    } finally {
      setBusy(false);
    }
  };

  const canEnterApp = !perms.nativeAvailable || perms.defaultSmsApp;

  return (
    <SafeAreaView className="flex-1 bg-bg">
      {/* Clean Minimal Onboarding Header */}
      <View className="flex-row items-center justify-between px-5 pt-3 pb-2">
        <View className="flex-row items-center gap-2.5">
          <View className="h-8 w-8 items-center justify-center rounded-xl bg-accentMuted">
            <MessageSquare size={16} color={theme.colors.primary} strokeWidth={2} />
          </View>
          <AppText variant="body" weight="700" colorRole="secondary">
            openSMS
          </AppText>
        </View>
        {perms.nativeAvailable && perms.defaultSmsApp ? (
          <Badge label="Default SMS Active" tone="positive" />
        ) : null}
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 20, paddingVertical: 16 }}>
        <View className="flex-1 justify-center">
          <View className="h-16 w-16 items-center justify-center rounded-[20px] border border-border bg-accentMuted">
            <ShieldCheck size={30} color={theme.colors.primary} strokeWidth={1.75} />
          </View>

          <AppText variant="hero" className="mt-5" style={{ fontSize: 28, lineHeight: 34 }}>
            Private SMS & Spend Insights
          </AppText>

          <AppText variant="body" colorRole="secondary" className="mt-3 leading-[22px]">
            Your everyday Android inbox with automatic local spend summaries, 1-tap OTPs, and
            bill reminders—completely offline with zero tracking.
          </AppText>

          {perms.nativeAvailable && perms.defaultSmsApp ? (
            <Card padding="sm" className="mt-4 border-positive/40 bg-elevated">
              <View className="flex-row items-center gap-2.5">
                <CheckCircle2 size={18} color={theme.colors.positive} />
                <AppText variant="caption" colorRole="primary" weight="600" className="flex-1">
                  openSMS is active as your Default SMS app. Tap Continue to open your inbox.
                </AppText>
              </View>
            </Card>
          ) : permissionNotice ? (
            <Card padding="sm" className="mt-4 gap-2 border-border bg-elevated">
              <View className="flex-row items-start gap-2.5">
                <ShieldAlert size={16} color={theme.colors.primary} style={{ marginTop: 2 }} />
                <AppText variant="caption" colorRole="primary" className="flex-1 leading-[18px]">
                  {permissionNotice}
                </AppText>
              </View>
              {showDefaultAppSettingsLink ? (
                <Button
                  label="Open Default Apps Settings"
                  size="sm"
                  variant="secondary"
                  onPress={() => {
                    openAndroidDefaultSmsSettings();
                  }}
                  fullWidth
                />
              ) : null}
            </Card>
          ) : null}

          <Card padding="md" className="mt-6 gap-3.5">
            <View className="flex-row items-start gap-3">
              <View className="mt-0.5 h-8 w-8 items-center justify-center rounded-lg bg-accentMuted">
                <MessageSquare size={15} color={theme.colors.primary} />
              </View>
              <View className="flex-1">
                <AppText variant="body" weight="600">
                  Clean Messaging & Inbox Tabs
                </AppText>
                <AppText variant="caption" colorRole="secondary">
                  Send & receive SMS/MMS while keeping Personal, Finance, OTPs & Promos tidy.
                </AppText>
              </View>
            </View>

            <View className="flex-row items-start gap-3">
              <View className="mt-0.5 h-8 w-8 items-center justify-center rounded-lg bg-accentMuted">
                <Wallet size={15} color={theme.colors.primary} />
              </View>
              <View className="flex-1">
                <AppText variant="body" weight="600">
                  Automatic Spend & Bill Ledger
                </AppText>
                <AppText variant="caption" colorRole="secondary">
                  Turns bank alerts & UPI updates into clear budgets, merchants, and trends.
                </AppText>
              </View>
            </View>

            <View className="flex-row items-start gap-3">
              <View className="mt-0.5 h-8 w-8 items-center justify-center rounded-lg bg-accentMuted">
                <Lock size={15} color={theme.colors.primary} />
              </View>
              <View className="flex-1">
                <AppText variant="body" weight="600">
                  100% On-Device Storage
                </AppText>
                <AppText variant="caption" colorRole="secondary">
                  Everything stays privately inside your phone—never uploaded anywhere.
                </AppText>
              </View>
            </View>
          </Card>

          {/* Interactive Drawer Trigger */}
          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setShowHowItWorks(true);
            }}
            className="mt-4 flex-row items-center justify-between rounded-2xl border border-border bg-surface px-4 py-3.5 active:opacity-75">
            <View className="flex-row items-center gap-2.5">
              <BookOpen size={16} color={theme.colors.primary} />
              <View>
                <AppText variant="body" weight="600">
                  How openSMS works
                </AppText>
                <AppText variant="caption" colorRole="muted">
                  Tap to see how messages & privacy work on-device
                </AppText>
              </View>
            </View>
            <ArrowRight size={16} color={theme.colors.textMuted} />
          </Pressable>
        </View>
      </ScrollView>

      {/* Footer CTA */}
      <View className="gap-2 border-t border-border px-5 pt-3 pb-4">
        <Button
          label={canEnterApp ? 'Continue' : 'Set as Default SMS App'}
          onPress={handleContinue}
          loading={busy}
          icon={<ArrowRight size={16} color={theme.colors.onPrimary} />}
          fullWidth
          size="lg"
        />
      </View>

      {/* How openSMS Works Drawer */}
      {showHowItWorks ? (
        <Sheet
          visible
          onClose={() => setShowHowItWorks(false)}
          title="How openSMS Works"
          subtitle="Private, automatic messaging & money organization">
          <View className="gap-4 pb-2">
            <View className="flex-row items-start gap-3">
              <View className="mt-0.5 h-8 w-8 items-center justify-center rounded-xl bg-accentMuted">
                <MessageSquare size={15} color={theme.colors.primary} />
              </View>
              <View className="flex-1">
                <AppText variant="body" weight="600">
                  1. Organizes your inbox automatically
                </AppText>
                <AppText variant="caption" colorRole="secondary" className="mt-0.5 leading-[18px]">
                  Separates personal chats, bank alerts, verification codes, and promotional offers
                  so important messages stay easy to find.
                </AppText>
              </View>
            </View>

            <View className="flex-row items-start gap-3">
              <View className="mt-0.5 h-8 w-8 items-center justify-center rounded-xl bg-accentMuted">
                <Sparkles size={15} color={theme.colors.primary} />
              </View>
              <View className="flex-1">
                <AppText variant="body" weight="600">
                  2. Syncs quietly in the background
                </AppText>
                <AppText variant="caption" colorRole="secondary" className="mt-0.5 leading-[18px]">
                  Loads your last {appConfig.services.quickBackfillDays} days right away so you can
                  start immediately, then finishes the rest of your{' '}
                  {appConfig.services.deepBackfillDays}-day history quietly in the background.
                </AppText>
              </View>
            </View>

            <View className="flex-row items-start gap-3">
              <View className="mt-0.5 h-8 w-8 items-center justify-center rounded-xl bg-accentMuted">
                <Lock size={15} color={theme.colors.positive} />
              </View>
              <View className="flex-1">
                <AppText variant="body" weight="600">
                  3. Never leaves your phone
                </AppText>
                <AppText variant="caption" colorRole="secondary" className="mt-0.5 leading-[18px]">
                  All analysis runs strictly on-device. Your messages, contacts, and balances are
                  never shared or sent to any external server.
                </AppText>
              </View>
            </View>

            <Button
              label="Got It"
              onPress={() => setShowHowItWorks(false)}
              fullWidth
              className="mt-1"
            />
          </View>
        </Sheet>
      ) : null}
    </SafeAreaView>
  );
}
