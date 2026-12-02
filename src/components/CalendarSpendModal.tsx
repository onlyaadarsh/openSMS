import * as Haptics from 'expo-haptics';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';

import type { TransactionDetailItem } from '@/db/queries';
import { useLiveCalendarMonthTransactions } from '@/db/useLiveAnalytics';
import { WEEKDAY_INITIALS } from '@/shared/constants';
import { useTheme } from '@/theme';
import { formatCurrency } from '@/utils/currency';
import { formatMonthYear } from '@/utils/date';

import { TransactionRow } from './TransactionRow';
import { AppText, Button } from './ui';

interface CalendarSpendModalProps {
  visible: boolean;
  onSelectTransaction: (txn: TransactionDetailItem) => void;
  onClose: () => void;
}

export function CalendarSpendModal({
  visible,
  onSelectTransaction,
  onClose,
}: CalendarSpendModalProps) {
  const { theme } = useTheme();
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [selectedDay, setSelectedDay] = useState<number>(() => new Date().getDate());

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const monthTransactions = useLiveCalendarMonthTransactions(year, month, visible);

  const { dayTotals, dayTxns, daysInMonth, firstWeekday } = useMemo(() => {
    const totals = new Map<number, number>();
    const mapTxns = new Map<number, TransactionDetailItem[]>();

    for (const t of monthTransactions) {
      const d = new Date(t.timestamp);
      if (d.getFullYear() === year && d.getMonth() === month) {
        const day = d.getDate();
        if (!t.isExcluded && t.type === 'debit') {
          totals.set(day, (totals.get(day) ?? 0) + t.amount);
        }
        const arr = mapTxns.get(day) ?? [];
        arr.push(t);
        mapTxns.set(day, arr);
      }
    }

    const totalDays = new Date(year, month + 1, 0).getDate();
    const startWeekday = new Date(year, month, 1).getDay();
    return {
      dayTotals: totals,
      dayTxns: mapTxns,
      daysInMonth: totalDays,
      firstWeekday: startWeekday,
    };
  }, [monthTransactions, year, month]);

  const cells = useMemo(() => {
    const list: Array<number | null> = [];
    for (let i = 0; i < firstWeekday; i++) list.push(null);
    for (let d = 1; d <= daysInMonth; d++) list.push(d);
    while (list.length % 7 !== 0) list.push(null);
    return list;
  }, [firstWeekday, daysInMonth]);

  const activeDayList = dayTxns.get(selectedDay) ?? [];
  const activeDaySpend = dayTotals.get(selectedDay) ?? 0;

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <Pressable className="flex-1 items-center justify-center bg-black/65 px-4" onPress={onClose}>
        <Pressable
          onPress={() => {}}
          className="max-h-[85%] w-full max-w-[380px] rounded-3xl border border-border bg-surface p-5">
          {/* Month Header */}
          <View className="flex-row items-center justify-between">
            <AppText variant="subtitle" weight="700">
              {formatMonthYear(cursor)}
            </AppText>
            <View className="flex-row items-center gap-2">
              <Pressable
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setCursor(new Date(year, month - 1, 1));
                  setSelectedDay(1);
                }}
                className="h-8 w-8 items-center justify-center rounded-full border border-border bg-elevated">
                <ChevronLeft size={16} color={theme.colors.text} />
              </Pressable>
              <Pressable
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setCursor(new Date(year, month + 1, 1));
                  setSelectedDay(1);
                }}
                className="h-8 w-8 items-center justify-center rounded-full border border-border bg-elevated">
                <ChevronRight size={16} color={theme.colors.text} />
              </Pressable>
            </View>
          </View>

          {/* Weekday Row */}
          <View className="mt-4 flex-row">
            {WEEKDAY_INITIALS.map((w, idx) => (
              <View key={idx} className="flex-1 items-center py-1">
                <AppText variant="label" colorRole="muted">
                  {w}
                </AppText>
              </View>
            ))}
          </View>

          {/* Calendar Grid */}
          <View className="mt-1 flex-row flex-wrap">
            {cells.map((day, idx) => {
              if (!day) {
                return <View key={`empty-${idx}`} className="w-[14.28%] py-2" />;
              }
              const hasSpend = (dayTotals.get(day) ?? 0) > 0;
              const hasAny = (dayTxns.get(day)?.length ?? 0) > 0;
              const isSelected = selectedDay === day;
              return (
                <Pressable
                  key={day}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setSelectedDay(day);
                  }}
                  className="w-[14.28%] items-center py-1.5">
                  <View
                    className={`h-8 w-8 items-center justify-center rounded-full ${
                      isSelected
                        ? 'bg-accent'
                        : hasSpend
                          ? 'bg-accentMuted'
                          : ''
                    }`}>
                    <AppText
                      variant="caption"
                      weight={isSelected || hasSpend ? '700' : '400'}
                      colorRole={
                        isSelected
                          ? 'onPrimary'
                          : hasSpend
                            ? 'accent'
                            : hasAny
                              ? 'primary'
                              : 'muted'
                      }
                      tabular>
                      {day}
                    </AppText>
                  </View>
                </Pressable>
              );
            })}
          </View>

          {/* Selected Day Summary */}
          <View className="mt-3 flex-row items-center justify-between border-t border-border pt-3">
            <AppText variant="label" colorRole="secondary">
              DAY {selectedDay} SPEND
            </AppText>
            <AppText variant="subtitle" colorRole="accent" tabular>
              {formatCurrency(activeDaySpend)}
            </AppText>
          </View>

          <ScrollView className="mt-2 max-h-[180px]" showsVerticalScrollIndicator={false}>
            {activeDayList.length > 0 ? (
              activeDayList.map((txn, i) => (
                <TransactionRow
                  key={txn.id}
                  item={txn}
                  onPress={(item) => {
                    onClose();
                    onSelectTransaction(item);
                  }}
                  showDivider={i < activeDayList.length - 1}
                />
              ))
            ) : (
              <AppText variant="caption" colorRole="muted" className="py-4 text-center">
                No transactions recorded on this date.
              </AppText>
            )}
          </ScrollView>

          <View className="mt-3">
            <Button label="Done" onPress={onClose} fullWidth />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
