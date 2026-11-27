import * as Haptics from 'expo-haptics';
import React from 'react';
import { Pressable, type StyleProp, StyleSheet, View, type ViewProps, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

export interface CardProps extends ViewProps {
  elevated?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  onPress?: () => void;
  haptic?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Card({
  elevated = false,
  padding = 'md',
  onPress,
  haptic = true,
  style,
  children,
  ...rest
}: CardProps) {
  const { theme } = useTheme();

  const padMap = {
    none: 0,
    sm: theme.spacing.sm,
    md: theme.spacing.lg,
    lg: theme.spacing.xl,
  };

  const containerStyle: ViewStyle = {
    backgroundColor: elevated ? theme.colors.surfaceElevated : theme.colors.surface,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.radius.lg,
    padding: padMap[padding],
  };

  if (onPress) {
    return (
      <Pressable
        onPress={() => {
          if (haptic) {
            Haptics.selectionAsync().catch(() => {});
          }
          onPress();
        }}
        style={({ pressed }) => [
          containerStyle,
          pressed && styles.pressed,
          style,
        ]}
        {...rest}>
        {children}
      </Pressable>
    );
  }

  return (
    <View style={[containerStyle, style]} {...rest}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: {
    opacity: 0.78,
  },
});
