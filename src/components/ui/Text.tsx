import React from 'react';
import { Text, type TextProps, type TextStyle } from 'react-native';

import { useTheme } from '@/theme';

export type TextVariant =
  | 'hero'
  | 'title'
  | 'subtitle'
  | 'body'
  | 'label'
  | 'caption'
  | 'mono';

export type TextColorRole =
  | 'primary'
  | 'secondary'
  | 'muted'
  | 'accent'
  | 'positive'
  | 'negative'
  | 'warning'
  | 'onPrimary';

export interface AppTextProps extends TextProps {
  variant?: TextVariant;
  colorRole?: TextColorRole;
  tabular?: boolean;
  weight?: TextStyle['fontWeight'];
}

const VARIANT_STYLES: Record<TextVariant, TextStyle> = {
  hero: {
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '700',
    letterSpacing: -0.8,
  },
  title: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '600',
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
  },
  label: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  caption: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
  },
  mono: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '500',
  },
};

export function AppText({
  variant = 'body',
  colorRole = 'primary',
  tabular = false,
  weight,
  style,
  ...rest
}: AppTextProps) {
  const { theme } = useTheme();

  const colorMap: Record<TextColorRole, string> = {
    primary: theme.colors.text,
    secondary: theme.colors.textSecondary,
    muted: theme.colors.textMuted,
    accent: theme.colors.primary,
    positive: theme.colors.positive,
    negative: theme.colors.negative,
    warning: theme.colors.warning,
    onPrimary: theme.colors.onPrimary,
  };

  return (
    <Text
      style={[
        VARIANT_STYLES[variant],
        {
          color: colorMap[colorRole],
          fontFamily: variant === 'mono' ? theme.fonts.mono : theme.fonts.sans,
        },
        tabular ? { fontVariant: ['tabular-nums'] } : undefined,
        weight ? { fontWeight: weight } : undefined,
        style,
      ]}
      {...rest}
    />
  );
}
