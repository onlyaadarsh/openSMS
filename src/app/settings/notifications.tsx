import * as Haptics from 'expo-haptics';
import {
  ArrowLeft,
  Bell,
  BellOff,
  CheckCheck,
  ExternalLink,
  Eye,
  Layers,
  type LucideIcon,
  Volume2,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Pressable, ScrollView, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppFooter, AppText, Badge, Button, Card } from '@/components';
import {
  type BridgePermissionState,
  getNativePermissionState,
  openAndroidAppNotificationSettings,
  previewSendFeedbackSound,
  requestPostNotificationPermission,
  syncNativeNotificationPreferences,
} from '@/services';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  type NotificationPreferences,
  useAppStore,
} from '@/store';
import { useTheme } from '@/theme';
import { navigateBackSafe } from '@/utils/navigation';

interface ToggleRowProps {
  title: string;
  subtitle: string;
  value: boolean;
  disabled?: boolean;
  onValueChange: (next: boolean) => void;
  Icon: LucideIcon;
  accentColor: string;
  mutedColor: string;
  trackOffColor: string;
  thumbOffColor: string;
  showDivider?: boolean;
}

function NotificationToggleRow({
  title,
  subtitle,
  value,
  disabled = false,
  onValueChange,
  Icon,
  accentColor,
  mutedColor,
  trackOffColor,
  thumbOffColor,
  showDivider = false,
}: ToggleRowProps) {
  return (
    <Pressable
      onPress={() => {
        if (disabled) return;
        Haptics.selectionAsync().catch(() => {});
        onValueChange(!value);
      }}
      disabled={disabled}
      className={`flex-row items-center gap-3.5 px-4 py-4 active:opacity-85 ${
        showDivider ? 'border-b border-border' : ''
      } ${disabled ? 'opacity-50' : ''}`}>
      <View className="h-10 w-10 items-center justify-center rounded-xl bg-accentMuted">
        <Icon size={18} color={disabled ? mutedColor : accentColor} strokeWidth={1.9} />
      </View>

      <View className="flex-1 pr-2">
        <AppText variant="body" weight="600">
          {title}
        </AppText>
        <AppText variant="caption" colorRole="secondary" className="mt-1 leading-4">
          {subtitle}
        </AppText>
      </View>

      <Switch
        value={value}
        disabled={disabled}
        onValueChange={(next) => {
          Haptics.selectionAsync().catch(() => {});
          onValueChange(next);
        }}
        trackColor={{ false: trackOffColor, true: accentColor }}
        thumbColor={value ? '#FFFFFF' : thumbOffColor}
      />
    </Pressable>
  );
}

export default function NotificationsSettingsScreen() {
  const { theme } = useTheme();
  const storedPrefs = useAppStore((s) => s.notificationPrefs);
  const setNotificationPref = useAppStore((s) => s.setNotificationPref);

  const prefs: NotificationPreferences = {
    ...DEFAULT_NOTIFICATION_PREFERENCES,
    ...storedPrefs,
  };

  const [perms, setPerms] = useState<BridgePermissionState | null>(null);

  const refreshPerms = useCallback(() => {
    getNativePermissionState()
      .then(setPerms)
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshPerms();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshPerms();
    });
    return () => sub.remove();
  }, [refreshPerms]);

  const handleToggle = useCallback(
    <K extends keyof NotificationPreferences>(key: K, nextValue: NotificationPreferences[K]) => {
      setNotificationPref(key, nextValue);
      const updated: NotificationPreferences = {
        ...prefs,
        [key]: nextValue,
      };
      syncNativeNotificationPreferences(updated);
      if (key === 'deliverySound' && nextValue === true) {
        previewSendFeedbackSound();
      }
    },
    [prefs, setNotificationPref]
  );

  const handleEnableOsNotifications = async () => {
    Haptics.selectionAsync().catch(() => {});
    if (perms?.notificationNeverAskAgain && !perms.postNotifications) {
      await openAndroidAppNotificationSettings();
      return;
    }
    const updated = await requestPostNotificationPermission();
    setPerms((prev) => (prev ? { ...prev, ...updated } : prev));
    if (!updated.postNotifications && updated.notificationNeverAskAgain) {
      await openAndroidAppNotificationSettings();
    }
  };

  const notificationsOff = perms !== null && !perms.postNotifications;

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-bg">
      <View className="flex-row items-center gap-3 border-b border-border px-4 py-3">
        <Pressable
          onPress={navigateBackSafe}
          hitSlop={10}
          className="h-9 w-9 items-center justify-center rounded-full border border-border bg-surface active:opacity-75">
          <ArrowLeft size={18} color={theme.colors.text} />
        </Pressable>
        <View className="flex-1">
          <AppText variant="subtitle" weight="700">
            Notifications
          </AppText>
          <AppText variant="caption" colorRole="secondary">
            Lock screen, delivery status, sound & grouping
          </AppText>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: 36 }}>
        {notificationsOff ? (
          <Card elevated padding="md" className="gap-3 border-warning/40">
            <View className="flex-row items-center justify-between gap-2">
              <View className="flex-row items-center gap-2">
                <BellOff size={18} color={theme.colors.warning} />
                <AppText variant="body" weight="700">
                  Notifications Turned Off
                </AppText>
              </View>
              <Badge label="Disabled" tone="warning" />
            </View>
            <AppText variant="caption" colorRole="secondary" className="leading-5">
              Android notification permission is currently off, so incoming SMS alerts won’t appear in your status bar or lock screen.
            </AppText>
            <Button
              label="Allow Notifications"
              size="sm"
              onPress={handleEnableOsNotifications}
              fullWidth
            />
          </Card>
        ) : null}

        <View className="gap-2.5">
          <AppText variant="label" colorRole="secondary" className="px-1.5 tracking-wider">
            LOCK SCREEN & SHADE
          </AppText>
          <Card padding="none">
            <NotificationToggleRow
              title="Show messages on Lock screen"
              subtitle={
                prefs.showOnLockScreen
                  ? 'Sender name and message preview appear on your lock screen'
                  : 'Message text and sender are hidden on your lock screen'
              }
              value={prefs.showOnLockScreen}
              onValueChange={(next) => handleToggle('showOnLockScreen', next)}
              Icon={Eye}
              accentColor={theme.colors.primary}
              mutedColor={theme.colors.textMuted}
              trackOffColor={theme.colors.borderStrong}
              thumbOffColor={theme.colors.surface}
              showDivider
            />
            <NotificationToggleRow
              title="Notifications Group"
              subtitle={
                prefs.groupNotifications
                  ? 'Bundle multiple incoming message notifications into one group'
                  : 'Show each conversation notification separately'
              }
              value={prefs.groupNotifications}
              onValueChange={(next) => handleToggle('groupNotifications', next)}
              Icon={Layers}
              accentColor={theme.colors.primary}
              mutedColor={theme.colors.textMuted}
              trackOffColor={theme.colors.borderStrong}
              thumbOffColor={theme.colors.surface}
            />
          </Card>
        </View>

        <View className="gap-2.5">
          <AppText variant="label" colorRole="secondary" className="px-1.5 tracking-wider">
            DELIVERY & SOUND
          </AppText>
          <Card padding="none">
            <NotificationToggleRow
              title="Delivery Status"
              subtitle="Request carrier SMS delivery confirmation and display Delivered in chats"
              value={prefs.deliveryStatus}
              onValueChange={(next) => handleToggle('deliveryStatus', next)}
              Icon={CheckCheck}
              accentColor={theme.colors.primary}
              mutedColor={theme.colors.textMuted}
              trackOffColor={theme.colors.borderStrong}
              thumbOffColor={theme.colors.surface}
              showDivider
            />
            <NotificationToggleRow
              title="Delivery Sound"
              subtitle="Play system feedback sound when sending a message"
              value={prefs.deliverySound}
              onValueChange={(next) => handleToggle('deliverySound', next)}
              Icon={Volume2}
              accentColor={theme.colors.primary}
              mutedColor={theme.colors.textMuted}
              trackOffColor={theme.colors.borderStrong}
              thumbOffColor={theme.colors.surface}
            />
          </Card>
        </View>

        <Card padding="none">
          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              openAndroidAppNotificationSettings().catch(() => {});
            }}
            className="flex-row items-center gap-3.5 px-4 py-4 active:opacity-75">
            <View className="h-10 w-10 items-center justify-center rounded-xl bg-accentMuted">
              <Bell size={18} color={theme.colors.primary} strokeWidth={1.9} />
            </View>
            <View className="flex-1">
              <AppText variant="body" weight="600">
                System Notification Channels
              </AppText>
              <AppText variant="caption" colorRole="secondary" className="mt-1">
                Customize ringtone, vibration & importance in Android Settings
              </AppText>
            </View>
            <ExternalLink size={16} color={theme.colors.textMuted} />
          </Pressable>
        </Card>

        <AppFooter />
      </ScrollView>
    </SafeAreaView>
  );
}
