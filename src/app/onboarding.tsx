import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { ArrowRight, Lock, ShieldCheck, Sparkles, Zap } from 'lucide-react-native';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Badge, Button, Card } from '@/components';
import { seedSampleDataset } from '@/db';
import { useAppStore } from '@/store';
import { useTheme } from '@/theme';

const STEPS = [
  {
    badge: 'STEP 1 OF 3 · ZERO CLOUD',
    title: '100% On-Device Spend Analytics',
    description:
      'Every bank SMS and UPI notification is parsed locally into SQLite on your phone. There are no servers, no telemetry, no analytics SDKs, and no ads.',
    icon: ShieldCheck,
    bullets: [
      'Financial logs never leave your device',
      'Open-source regex bank plugin engine',
      'Export CSV or local JSON backup anytime',
    ],
  },
  {
    badge: 'STEP 2 OF 3 · ZERO DUPLICATES',
    title: 'Smart Bank & UPI Deduplication',
    description:
      'When both a GPay/PhonePe alert and an HDFC/ICICI/SBI SMS fire for the same payment, openSMS merges them within ±120 seconds or by UPI Ref ID.',
    icon: Zap,
    bullets: [
      'Automatic merchant & category tagging',
      'Learns immediately from your manual edits',
      'Exclude self-transfers & refunds in one tap',
    ],
  },
  {
    badge: 'STEP 3 OF 3 · SMART INBOX',
    title: 'Quiet OTPs, Bills & Zero Spam',
    description:
      'Important verification codes get a 1-Tap Copy banner and auto-archive after 15 minutes. Credit card bills surface ahead of due dates while promos stay muted.',
    icon: Lock,
    bullets: [
      '1-Tap OTP copy with 15-minute auto-archive',
      'Dedicated Bills & Due Dates tracker',
      'Pre-approved loan & promo spam silenced',
    ],
  },
];

export default function OnboardingScreen() {
  const { theme } = useTheme();
  const setOnboardingComplete = useAppStore((s) => s.setOnboardingComplete);
  const setDemoSeeded = useAppStore((s) => s.setDemoSeeded);
  const bumpDataVersion = useAppStore((s) => s.bumpDataVersion);

  const [stepIndex, setStepIndex] = useState(0);
  const [seeding, setSeeding] = useState(false);

  const current = STEPS[stepIndex];
  const IconComp = current.icon;

  const handleNext = () => {
    Haptics.selectionAsync().catch(() => {});
    if (stepIndex < STEPS.length - 1) {
      setStepIndex((i) => i + 1);
    } else {
      router.push('/disclosure');
    }
  };

  const handleExploreDemo = async () => {
    setSeeding(true);
    try {
      await seedSampleDataset();
      setDemoSeeded(true);
      setOnboardingComplete(true);
      bumpDataVersion();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      router.replace('/(tabs)');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View style={styles.topBar}>
        <AppText variant="subtitle" weight="700">
          openSMS
        </AppText>
        <View style={styles.dots}>
          {STEPS.map((_, idx) => (
            <Pressable
              key={idx}
              onPress={() => setStepIndex(idx)}
              style={[
                styles.dot,
                {
                  width: idx === stepIndex ? 22 : 6,
                  backgroundColor:
                    idx === stepIndex ? theme.colors.primary : theme.colors.borderStrong,
                },
              ]}
            />
          ))}
        </View>
      </View>

      <View style={styles.body}>
        <View
          style={[
            styles.iconCircle,
            {
              backgroundColor: theme.colors.primaryMuted,
              borderColor: theme.colors.border,
            },
          ]}>
          <IconComp size={30} color={theme.colors.primary} strokeWidth={1.75} />
        </View>

        <Badge label={current.badge} tone="accent" style={{ marginTop: 22 }} />

        <AppText variant="hero" style={{ marginTop: 14, fontSize: 28, lineHeight: 34 }}>
          {current.title}
        </AppText>

        <AppText variant="body" colorRole="secondary" style={{ marginTop: 12, lineHeight: 22 }}>
          {current.description}
        </AppText>

        <Card padding="md" style={{ marginTop: 24, gap: 12 }}>
          {current.bullets.map((bullet) => (
            <View key={bullet} style={styles.bulletRow}>
              <View style={[styles.bulletDot, { backgroundColor: theme.colors.primary }]} />
              <AppText variant="body" style={{ flex: 1 }}>
                {bullet}
              </AppText>
            </View>
          ))}
        </Card>
      </View>

      <View style={styles.footer}>
        <Button
          label={stepIndex < STEPS.length - 1 ? 'Continue' : 'Review Privacy & Permissions'}
          onPress={handleNext}
          icon={<ArrowRight size={16} color={theme.colors.onPrimary} />}
          fullWidth
          size="lg"
        />
        <Button
          label="Explore with Sample Data First"
          variant="secondary"
          onPress={handleExploreDemo}
          loading={seeding}
          icon={<Sparkles size={15} color={theme.colors.text} />}
          fullWidth
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 20,
    justifyContent: 'space-between',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
  },
  dots: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    height: 6,
    borderRadius: 3,
  },
  body: {
    flex: 1,
    justifyContent: 'center',
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  bulletDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  footer: {
    gap: 10,
    paddingBottom: 18,
  },
});
