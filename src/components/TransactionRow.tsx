import * as Haptics from 'expo-haptics';
import React, { memo } from 'react';
import { Pressable, View } from 'react-native';

import type { TransactionDetailItem } from '@/db/queries';
import { useTheme } from '@/theme';
import { formatCurrency } from '@/utils/currency';
import { formatRelativeDate } from '@/utils/date';

import { AppText, Badge, CategoryIcon } from './ui';

interface TransactionRowProps {
  item: TransactionDetailItem;
  onPress: (item: TransactionDetailItem) => void;
  showDivider?: boolean;
}

export const TransactionRow = memo(function TransactionRow({
  item,
  onPress,
  showDivider = true,
}: TransactionRowProps) {
  const { theme } = useTheme();

  const amountColor = item.isExcluded
    ? theme.colors.textMuted
    : item.type === 'credit'
      ? theme.colors.positive
      : theme.colors.text;

  return (
    <Pressable
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress(item);
      }}
      className={`flex-row items-center gap-3 py-3 active:opacity-75 ${
        showDivider ? 'border-b border-border' : ''
      }`}>
      <View
        className="h-10 w-10 items-center justify-center rounded-xl border"
        style={{
          backgroundColor: `${item.categoryColor}1A`,
          borderColor: `${item.categoryColor}30`,
        }}>
        <CategoryIcon name={item.categoryIcon} size={18} color={item.categoryColor} />
      </View>

      <View className="min-w-0 flex-1">
        <View className="flex-row items-center gap-1.5">
          <AppText
            variant="body"
            weight="600"
            numberOfLines={1}
            className="shrink"
            style={item.isExcluded ? { textDecorationLine: 'line-through', opacity: 0.65 } : undefined}>
            {item.merchant}
          </AppText>
          {item.isExcluded ? <Badge label="Excluded" tone="neutral" /> : null}
        </View>

        <View className="mt-0.5 flex-row items-center gap-1.5">
          <View className="rounded bg-elevated px-1.5 py-0.5">
            <AppText variant="caption" colorRole="secondary" weight="600" style={{ fontSize: 10 }}>
              {item.paymentMethod}
            </AppText>
          </View>
          <AppText variant="caption" colorRole="secondary" numberOfLines={1} className="shrink">
            {item.categoryName}
            {item.accountLast4 && item.accountLast4 !== '0000'
              ? ` · ••${item.accountLast4}`
              : ''}
          </AppText>
        </View>
      </View>

      <View className="items-end">
        <AppText
          variant="body"
          weight="600"
          tabular
          style={[
            { color: amountColor },
            item.isExcluded ? { textDecorationLine: 'line-through', opacity: 0.65 } : undefined,
          ]}>
          {formatCurrency(item.amount, {
            currency: item.currency,
            showSign: true,
            type: item.type,
          })}
        </AppText>
        <AppText variant="caption" colorRole="muted" className="mt-0.5">
          {formatRelativeDate(item.timestamp)}
        </AppText>
      </View>
    </Pressable>
  );
});
