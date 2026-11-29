import * as Haptics from 'expo-haptics';
import React from 'react';
import { ActivityIndicator, Pressable, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

import { AppText } from './Text';

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  icon?: React.ReactNode;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  className?: string;
  style?: ViewStyle;
}

const SIZE_CLASSES = {
  sm: 'h-[34px] px-3',
  md: 'h-[44px] px-4',
  lg: 'h-[50px] px-5',
} as const;

const VARIANT_CLASSES = {
  primary: 'bg-accent',
  secondary: 'bg-elevated border border-border',
  ghost: 'bg-transparent',
  danger: 'bg-negativeMuted border border-negative',
} as const;

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  disabled = false,
  loading = false,
  fullWidth = false,
  className = '',
  style,
}: ButtonProps) {
  const { theme } = useTheme();

  const spinnerColor =
    variant === 'primary'
      ? theme.colors.onPrimary
      : variant === 'danger'
        ? theme.colors.negative
        : theme.colors.text;

  const textRole =
    variant === 'primary'
      ? 'onPrimary'
      : variant === 'danger'
        ? 'negative'
        : 'primary';

  return (
    <Pressable
      disabled={disabled || loading}
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        onPress();
      }}
      className={`flex-row items-center justify-center gap-2 rounded-xl ${SIZE_CLASSES[size]} ${VARIANT_CLASSES[variant]} ${fullWidth ? 'self-stretch' : 'self-auto'} ${disabled ? 'opacity-45' : 'active:opacity-80'} ${className}`}
      style={style}>
      {loading ? (
        <ActivityIndicator size="small" color={spinnerColor} />
      ) : (
        <>
          {icon}
          <AppText
            variant="body"
            colorRole={textRole}
            weight="600"
            style={{ fontSize: size === 'sm' ? 13 : 14 }}>
            {label}
          </AppText>
        </>
      )}
    </Pressable>
  );
}
