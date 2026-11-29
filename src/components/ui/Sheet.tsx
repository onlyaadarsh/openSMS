import { X } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/theme';
import { useAndroidKeyboardHeight } from '@/utils/keyboard';

import { AppText } from './Text';

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  scrollable?: boolean;
  children: React.ReactNode;
}

export function Sheet({
  visible,
  onClose,
  title,
  subtitle,
  scrollable = true,
  children,
}: SheetProps) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const [hasMounted, setHasMounted] = useState(visible);
  if (visible && !hasMounted) {
    setHasMounted(true);
  }
  const androidKeyboardHeight = useAndroidKeyboardHeight(visible);

  if (!visible && !hasMounted) {
    return null;
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}>
      <KeyboardAvoidingView
        className="flex-1 justify-end"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={
          Platform.OS === 'android' && androidKeyboardHeight > 0
            ? { paddingBottom: androidKeyboardHeight }
            : undefined
        }>
        <Pressable
          className="absolute inset-0 bg-black/60"
          onPress={onClose}
        />
        <View
          className="max-h-[88%] rounded-t-[24px] border-t border-l border-r border-border bg-surface"
          style={{ paddingBottom: Math.max(insets.bottom, 20) }}>
          <View className="items-center pt-2.5 pb-1">
            <View className="h-1 w-9 rounded-full bg-borderStrong" />
          </View>

          <View className="flex-row items-center justify-between border-b border-border px-5 py-3">
            <View className="flex-1 pr-3">
              <AppText variant="subtitle">{title}</AppText>
              {subtitle ? (
                <AppText variant="caption" colorRole="secondary" className="mt-0.5">
                  {subtitle}
                </AppText>
              ) : null}
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              className="h-8 w-8 items-center justify-center rounded-full border border-border bg-elevated active:opacity-70">
              <X size={16} color={theme.colors.textSecondary} strokeWidth={1.8} />
            </Pressable>
          </View>

          {scrollable ? (
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12 }}>
              {children}
            </ScrollView>
          ) : (
            <View className="px-5 pt-4 pb-3">{children}</View>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
