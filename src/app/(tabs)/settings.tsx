import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import {
  AlertTriangle,
  Bell,
  ChevronRight,
  FileText,
  Lock,
  type LucideIcon,
  Palette,
  ScrollText,
  ShieldCheck,
  Wallet,
} from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppFooter, AppText, Badge, Card } from '@/components';
import { type BridgePermissionState, getNativePermissionState } from '@/services';
import { useTheme } from '@/theme';

interface SettingsMenuItem {
  title: string;
  subtitle: string;
  route:
  | '/settings/theme'
  | '/settings/budgets'
  | '/settings/notifications'
  | '/settings/permissions'
  | '/settings/privacy'
  | '/settings/emergency-alerts'
  | '/settings/privacy-policy'
  | '/settings/user-agreement';
  Icon: LucideIcon;
  tone?: 'accent' | 'warning' | 'positive';
  badgeLabel?: string;
  badgeTone?: 'accent' | 'positive' | 'warning' | 'neutral';
}

function SettingsSectionList({
  label,
  items,
  themeColors,
}: {
  label: string;
  items: SettingsMenuItem[];
  themeColors: {
    primary: string;
    warning: string;
    positive: string;
    textMuted: string;
  };
}) {
  return (
    <View className="gap-2.5">
      <AppText variant="label" colorRole="secondary" className="px-1.5 tracking-wider">
        {label}
      </AppText>
      <Card padding="none">
        {items.map((item, idx) => {
          const Icon = item.Icon;
          const iconColor =
            item.tone === 'warning'
              ? themeColors.warning
              : item.tone === 'positive'
                ? themeColors.positive
                : themeColors.primary;
          const iconBgClass =
            item.tone === 'warning'
              ? 'bg-warningMuted'
              : item.tone === 'positive'
                ? 'bg-positiveMuted'
                : 'bg-accentMuted';

          return (
            <Pressable
              key={item.route}
              onPress={() => {
                Haptics.selectionAsync().catch(() => { });
                router.push(item.route);
              }}
              className={`flex-row items-center gap-3.5 px-4 py-4 active:opacity-75 ${idx < items.length - 1 ? 'border-b border-border' : ''
                }`}>
              <View className={`h-10 w-10 items-center justify-center rounded-xl ${iconBgClass}`}>
                <Icon size={18} color={iconColor} strokeWidth={1.9} />
              </View>

              <View className="flex-1">
                <View className="flex-row items-center gap-2">
                  <AppText variant="body" weight="600">
                    {item.title}
                  </AppText>
                  {item.badgeLabel ? (
                    <Badge label={item.badgeLabel} tone={item.badgeTone ?? 'neutral'} />
                  ) : null}
                </View>
                <AppText variant="caption" colorRole="secondary" className="mt-1">
                  {item.subtitle}
                </AppText>
              </View>

              <ChevronRight size={17} color={themeColors.textMuted} />
            </Pressable>
          );
        })}
      </Card>
    </View>
  );
}

export default function SettingsMenuScreen() {
  const { theme, mode } = useTheme();
  const [perms, setPerms] = useState<BridgePermissionState | null>(null);

  const refreshPerms = useCallback(() => {
    getNativePermissionState()
      .then(setPerms)
      .catch(() => { });
  }, []);

  useEffect(() => {
    refreshPerms();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshPerms();
    });
    return () => sub.remove();
  }, [refreshPerms]);

  const modeLabel =
    mode === 'amoled'
      ? 'AMOLED'
      : mode === 'dark'
        ? 'Dark'
        : mode === 'light'
          ? 'Light'
          : 'System';

  const primaryItems: SettingsMenuItem[] = [
    {
      title: 'Appearance & Theme',
      subtitle: 'Surface mode, accent colors & live preview',
      route: '/settings/theme',
      Icon: Palette,
      badgeLabel: modeLabel,
      badgeTone: 'accent',
    },
    {
      title: 'Budgets',
      subtitle: 'Monthly spending limits by category',
      route: '/settings/budgets',
      Icon: Wallet,
    },
    {
      title: 'Notifications',
      subtitle: 'Lock screen visibility, delivery status, sound & grouping',
      route: '/settings/notifications',
      Icon: Bell,
      tone: perms && !perms.postNotifications ? 'warning' : 'accent',
      badgeLabel: perms && !perms.postNotifications ? 'Off' : undefined,
      badgeTone: 'warning',
    },
    {
      title: 'Permissions & Default SMS',
      subtitle: 'Default SMS handler, Contacts, Notification access & sync',
      route: '/settings/permissions',
      Icon: ShieldCheck,
      tone: perms?.defaultSmsApp ? 'positive' : 'warning',
      badgeLabel: perms ? (perms.defaultSmsApp ? 'Default SMS' : 'Needs Setup') : undefined,
      badgeTone: perms?.defaultSmsApp ? 'positive' : 'warning',
    },
    {
      title: 'Data & Privacy',
      subtitle: 'On-device audit, CSV/JSON export & reset database',
      route: '/settings/privacy',
      Icon: Lock,
    },
  ];

  const additionalItems: SettingsMenuItem[] = [
    {
      title: 'Emergency Alerts',
      subtitle: 'Government & wireless emergency broadcasts',
      route: '/settings/emergency-alerts',
      Icon: AlertTriangle,
      tone: 'warning',
    },
    {
      title: 'Privacy Policy',
      subtitle: 'How openSMS handles data strictly on-device',
      route: '/settings/privacy-policy',
      Icon: FileText,
    },
    {
      title: 'User Agreement',
      subtitle: 'Terms of use, carrier SMS & parsing disclaimer',
      route: '/settings/user-agreement',
      Icon: ScrollText,
    },
  ];

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-bg">
      <View className="flex-row items-start justify-between border-b border-border px-4 pt-4 pb-4">
        <View className="flex-1 pr-3">
          <AppText variant="title" weight="700" className="text-[24px] leading-[30px]">
            Settings
          </AppText>
          <AppText variant="caption" colorRole="secondary" className="mt-1.5 leading-4">
            Preferences, alerts & device privacy
          </AppText>
        </View>
        <View className="pt-1">
          <Badge label="On-Device" tone="positive" />
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 18,
          paddingBottom: 40,
          gap: 24,
        }}>
        <SettingsSectionList
          label="PREFERENCES"
          items={primaryItems}
          themeColors={theme.colors}
        />

        <SettingsSectionList
          label="ADDITIONAL SETTINGS"
          items={additionalItems}
          themeColors={theme.colors}
        />

        <AppFooter />
      </ScrollView>
    </SafeAreaView>
  );
}
