import * as Haptics from 'expo-haptics';
import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  BookOpen,
  CheckCircle2,
  Lock,
  MessageSquare,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Wallet,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Badge, Button, Card, Sheet } from '@/components';
import {
  type BridgePermissionState,
  drainPendingQueue,
  getNativePermissionState,
  openAndroidAppNotificationSettings,
  requestAndroidSmsPermissions,
  requestDefaultSmsRole,
  requestPostNotificationPermission,
  startBackgroundProgressiveSync,
} from '@/services';
import { appConfig } from '@/config';
import { ONBOARDING_TOTAL_STEPS } from '@/shared/constants';
import { useAppStore } from '@/store';
import { useTheme } from '@/theme';

export default function OnboardingScreen() {
  const { theme } = useTheme();
  const setOnboardingComplete = useAppStore((s) => s.setOnboardingComplete);
  const setDisclosureAccepted = useAppStore((s) => s.setDisclosureAccepted);
  const setInitialBackfillDone = useAppStore((s) => s.setInitialBackfillDone);
  const setBackgroundSyncState = useAppStore((s) => s.setBackgroundSyncState);
  const bumpDataVersion = useAppStore((s) => s.bumpDataVersion);

  const [step, setStep] = useState<0 | 1>(0);
  const [showHowItWorks, setShowHowItWorks] = useState(false);
  const [permissionNotice, setPermissionNotice] = useState<string | null>(null);
  const [perms, setPerms] = useState<BridgePermissionState>({
    nativeAvailable: false,
    defaultSmsApp: false,
    readSms: false,
    receiveSms: false,
    sendSms: false,
    readContacts: false,
    postNotifications: false,
  });

  const hasAutoPromptedStep2Ref = useRef(false);
  const autoPromptInFlightRef = useRef(false);

  const triggerSilentProgressiveSync = useCallback(() => {
    startBackgroundProgressiveSync({
      onDataUpdated: bumpDataVersion,
      onComplete: setInitialBackfillDone,
      onPhaseChange: setBackgroundSyncState,
      deepDays: appConfig.services.deepBackfillDays,
    }).catch(() => {});
  }, [bumpDataVersion, setInitialBackfillDone, setBackgroundSyncState]);

  const refreshPerms = useCallback(async () => {
    const status = await getNativePermissionState();
    setPerms((prev) => ({
      ...status,
      neverAskAgain: status.readSms ? false : prev.neverAskAgain,
      notificationNeverAskAgain: status.postNotifications
        ? false
        : prev.notificationNeverAskAgain,
    }));
    if (status.readSms || status.defaultSmsApp) {
      setPermissionNotice(null);
      setDisclosureAccepted(true);
      triggerSilentProgressiveSync();
    }
    return status;
  }, [setDisclosureAccepted, triggerSilentProgressiveSync]);

  useEffect(() => {
    refreshPerms();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refreshPerms();
      }
    });
    return () => sub.remove();
  }, [refreshPerms]);

  const runPermissionSequence = useCallback(async () => {
    if (autoPromptInFlightRef.current) return;
    autoPromptInFlightRef.current = true;
    setPermissionNotice(null);

    try {
      const current = await getNativePermissionState();
      if (!current.nativeAvailable) {
        setPerms(current);
        return;
      }

      let latest = current;
      if (!latest.readSms) {
        latest = await requestAndroidSmsPermissions(true, true);
        setPerms(latest);
      } else if (!latest.postNotifications) {
        latest = await requestPostNotificationPermission();
        setPerms(latest);
      }

      if (latest.readSms || latest.defaultSmsApp) {
        setDisclosureAccepted(true);
        triggerSilentProgressiveSync();
      } else {
        setPermissionNotice(
          'SMS access is needed so openSMS can read your messages and organize transactions.'
        );
      }

      if (!latest.defaultSmsApp) {
        const afterRole = await requestDefaultSmsRole();
        setPerms((prev) => ({
          ...afterRole,
          neverAskAgain: afterRole.readSms ? false : prev.neverAskAgain,
          notificationNeverAskAgain: afterRole.postNotifications
            ? false
            : prev.notificationNeverAskAgain,
        }));
        if (afterRole.readSms || afterRole.defaultSmsApp) {
          setPermissionNotice(null);
          setDisclosureAccepted(true);
          triggerSilentProgressiveSync();
        }
      }
    } finally {
      autoPromptInFlightRef.current = false;
    }
  }, [setDisclosureAccepted, triggerSilentProgressiveSync]);

  // Automatically trigger native Android permissions (SMS first, then Default SMS) on entering Step 2
  useEffect(() => {
    if (step === 1 && !hasAutoPromptedStep2Ref.current) {
      hasAutoPromptedStep2Ref.current = true;
      const timer = setTimeout(() => {
        runPermissionSequence().catch(() => {});
      }, 220);
      return () => clearTimeout(timer);
    }
  }, [step, runPermissionSequence]);

  const handleGrantSmsAndContacts = async () => {
    Haptics.selectionAsync().catch(() => {});
    if (perms.neverAskAgain && !perms.readSms && !perms.defaultSmsApp) {
      await Linking.openSettings().catch(() => {});
      return;
    }
    const updated = await requestAndroidSmsPermissions(true, true);
    setPerms(updated);
    if (updated.readSms || updated.defaultSmsApp) {
      setPermissionNotice(null);
      setDisclosureAccepted(true);
      triggerSilentProgressiveSync();
    } else {
      setPermissionNotice(
        updated.neverAskAgain
          ? 'Permission was denied permanently. Open App Settings to allow SMS access.'
          : 'Please allow SMS permission to continue using openSMS.'
      );
    }
  };

  const handleSetDefaultSms = async () => {
    Haptics.selectionAsync().catch(() => {});
    const updated = await requestDefaultSmsRole();
    setPerms((prev) => ({
      ...updated,
      neverAskAgain: updated.readSms ? false : prev.neverAskAgain,
      notificationNeverAskAgain: updated.postNotifications
        ? false
        : prev.notificationNeverAskAgain,
    }));
    if (updated.readSms || updated.defaultSmsApp) {
      setPermissionNotice(null);
      setDisclosureAccepted(true);
      triggerSilentProgressiveSync();
    }
  };

  const handleEnableSmsNotifications = async () => {
    Haptics.selectionAsync().catch(() => {});
    if (perms.notificationNeverAskAgain && !perms.postNotifications) {
      await openAndroidAppNotificationSettings();
      return;
    }
    const updated = await requestPostNotificationPermission();
    setPerms((prev) => ({
      ...prev,
      ...updated,
    }));
    if (!updated.postNotifications && updated.notificationNeverAskAgain) {
      await openAndroidAppNotificationSettings();
    }
  };

  const hasRequiredSmsAccess = !perms.nativeAvailable || perms.readSms || perms.defaultSmsApp;

  const handleContinueToApp = async () => {
    Haptics.selectionAsync().catch(() => {});
    if (!hasRequiredSmsAccess) {
      await handleGrantSmsAndContacts();
      return;
    }
    setDisclosureAccepted(true);
    if (perms.nativeAvailable) {
      triggerSilentProgressiveSync();
      drainPendingQueue().catch(() => {});
    }
    bumpDataVersion();
    setOnboardingComplete(true);
  };

  return (
    <SafeAreaView className="flex-1 bg-bg">
      {/* Clean Minimal Onboarding Header */}
      <View className="flex-row items-center justify-between px-5 pt-3 pb-2">
        <View className="flex-row items-center gap-2.5">
          {step === 1 ? (
            <Pressable
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setStep(0);
              }}
              hitSlop={10}
              className="h-8 w-8 items-center justify-center rounded-full border border-border bg-surface active:opacity-75">
              <ArrowLeft size={16} color={theme.colors.text} />
            </Pressable>
          ) : (
            <View className="h-8 w-8 items-center justify-center rounded-xl bg-accentMuted">
              <MessageSquare size={16} color={theme.colors.primary} strokeWidth={2} />
            </View>
          )}
          <AppText variant="body" weight="700" colorRole={step === 1 ? 'primary' : 'secondary'}>
            {step === 0 ? 'openSMS' : 'Permissions'}
          </AppText>
        </View>

        <View className="flex-row items-center gap-1.5">
          {Array.from({ length: ONBOARDING_TOTAL_STEPS }).map((_, idx) => (
            <View
              key={idx}
              className="h-1.5 rounded-full"
              style={{
                width: idx === step ? 24 : 8,
                backgroundColor:
                  idx === step ? theme.colors.primary : theme.colors.borderStrong,
              }}
            />
          ))}
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 20, paddingVertical: 16 }}>
        {/* Step 1: Clean Welcome + How It Works Drawer */}
        {step === 0 ? (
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
        ) : (
          /* Step 2: Auto-Triggered Permissions */
          <View className="flex-1 justify-center gap-3">
            <View className="mb-1">
              <AppText variant="title" weight="700">
                Allow SMS Permissions
              </AppText>
              <AppText variant="caption" colorRole="secondary" className="mt-1 leading-[18px]">
                Allow message access so openSMS can organize chats and sync your recent history
                quietly in the background.
              </AppText>
            </View>

            {permissionNotice ? (
              <Card padding="sm" className="border-border bg-elevated">
                <View className="flex-row items-start gap-2.5">
                  <ShieldAlert size={16} color={theme.colors.primary} style={{ marginTop: 2 }} />
                  <AppText variant="caption" colorRole="primary" className="flex-1 leading-[18px]">
                    {permissionNotice}
                  </AppText>
                </View>
              </Card>
            ) : null}

            {/* 1. Required SMS & Contacts Permission */}
            <Card elevated padding="md" className="gap-2.5">
              <View className="flex-row items-center gap-3">
                <View className="h-10 w-10 items-center justify-center rounded-xl bg-accentMuted">
                  <MessageSquare size={18} color={theme.colors.primary} />
                </View>
                <View className="flex-1">
                  <View className="flex-row items-center gap-2">
                    <AppText variant="body" weight="700">
                      Messages & Contacts
                    </AppText>
                    <Badge label="Required" tone={perms.readSms ? 'positive' : 'accent'} />
                  </View>
                  <AppText variant="caption" colorRole="secondary">
                    Reads your inbox locally and matches contact names on chats.
                  </AppText>
                </View>
                {perms.readSms ? (
                  <CheckCircle2 size={20} color={theme.colors.positive} />
                ) : null}
              </View>

              <Button
                label={
                  perms.readSms
                    ? 'Messages Access Allowed'
                    : perms.neverAskAgain
                      ? 'Open App Settings'
                      : 'Allow Messages Access'
                }
                variant={perms.readSms ? 'secondary' : 'primary'}
                onPress={handleGrantSmsAndContacts}
                disabled={!perms.nativeAvailable || perms.readSms}
                fullWidth
              />
            </Card>

            {/* 2. Default SMS App */}
            <Card padding="md" className="gap-2.5">
              <View className="flex-row items-center gap-3">
                <View className="h-10 w-10 items-center justify-center rounded-xl bg-accentMuted">
                  <Smartphone size={18} color={theme.colors.primary} />
                </View>
                <View className="flex-1">
                  <View className="flex-row items-center gap-2">
                    <AppText variant="body" weight="700">
                      Default SMS App
                    </AppText>
                    <Badge label="Recommended" tone="neutral" />
                  </View>
                  <AppText variant="caption" colorRole="secondary">
                    Send and receive SMS/MMS directly from openSMS.
                  </AppText>
                </View>
                {perms.defaultSmsApp ? (
                  <CheckCircle2 size={20} color={theme.colors.positive} />
                ) : null}
              </View>

              <Button
                label={perms.defaultSmsApp ? 'Default SMS App Active' : 'Set as Default SMS App'}
                variant="secondary"
                onPress={handleSetDefaultSms}
                disabled={!perms.nativeAvailable || perms.defaultSmsApp}
                fullWidth
              />
            </Card>

            {/* 3. SMS Notifications (Safe runtime permission) */}
            <Card padding="md" className="gap-2.5">
              <View className="flex-row items-center gap-3">
                <View className="h-10 w-10 items-center justify-center rounded-xl bg-accentMuted">
                  <BellRing size={18} color={theme.colors.primary} />
                </View>
                <View className="flex-1">
                  <View className="flex-row items-center gap-2">
                    <AppText variant="body" weight="700">
                      SMS Notifications
                    </AppText>
                    <Badge
                      label={perms.postNotifications ? 'Active' : 'Recommended'}
                      tone={perms.postNotifications ? 'positive' : 'neutral'}
                    />
                  </View>
                  <AppText variant="caption" colorRole="secondary">
                    Shows new incoming SMS alerts when openSMS is your default SMS app.
                  </AppText>
                </View>
                {perms.postNotifications ? (
                  <CheckCircle2 size={20} color={theme.colors.positive} />
                ) : null}
              </View>

              <Button
                label={
                  perms.postNotifications
                    ? 'SMS Notifications Active'
                    : perms.notificationNeverAskAgain
                      ? 'Open Notification Settings'
                      : 'Allow SMS Notifications'
                }
                variant="secondary"
                onPress={handleEnableSmsNotifications}
                disabled={!perms.nativeAvailable || perms.postNotifications}
                fullWidth
              />
            </Card>
          </View>
        )}
      </ScrollView>

      {/* Footer CTA */}
      <View className="border-t border-border px-5 pt-3 pb-4">
        {step === 0 ? (
          <Button
            label="Continue"
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setStep(1);
            }}
            icon={<ArrowRight size={16} color={theme.colors.onPrimary} />}
            fullWidth
            size="lg"
          />
        ) : (
          <Button
            label={
              hasRequiredSmsAccess
                ? 'Continue to Messages'
                : perms.neverAskAgain
                  ? 'Open Settings to Allow SMS'
                  : 'Allow SMS Access to Continue'
            }
            onPress={handleContinueToApp}
            icon={<ArrowRight size={16} color={theme.colors.onPrimary} />}
            fullWidth
            size="lg"
          />
        )}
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
                  start immediately, then finishes the
                  rest of your {appConfig.services.deepBackfillDays}-day history quietly in the background.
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
