import Constants from 'expo-constants';
import React from 'react';
import { View } from 'react-native';

import { AppText } from './Text';

export interface AppFooterProps {
  className?: string;
}

/**
 * Shared single-line footer displaying app name, version, and builder attribution.
 */
export function AppFooter({ className = '' }: AppFooterProps) {
  const appName = Constants.expoConfig?.name || 'openSMS';
  const appVersion = Constants.expoConfig?.version || '1.0.0';

  return (
    <View className={`items-center pt-5 pb-2 ${className}`}>
      <View className="mb-3 h-[1px] w-12 rounded-full bg-border" />
      <AppText variant="caption" colorRole="muted" tabular numberOfLines={1}>
        <AppText variant="caption" weight="600" colorRole="secondary">
          {appName}
        </AppText>
        {` v${appVersion}  ·  Built by `}
        <AppText variant="caption" weight="600" colorRole="accent">
          BillionLogic
        </AppText>
      </AppText>
    </View>
  );
}
