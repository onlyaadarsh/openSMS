import { ArrowLeft, ScrollText } from 'lucide-react-native';
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppFooter, AppText, Badge, Card } from '@/components';
import { useTheme } from '@/theme';
import { navigateBackSafe } from '@/utils/navigation';

const AGREEMENT_SECTIONS = [
  {
    title: '1. Acceptance of Terms',
    body: 'By using openSMS, you agree to use the application in accordance with applicable telecommunications regulations and these terms. If you do not agree, you may switch your default SMS handler back to another app at any time in Android Settings.',
  },
  {
    title: '2. Messaging & Carrier Charges',
    body: 'openSMS sends and receives SMS/MMS using your device’s SIM card and mobile carrier. Standard carrier SMS, MMS, and roaming charges from your telecom provider apply directly to messages you send.',
  },
  {
    title: '3. Automated Financial Parsing Disclaimer',
    body: 'Expense summaries, account balances, subscriptions, self-transfer detection, and analytics are generated locally by parsing SMS and notification text. Always verify critical balances, due dates, and payments against your official bank or card statements.',
  },
  {
    title: '4. Emergency & Government Broadcasts',
    body: 'Wireless Emergency Alerts and government safety broadcasts are delivered by your mobile network and Android OS. openSMS does not block or suppress life-safety alerts.',
  },
  {
    title: '5. User Responsibilities & Backups',
    body: 'Because openSMS stores parsed data locally without cloud accounts, uninstalling the app or clearing storage removes local categorizations and budgets unless you first export a local backup from Settings → Data & Privacy.',
  },
] as const;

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

        {AGREEMENT_SECTIONS.map((section) => (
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
