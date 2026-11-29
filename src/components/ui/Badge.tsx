import React from 'react';
import { View, type ViewStyle } from 'react-native';

import { AppText, type TextColorRole } from './Text';

export interface BadgeProps {
  label: string;
  tone?: 'neutral' | 'accent' | 'positive' | 'negative' | 'warning';
  className?: string;
  style?: ViewStyle;
}

const TONE_BG: Record<NonNullable<BadgeProps['tone']>, string> = {
  neutral: 'bg-elevated border border-border',
  accent: 'bg-accentMuted',
  positive: 'bg-positiveMuted',
  negative: 'bg-negativeMuted',
  warning: 'bg-warningMuted',
};

const TONE_TEXT: Record<NonNullable<BadgeProps['tone']>, TextColorRole> = {
  neutral: 'secondary',
  accent: 'accent',
  positive: 'positive',
  negative: 'negative',
  warning: 'warning',
};

export function Badge({ label, tone = 'neutral', className = '', style }: BadgeProps) {
  return (
    <View
      className={`self-start rounded-full px-2.5 py-0.5 ${TONE_BG[tone]} ${className}`}
      style={style}>
      <AppText
        variant="caption"
        colorRole={TONE_TEXT[tone]}
        weight="600"
        style={{ fontSize: 11 }}>
        {label}
      </AppText>
    </View>
  );
}
