import * as Haptics from 'expo-haptics';
import { Calendar, CalendarDays, CalendarRange, Clock, Infinity as InfinityIcon } from 'lucide-react-native';
import React from 'react';
import { Modal, Pressable, View } from 'react-native';

import type { DateRangePreset } from '@/store';
import { useTheme } from '@/theme';

import { AppText } from './ui';

interface QuickPresetsModalProps {
  visible: boolean;
  currentPreset: DateRangePreset;
  onSelect: (preset: DateRangePreset) => void;
  onOpenCalendar?: () => void;
  onClose: () => void;
}

const PRESET_TILES: Array<{
  id: DateRangePreset;
  title: string;
  subtitle: string;
  Icon: typeof Calendar;
}> = [
  { id: 'this_month', title: 'This Month', subtitle: 'Current billing cycle', Icon: Calendar },
  { id: '7d', title: 'Last 7 Days', subtitle: 'Rolling weekly view', Icon: Clock },
  { id: '30d', title: 'Last 30 Days', subtitle: 'Rolling 30-day window', Icon: CalendarDays },
  { id: 'last_month', title: 'Last Month', subtitle: 'Previous closed month', Icon: CalendarRange },
];

export function QuickPresetsModal({
  visible,
  currentPreset,
  onSelect,
  onOpenCalendar,
  onClose,
}: QuickPresetsModalProps) {
  const { theme } = useTheme();

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <Pressable className="flex-1 items-center justify-center bg-black/65 px-6" onPress={onClose}>
        <Pressable
          onPress={() => {}}
          className="w-full max-w-[340px] rounded-3xl border border-border bg-surface p-5">
          <AppText variant="label" colorRole="secondary" className="text-center">
            QUICK TIMEFRAME
          </AppText>

          <View className="mt-4 flex-row flex-wrap justify-between gap-y-4">
            {PRESET_TILES.map((tile) => {
              const active = currentPreset === tile.id;
              const Icon = tile.Icon;
              return (
                <Pressable
                  key={tile.id}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    onSelect(tile.id);
                    onClose();
                  }}
                  className={`w-[48%] items-center rounded-2xl border p-3.5 active:opacity-80 ${
                    active ? 'border-accent bg-accentMuted' : 'border-border bg-elevated'
                  }`}>
                  <Icon
                    size={26}
                    color={active ? theme.colors.primary : theme.colors.textSecondary}
                    strokeWidth={1.75}
                  />
                  <AppText variant="body" weight="600" className="mt-2.5 text-center">
                    {tile.title}
                  </AppText>
                  <AppText variant="caption" colorRole="muted" className="mt-0.5 text-center" style={{ fontSize: 11 }}>
                    {tile.subtitle}
                  </AppText>
                </Pressable>
              );
            })}
          </View>

          <View className="mt-4 flex-row gap-2 border-t border-border pt-3.5">
            <Pressable
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                onSelect('all');
                onClose();
              }}
              className={`flex-1 flex-row items-center justify-center gap-1.5 rounded-xl border py-2.5 ${
                currentPreset === 'all'
                  ? 'border-accent bg-accentMuted'
                  : 'border-border bg-elevated'
              }`}>
              <InfinityIcon
                size={15}
                color={
                  currentPreset === 'all' ? theme.colors.primary : theme.colors.textSecondary
                }
              />
              <AppText variant="caption" weight="600">
                All Time
              </AppText>
            </Pressable>

            {onOpenCalendar ? (
              <Pressable
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  onClose();
                  onOpenCalendar();
                }}
                className="flex-1 flex-row items-center justify-center gap-1.5 rounded-xl border border-border bg-elevated py-2.5 active:opacity-80">
                <Calendar size={15} color={theme.colors.primary} />
                <AppText variant="caption" weight="600" colorRole="accent">
                  Calendar View
                </AppText>
              </Pressable>
            ) : null}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
