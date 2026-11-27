import * as Haptics from 'expo-haptics';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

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

export function TransactionRow({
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
      style={({ pressed }) => [
        styles.row,
        showDivider && {
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.border,
        },
        pressed && styles.pressed,
      ]}>
      <View
        style={[
          styles.iconBox,
          {
            backgroundColor: `${item.categoryColor}1A`,
            borderColor: `${item.categoryColor}30`,
          },
        ]}>
        <CategoryIcon name={item.categoryIcon} size={18} color={item.categoryColor} />
      </View>

      <View style={styles.mid}>
        <View style={styles.titleRow}>
          <AppText
            variant="body"
            weight="600"
            numberOfLines={1}
            style={[styles.merchant, item.isExcluded && styles.strike]}>
            {item.merchant}
          </AppText>
          {item.isExcluded ? <Badge label="Excluded" tone="neutral" /> : null}
        </View>

        <View style={styles.metaRow}>
          <AppText variant="caption" colorRole="secondary" numberOfLines={1}>
            {item.categoryName} · {item.paymentMethod}
            {item.accountLast4 && item.accountLast4 !== '0000'
              ? ` ••${item.accountLast4}`
              : ''}
          </AppText>
        </View>
      </View>

      <View style={styles.right}>
        <AppText
          variant="body"
          weight="600"
          tabular
          style={[
            { color: amountColor },
            item.isExcluded && styles.strike,
          ]}>
          {formatCurrency(item.amount, {
            currency: item.currency,
            showSign: true,
            type: item.type,
          })}
        </AppText>
        <AppText variant="caption" colorRole="muted" style={{ marginTop: 2 }}>
          {formatRelativeDate(item.timestamp)}
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 12,
  },
  pressed: {
    opacity: 0.72,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mid: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  merchant: {
    flexShrink: 1,
  },
  metaRow: {
    marginTop: 2,
  },
  right: {
    alignItems: 'flex-end',
  },
  strike: {
    textDecorationLine: 'line-through',
    opacity: 0.65,
  },
});
