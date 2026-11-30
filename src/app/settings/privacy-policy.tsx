import { ArrowLeft, ShieldCheck } from 'lucide-react-native';
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppFooter, AppText, Badge, Card } from '@/components';
import { useTheme } from '@/theme';
import { navigateBackSafe } from '@/utils/navigation';

const POLICY_SECTIONS = [
  {
    title: '1. On-Device Data Processing',
    body: 'openSMS processes all SMS messages, MMS attachments, contact lookups, and financial transaction parsing strictly on your device. Your messages and parsed ledger records are never uploaded to external servers.',
  },
  {
    title: '2. Permissions & Purpose',
    body: '• SMS & Default Messaging: Used solely to read, send, organize, and delete your messages locally and sync with Android’s system telephony store.\n• Contacts: Used only to resolve sender phone numbers into readable contact names on screen.\n• Notifications: Optional notification access helps capture payment alerts from banking or UPI apps locally into your ledger.',
  },
  {
    title: '3. Zero Tracking & Zero Ads',
    body: 'openSMS includes no advertising SDKs, no third-party analytics trackers, and no background telemetry. Cloud auto-backup (`allowBackup=false`) is disabled at the Android manifest level to prevent unintended cloud copies.',
  },
  {
    title: '4. Local Storage & User Control',
    body: 'All parsed transactions, budgets, categories, and cached messages live in an encrypted-at-rest OS sandbox SQLite database. You can export your data as CSV or JSON or permanently clear the local database anytime from Settings → Data & Privacy.',
  },
] as const;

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

        {POLICY_SECTIONS.map((section) => (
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
