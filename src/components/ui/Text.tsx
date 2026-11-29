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
  className?: string;
}

const VARIANT_CLASSES: Record<TextVariant, string> = {
  hero: 'text-[34px] leading-[40px] font-bold tracking-[-0.8px]',
  title: 'text-[22px] leading-[28px] font-semibold tracking-[-0.4px]',
  subtitle: 'text-[16px] leading-[22px] font-semibold tracking-[-0.2px]',
  body: 'text-[14px] leading-[20px] font-normal',
  label: 'text-[11px] leading-[16px] font-semibold tracking-[0.5px]',
  caption: 'text-[12px] leading-[16px] font-normal',
  mono: 'text-[12px] leading-[18px] font-medium',
};

const COLOR_CLASSES: Record<TextColorRole, string> = {
  primary: 'text-fg',
  secondary: 'text-fgSecondary',
  muted: 'text-fgMuted',
  accent: 'text-accent',
  positive: 'text-positive',
  negative: 'text-negative',
  warning: 'text-warning',
  onPrimary: 'text-onAccent',
};

export function AppText({
  variant = 'body',
  colorRole = 'primary',
  tabular = false,
  weight,
  className = '',
  style,
  ...rest
}: AppTextProps) {
  const { theme } = useTheme();

  return (
    <Text
      className={`${VARIANT_CLASSES[variant]} ${COLOR_CLASSES[colorRole]} ${className}`}
      style={[
        {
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
