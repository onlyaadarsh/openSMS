import * as Haptics from 'expo-haptics';
import { ArrowLeft, Check } from 'lucide-react-native';
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Card } from '@/components';
import {
  ACCENT_PALETTES,
  type AccentPaletteId,
  type ThemeMode,
  useTheme,
} from '@/theme';
import { navigateBackSafe } from '@/utils/navigation';

const THEME_MODES: Array<{ id: ThemeMode; label: string }> = [
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'amoled', label: 'AMOLED' },
  { id: 'system', label: 'System' },
];

export default function ThemeSettingsScreen() {
  const { theme, mode, accentId, setMode, setAccentId } = useTheme();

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
          Appearance & Theme
        </AppText>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, gap: 16 }}>
        {/* Live Preview */}
        <Card elevated padding="md" className="gap-3">
          <AppText variant="label" colorRole="secondary">
            PREVIEW
          </AppText>
          <View className="flex-row items-center justify-between">
            <View className="rounded-2xl border border-border bg-elevated px-3.5 py-2.5">
              <AppText variant="body" weight="500">
                Received SMS bubble preview
              </AppText>
            </View>
          </View>
          <View className="items-end">
            <View className="rounded-2xl bg-accent px-3.5 py-2.5">
              <AppText variant="body" colorRole="onPrimary" weight="500">
                Sent message accent preview
              </AppText>
            </View>
          </View>
        </Card>

        {/* Surface Mode */}
        <Card padding="md" className="gap-3">
          <AppText variant="label" colorRole="secondary">
            SURFACE MODE
          </AppText>
          <View className="flex-row gap-2">
            {THEME_MODES.map((m) => {
              const active = mode === m.id;
              return (
                <Pressable
                  key={m.id}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setMode(m.id);
                  }}
                  className={`flex-1 items-center rounded-xl border py-2.5 ${
                    active ? 'border-accent bg-accentMuted' : 'border-border bg-elevated'
                  }`}>
                  <AppText
                    variant="caption"
                    weight="600"
                    colorRole={active ? 'accent' : 'secondary'}>
                    {m.label}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
        </Card>

        {/* Accent Color Picker */}
        <Card padding="md" className="gap-3">
          <AppText variant="label" colorRole="secondary">
            ACCENT PALETTE
          </AppText>
          <View className="flex-row flex-wrap justify-between gap-y-4">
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
                  className="w-[31%] items-center gap-2 rounded-2xl border border-border bg-elevated py-3 active:opacity-80">
                  <View
                    className="h-9 w-9 items-center justify-center rounded-full"
                    style={{ backgroundColor: def.swatch }}>
                    {active ? (
                      <Check
                        size={16}
                        color={id === 'volt' ? '#090B06' : '#FFFFFF'}
                        strokeWidth={2.5}
                      />
                    ) : null}
                  </View>
                  <AppText
                    variant="caption"
                    weight={active ? '700' : '500'}
                    colorRole={active ? 'primary' : 'secondary'}>
                    {def.label}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}
