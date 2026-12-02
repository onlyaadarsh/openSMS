import { ArrowLeft, ScrollText } from 'lucide-react-native';
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppFooter, AppText, Badge, Card } from '@/components';
import { USER_AGREEMENT_SECTIONS } from '@/shared/constants';
import { useTheme } from '@/theme';
import { navigateBackSafe } from '@/utils/navigation';

export default function UserAgreementScreen() {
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
            User Agreement
          </AppText>
          <AppText variant="caption" colorRole="secondary">
            Terms of use & local messaging notice
          </AppText>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }}>
        <Card elevated padding="md" className="gap-2.5">
          <View className="flex-row items-center justify-between gap-2">
            <View className="flex-row items-center gap-2">
              <ScrollText size={18} color={theme.colors.primary} />
              <AppText variant="body" weight="700">
                openSMS Terms of Use
              </AppText>
            </View>
            <Badge label="v1.0" tone="accent" />
          </View>
          <AppText variant="caption" colorRole="secondary" className="leading-5">
            Please review the terms below governing on-device SMS handling, financial analytics parsing, and local data responsibility.
          </AppText>
        </Card>

        {USER_AGREEMENT_SECTIONS.map((section) => (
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
