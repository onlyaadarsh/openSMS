import * as Haptics from 'expo-haptics';
import React from 'react';
import { Pressable, type StyleProp, View, type ViewProps, type ViewStyle } from 'react-native';

export interface CardProps extends ViewProps {
  elevated?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  onPress?: () => void;
  haptic?: boolean;
  className?: string;
  style?: StyleProp<ViewStyle>;
}

const PAD_CLASSES = {
  none: 'p-0',
  sm: 'p-2.5',
  md: 'p-4',
  lg: 'p-5',
} as const;

export function Card({
  elevated = false,
  padding = 'md',
  onPress,
  haptic = true,
  className = '',
  style,
  children,
  ...rest
}: CardProps) {
  const surfaceClass = elevated ? 'bg-elevated' : 'bg-surface';
  const baseClass = `${surfaceClass} border border-border rounded-2xl ${PAD_CLASSES[padding]} ${className}`;

  if (onPress) {
    return (
      <Pressable
        onPress={() => {
          if (haptic) {
            Haptics.selectionAsync().catch(() => {});
          }
          onPress();
        }}
        className={`${baseClass} active:opacity-80`}
        style={style}
        {...rest}>
        {children}
      </Pressable>
    );
  }

  return (
    <View className={baseClass} style={style} {...rest}>
      {children}
    </View>
  );
}
