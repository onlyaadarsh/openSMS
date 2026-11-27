import React from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

import { AppText } from './Text';

export interface BadgeProps {
  label: string;
  tone?: 'neutral' | 'accent' | 'positive' | 'negative' | 'warning';
  style?: ViewStyle;
}

export function Badge({ label, tone = 'neutral', style }: BadgeProps) {
  const { theme } = useTheme();

  const palette = {
    neutral: {
      bg: theme.colors.surfaceElevated,
      fg: theme.colors.textSecondary,
      border: theme.colors.border,
    },
    accent: {
      bg: theme.colors.primaryMuted,
      fg: theme.colors.primary,
      border: 'transparent',
    },
    positive: {
      bg: theme.colors.positiveMuted,
      fg: theme.colors.positive,
      border: 'transparent',
    },
    negative: {
      bg: theme.colors.negativeMuted,
      fg: theme.colors.negative,
      border: 'transparent',
    },
    warning: {
      bg: theme.colors.warningMuted,
      fg: theme.colors.warning,
      border: 'transparent',
    },
  }[tone];

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
          borderWidth: tone === 'neutral' ? 1 : 0,
        },
        style,
      ]}>
      <AppText variant="caption" weight="600" style={{ color: palette.fg, fontSize: 11 }}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    alignSelf: 'flex-start',
  },
});
