import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import {
  ArrowLeft,
  BellRing,
  History,
  MessageSquareLock,
  Smartphone,
  Users,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  AppText,
  Badge,
  Button,
  Card,
  SyncProgressOverlay,
} from '@/components';
import {
  type BridgePermissionState,
  getNativePermissionState,
  openAndroidAppNotificationSettings,
  openAndroidNotificationAccessSettings,
  requestAndroidContactsPermission,
  requestAndroidSmsPermissions,
  requestDefaultSmsRole,
  requestPostNotificationPermission,
  runHistoricalBackfill,
} from '@/services';
import { useAppStore } from '@/store';
import { useTheme } from '@/theme';
import { navigateBackSafe } from '@/utils/navigation';

export default function PermissionsSettingsScreen() {
  const { theme } = useTheme();
  const bumpDataVersion = useAppStore((s) => s.bumpDataVersion);
  const setInitialBackfillDone = useAppStore((s) => s.setInitialBackfillDone);

  const [perms, setPerms] = useState<BridgePermissionState>({
    nativeAvailable: false,
    defaultSmsApp: false,
    readSms: false,
    receiveSms: false,
    sendSms: false,
    readContacts: false,
    postNotifications: false,
    notificationAccess: false,
  });
  const [busy, setBusy] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [syncDays, setSyncDays] = useState<90 | 180 | 365>(180);

  const [syncVisible, setSyncVisible] = useState(false);
  const [syncProgress, setSyncProgress] = useState(0);
  const [syncDone, setSyncDone] = useState(false);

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

  const handleDefaultSms = async () => {
    Haptics.selectionAsync().catch(() => {});
    const updated = await requestDefaultSmsRole();
    setPerms(updated);
  };

  const handleSmsPerms = async () => {
    Haptics.selectionAsync().catch(() => {});
    const updated = await requestAndroidSmsPermissions(false);
    setPerms(updated);
  };

  const handleContactsPerms = async () => {
    Haptics.selectionAsync().catch(() => {});
    const updated = await requestAndroidContactsPermission();
    setPerms(updated);
  };

  const handlePostNotifications = async () => {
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

  const handleNotificationAccess = async () => {
    Haptics.selectionAsync().catch(() => {});
    await openAndroidNotificationAccessSettings();
  };

  const handleSyncPastSms = async () => {
    setBusy(true);
    setSyncProgress(0);
    setSyncDone(false);
    setSyncVisible(true);
    try {
      const updated = perms.readSms ? perms : await requestAndroidSmsPermissions();
      setPerms(updated);
      if (!updated.readSms) {
        setSyncVisible(false);
        setStatusNote('SMS Read permission is required to sync existing Android messages.');
        return;
      }

      const res = await runHistoricalBackfill(syncDays, (processed, total) => {
        if (total > 0) setSyncProgress((processed / total) * 100);
      });
      setInitialBackfillDone(Date.now());
      bumpDataVersion();
      setSyncProgress(100);
      setSyncDone(true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setStatusNote(
        `Synced ${syncDays} days: ${res.inserted} new transactions, ${res.deduplicated} deduped, ${res.otp} OTPs, ${res.bill} bills.`
      );
    } catch (err) {
      setSyncVisible(false);
      setStatusNote(err instanceof Error ? err.message : 'Unable to sync messages.');
    } finally {
      setBusy(false);
    }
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
          Permissions & Default SMS
        </AppText>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, gap: 12 }}>
        {!perms.nativeAvailable ? (
          <Card padding="md" className="gap-1">
            <Badge label="NON-ANDROID / EXPO GO" tone="warning" />
            <AppText variant="caption" colorRole="secondary" className="mt-1">
              System SMS, Contacts, and Notification permissions activate in a local Android
              development or release build.
            </AppText>
          </Card>
        ) : null}

        {statusNote ? (
          <Card elevated padding="sm">
            <AppText variant="caption" colorRole="accent" weight="600">
              {statusNote}
            </AppText>
          </Card>
        ) : null}

        {/* 1. Default SMS App */}
        <Card padding="md" className="gap-3">
          <View className="flex-row items-center gap-3">
            <View className="h-9 w-9 items-center justify-center rounded-xl bg-accentMuted">
              <Smartphone size={18} color={theme.colors.primary} />
            </View>
            <View className="flex-1">
              <AppText variant="body" weight="600">
                Default SMS App
              </AppText>
              <AppText variant="caption" colorRole="secondary">
                Handles incoming SMS/MMS and syncs replies cleanly to Android Telephony.
              </AppText>
            </View>
            <Badge
              label={perms.defaultSmsApp ? 'Active' : 'Off'}
              tone={perms.defaultSmsApp ? 'positive' : 'neutral'}
            />
          </View>
          <Button
            label={perms.defaultSmsApp ? 'Default SMS App Active' : 'Set as Default SMS App'}
            variant={perms.defaultSmsApp ? 'secondary' : 'primary'}
            onPress={handleDefaultSms}
            disabled={!perms.nativeAvailable || perms.defaultSmsApp}
            fullWidth
          />
        </Card>

        {/* 2. SMS Read & Send */}
        <Card padding="md" className="gap-3">
          <View className="flex-row items-center gap-3">
            <View className="h-9 w-9 items-center justify-center rounded-xl bg-accentMuted">
              <MessageSquareLock size={18} color={theme.colors.primary} />
            </View>
            <View className="flex-1">
              <AppText variant="body" weight="600">
                SMS Read & Send
              </AppText>
              <AppText variant="caption" colorRole="secondary">
                Reads inbox history and sends SMS/MMS replies directly via carrier.
              </AppText>
            </View>
            <Badge
              label={perms.readSms && perms.sendSms ? 'Granted' : 'Off'}
              tone={perms.readSms && perms.sendSms ? 'positive' : 'neutral'}
            />
          </View>
          <Button
            label={perms.readSms && perms.sendSms ? 'SMS Access Granted' : 'Grant SMS Permissions'}
            variant="secondary"
            onPress={handleSmsPerms}
            disabled={!perms.nativeAvailable}
            fullWidth
          />
        </Card>

        {/* 3. Contacts */}
        <Card padding="md" className="gap-3">
          <View className="flex-row items-center gap-3">
            <View className="h-9 w-9 items-center justify-center rounded-xl bg-accentMuted">
              <Users size={18} color={theme.colors.primary} />
            </View>
            <View className="flex-1">
              <AppText variant="body" weight="600">
                Contacts
              </AppText>
              <AppText variant="caption" colorRole="secondary">
                Shows contact names on message threads and recipient picker.
              </AppText>
            </View>
            <Badge
              label={perms.readContacts ? 'Granted' : 'Off'}
              tone={perms.readContacts ? 'positive' : 'neutral'}
            />
          </View>
          <Button
            label={perms.readContacts ? 'Contacts Granted' : 'Allow Contacts'}
            variant="secondary"
            onPress={handleContactsPerms}
            disabled={!perms.nativeAvailable || perms.readContacts}
            fullWidth
          />
        </Card>

        {/* 4. SMS Notifications (POST_NOTIFICATIONS) */}
        <Card padding="md" className="gap-3">
          <View className="flex-row items-center gap-3">
            <View className="h-9 w-9 items-center justify-center rounded-xl bg-accentMuted">
              <BellRing size={18} color={theme.colors.primary} />
            </View>
            <View className="flex-1">
              <AppText variant="body" weight="600">
                SMS Notifications
              </AppText>
              <AppText variant="caption" colorRole="secondary">
                Shows incoming SMS alerts in your status bar when openSMS is your default SMS app.
              </AppText>
            </View>
            <Badge
              label={perms.postNotifications ? 'Active' : 'Off'}
              tone={perms.postNotifications ? 'positive' : 'neutral'}
            />
          </View>
          <Button
            label={
              perms.postNotifications
                ? 'SMS Notifications Active'
                : perms.notificationNeverAskAgain
                  ? 'Open App Notification Settings'
                  : 'Allow SMS Notifications'
            }
            variant={perms.postNotifications ? 'secondary' : 'primary'}
            onPress={handlePostNotifications}
            disabled={!perms.nativeAvailable || perms.postNotifications}
            fullWidth
          />
        </Card>

        {/* 5. Other Apps' Notification Listener (Special App Access) */}
        <Card padding="md" className="gap-3">
          <View className="flex-row items-center gap-3">
            <View className="h-9 w-9 items-center justify-center rounded-xl bg-elevated">
              <BellRing size={18} color={theme.colors.textSecondary} />
            </View>
            <View className="flex-1">
              <AppText variant="body" weight="600">
                Payment App Alert Listener (Optional)
              </AppText>
              <AppText variant="caption" colorRole="secondary">
                Optional Special Access to read GPay, PhonePe & Paytm alerts if no SMS arrives.
                Android shows a Restricted/Sensitive warning because it reads notifications from
                other apps — not needed for normal SMS alerts.
              </AppText>
            </View>
            <Badge
              label={perms.notificationAccess ? 'Active' : 'Off'}
              tone={perms.notificationAccess ? 'positive' : 'neutral'}
            />
          </View>
          <Button
            label={
              perms.notificationAccess
                ? 'Alert Listener Active'
                : 'Open Restricted Notification Access'
            }
            variant="secondary"
            onPress={handleNotificationAccess}
            disabled={!perms.nativeAvailable}
            fullWidth
          />
        </Card>

        {/* Manual Sync Past SMS */}
        <Card elevated padding="md" className="gap-3">
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-2">
              <History size={16} color={theme.colors.primary} />
              <AppText variant="body" weight="600">
                Sync System SMS & MMS Inbox
              </AppText>
            </View>
            <View className="flex-row gap-1.5">
              {([90, 180, 365] as const).map((d) => (
                <Pressable
                  key={d}
                  onPress={() => setSyncDays(d)}
                  className={`rounded-lg border px-2.5 py-1 ${
                    syncDays === d
                      ? 'border-accent bg-accentMuted'
                      : 'border-border bg-elevated'
                  }`}>
                  <AppText
                    variant="caption"
                    weight="600"
                    colorRole={syncDays === d ? 'accent' : 'secondary'}>
                    {d}d
                  </AppText>
                </Pressable>
              ))}
            </View>
          </View>
          <Button
            label="Sync Past SMS"
            onPress={handleSyncPastSms}
            loading={busy}
            disabled={!perms.nativeAvailable}
            fullWidth
          />
        </Card>
      </ScrollView>

      <SyncProgressOverlay
        visible={syncVisible}
        progress={syncProgress}
        title={`Syncing last ${syncDays} days...`}
        subtitle="Importing standard Android inbox & sent threads on-device."
        done={syncDone}
        onContinue={() => setSyncVisible(false)}
      />
    </SafeAreaView>
  );
}
