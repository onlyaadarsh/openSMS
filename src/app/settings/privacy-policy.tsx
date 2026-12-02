import { ArrowLeft, ShieldCheck } from 'lucide-react-native';
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppFooter, AppText, Badge, Card } from '@/components';
import { PRIVACY_POLICY_SECTIONS } from '@/shared/constants';
import { useTheme } from '@/theme';
import { navigateBackSafe } from '@/utils/navigation';

export default function PrivacyPolicyScreen() {
  const { theme } = useTheme();

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-bg">
      <View className="flex-row items-center gap-3 border-b border-border px-4 py-3">
        <Pressable
          onPress={navigateBackSafe}
          hitSlop={10}
          className="h-9 w-9 items-center justify-center rounded-full border border-border bg-surface active:opacity-75">
          <ArrowLeft size={18} color={theme.colors.text} />
        </Pressable>
        <View className="flex-1">
          <AppText variant="subtitle" weight="700">
            Privacy Policy
          </AppText>
          <AppText variant="caption" colorRole="secondary">
            How openSMS protects your information
          </AppText>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }}>
        <Card elevated padding="md" className="gap-2.5">
          <View className="flex-row items-center justify-between gap-2">
            <View className="flex-row items-center gap-2">
              <ShieldCheck size={18} color={theme.colors.positive} />
              <AppText variant="body" weight="700">
                100% Local & Private
              </AppText>
            </View>
            <Badge label="On-Device" tone="positive" />
          </View>
          <AppText variant="caption" colorRole="secondary" className="leading-5">
            openSMS is built as an offline-first messaging and personal ledger client. You retain full ownership and control over every message and transaction stored on your phone.
          </AppText>
        </Card>

        {PRIVACY_POLICY_SECTIONS.map((section) => (
          <Card key={section.title} padding="md" className="gap-1.5">
            <AppText variant="body" weight="700">
              {section.title}
            </AppText>
            <AppText variant="caption" colorRole="secondary" className="leading-5">
              {section.body}
            </AppText>
          </Card>
        ))}

        <AppFooter />
      </ScrollView>
    </SafeAreaView>
  );
}
