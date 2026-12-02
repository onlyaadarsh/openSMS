import * as Haptics from 'expo-haptics';
import { router, Tabs } from 'expo-router';
import {
  ArrowUpDown,
  BarChart3,
  MessageSquare,
  Plus,
  SlidersHorizontal,
} from 'lucide-react-native';
import { Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components';
import { useConfigStore } from '@/store/useConfigStore';
import { useTheme } from '@/theme';
import { useEffect } from 'react';

const TAB_ITEMS = [
  { name: 'index', label: 'Messages', Icon: MessageSquare },
  { name: 'ledger', label: 'Ledger', Icon: ArrowUpDown },
  { name: 'analytics', label: 'Analytics', Icon: BarChart3 },
  { name: 'settings', label: 'Settings', Icon: SlidersHorizontal },
] as const;

export default function TabsLayout() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const syncConfig = useConfigStore((s) => s.syncConfig);

  // load the config
  useEffect(() => {
    syncConfig();
  }, []);

  return (
    <Tabs
      backBehavior="initialRoute"
      screenOptions={{ headerShown: false }}
      tabBar={({ state, emitter, navigateToTab }) => {
        const bottomPad = Math.max(insets.bottom, Platform.OS === 'android' ? 10 : 8);

        const renderTab = (item: (typeof TAB_ITEMS)[number]) => {
          const routeIndex = state.routes.findIndex((r) => r.name === item.name);
          const isFocused = state.index === routeIndex;
          const Icon = item.Icon;

          return (
            <Pressable
              key={item.name}
              onPress={() => {
                Haptics.selectionAsync().catch(() => { });
                const route = state.routes[routeIndex];
                if (!route) return;
                const event = emitter.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                });
                if (!isFocused && !event.defaultPrevented) {
                  navigateToTab(route.key);
                }
              }}
              className="flex-1 items-center justify-center gap-1 py-1.5 active:opacity-75">
              <Icon
                size={20}
                color={isFocused ? theme.colors.primary : theme.colors.textMuted}
                strokeWidth={isFocused ? 2 : 1.7}
              />
              <AppText
                variant="caption"
                weight="600"
                colorRole={isFocused ? 'accent' : 'muted'}
                style={{ fontSize: 10 }}>
                {item.label}
              </AppText>
            </Pressable>
          );
        };

        return (
          <View
            className="flex-row items-center border-t border-border bg-surface px-2 pt-2"
            style={{ paddingBottom: bottomPad }}>
            {renderTab(TAB_ITEMS[0])}
            {renderTab(TAB_ITEMS[1])}

            {/* Center Standard 56dp '+' Compose FAB */}
            <View className="items-center justify-center px-2">
              <Pressable
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => { });
                  router.push('/compose');
                }}
                accessibilityLabel="New message"
                style={{ elevation: 4 }}
                className="-mt-5 h-14 w-14 items-center justify-center rounded-full border-[3px] border-bg bg-accent shadow-md active:opacity-85">
                <Plus size={26} color={theme.colors.onPrimary} strokeWidth={2.4} />
              </Pressable>
            </View>

            {renderTab(TAB_ITEMS[2])}
            {renderTab(TAB_ITEMS[3])}
          </View>
        );
      }}>

      <Tabs.Screen name="index" options={{ title: 'Messages' }} />
      <Tabs.Screen name="ledger" options={{ title: 'Ledger' }} />
      <Tabs.Screen name="analytics" options={{ title: 'Analytics' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  );
}
