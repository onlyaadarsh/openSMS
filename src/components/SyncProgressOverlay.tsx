import { CheckCircle2, FolderSync } from 'lucide-react-native';
import React, { useEffect } from 'react';
import { ActivityIndicator, Modal, View } from 'react-native';

import { useTheme } from '@/theme';

import { AppText } from './ui';

interface SyncProgressOverlayProps {
  visible: boolean;
  progress: number; // 0..100
  title?: string;
  subtitle?: string;
  done?: boolean;
  onContinue?: () => void;
}

export function SyncProgressOverlay({
  visible,
  progress,
  title = 'Syncing your messages...',
  subtitle = 'Importing transactions, OTPs, and conversations on-device.',
  done = false,
  onContinue,
}: SyncProgressOverlayProps) {
  const { theme } = useTheme();
  const clamped = Math.max(0, Math.min(100, Math.round(progress)));

  // Auto-close smoothly once syncing finishes without requiring a Continue tap
  useEffect(() => {
    if (!visible || !done || !onContinue) return;
    const timer = setTimeout(() => {
      onContinue();
    }, 650);
    return () => clearTimeout(timer);
  }, [visible, done, onContinue]);

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent>
      <View
        className="flex-1 items-center justify-center px-6"
        style={{ backgroundColor: 'rgba(0, 0, 0, 0.72)' }}>
        <View
          className="w-full max-w-[330px] items-center rounded-3xl border px-6 py-7"
          style={{
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.borderStrong,
            shadowColor: '#000000',
            shadowOpacity: 0.35,
            shadowRadius: 24,
            elevation: 16,
          }}>
          <View
            className="h-20 w-20 items-center justify-center rounded-2xl border"
            style={{
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.border,
            }}>
            {done ? (
              <CheckCircle2 size={38} color={theme.colors.positive} strokeWidth={1.9} />
            ) : (
              <FolderSync size={38} color={theme.colors.primary} strokeWidth={1.8} />
            )}
          </View>

          <AppText variant="subtitle" weight="700" className="mt-5 text-center">
            {done ? 'Sync Complete' : title}
          </AppText>

          <View className="mt-5 w-full items-center">
            <View className="w-full flex-row items-center justify-between">
              <View className="flex-row items-center gap-2">
                {!done ? <ActivityIndicator size="small" color={theme.colors.primary} /> : null}
                <AppText variant="caption" colorRole="secondary" weight="600">
                  {done ? 'Updated on device' : 'Processing messages...'}
                </AppText>
              </View>
              <AppText variant="body" weight="700" colorRole="accent" tabular>
                {clamped}%
              </AppText>
            </View>
            <View
              className="mt-2 h-2 w-full overflow-hidden rounded-full"
              style={{ backgroundColor: theme.colors.surfaceElevated }}>
              <View
                className="h-2 rounded-full"
                style={{
                  width: `${clamped}%`,
                  backgroundColor: done ? theme.colors.positive : theme.colors.primary,
                }}
              />
            </View>
          </View>

          <AppText
            variant="caption"
            colorRole="secondary"
            className="mt-4 text-center leading-[18px]">
            {done ? 'All synced transactions & chats are ready.' : subtitle}
          </AppText>
        </View>
      </View>
    </Modal>
  );
}
