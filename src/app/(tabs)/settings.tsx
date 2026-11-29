import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import {
  ChevronRight,
  Lock,
  Palette,
  ShieldCheck,
  Wallet,
} from 'lucide-react-native';
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Card } from '@/components';
import { useTheme } from '@/theme';

const MENU_ITEMS = [
  {
    title: 'Appearance & Theme',
    subtitle: 'Surface mode, accent colors & live preview',
    route: '/settings/theme',
    Icon: Palette,
  },
  {
    title: 'Budgets',
    subtitle: 'Monthly spending limits by category',
    route: '/settings/budgets',
    Icon: Wallet,
  },
  {
    title: 'Permissions & Default SMS',
    subtitle: 'Default SMS handler, Contacts, Notification access & sync',
    route: '/settings/permissions',
    Icon: ShieldCheck,
  },
  {
    title: 'Data & Privacy',
    subtitle: 'On-device audit, CSV/JSON export & reset database',
    route: '/settings/privacy',
    Icon: Lock,
  },
] as const;

export default function SettingsMenuScreen() {
  const { theme } = useTheme();

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-bg">
      <View className="px-4 pt-3 pb-3">
        <AppText variant="title" weight="700">
          Settings
        </AppText>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}>
        <Card padding="none">
          {MENU_ITEMS.map((item, idx) => {
            const Icon = item.Icon;
            return (
              <Pressable
                key={item.route}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  router.push(item.route);
                }}
                className={`flex-row items-center gap-3.5 px-4 py-4 active:opacity-75 ${
                  idx < MENU_ITEMS.length - 1 ? 'border-b border-border' : ''
                }`}>
                <View className="h-10 w-10 items-center justify-center rounded-xl bg-accentMuted">
                  <Icon size={18} color={theme.colors.primary} strokeWidth={1.8} />
                </View>

                <View className="flex-1">
                  <AppText variant="body" weight="600">
                    {item.title}
                  </AppText>
                  <AppText variant="caption" colorRole="secondary" className="mt-0.5">
                    {item.subtitle}
                  </AppText>
                </View>

                <ChevronRight size={17} color={theme.colors.textMuted} />
              </Pressable>
            );
          })}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}
