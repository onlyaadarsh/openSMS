import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { ArrowLeft, FlaskConical, Play } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Badge, Button, Card } from '@/components';
import { ingestMessage } from '@/db';
import { type MessageSource, parseMessage } from '@/parser';
import { useAppStore } from '@/store';
import { useTheme } from '@/theme';

const LAB_SAMPLES: Array<{
  label: string;
  source: MessageSource;
  sender: string;
  packageName?: string;
  body: string;
}> = [
  {
    label: 'HDFC Card',
    source: 'sms',
    sender: 'AX-HDFCBK',
    body: 'Spent Rs.1,240.00 On HDFC Bank Card 8821 At SWIGGY on 27-11-26. Not You? Call 18002586161.',
  },
  {
    label: 'ICICI UPI',
    source: 'sms',
    sender: 'VM-ICICIB',
    body: 'ICICI Bank Acct XX4312 debited for Rs 599.00 on 26-Nov-26; NETFLIX INDIA credited. UPI:432112233445.',
  },
  {
    label: 'SBI UPI',
    source: 'sms',
    sender: 'SBIUPI',
    body: 'Dear UPI user A/C X5678 debited by 180.0 on date 26Nov26 trf to CHAI POINT Refno 432155667788.',
  },
  {
    label: 'Axis Card',
    source: 'sms',
    sender: 'VM-AXISBK',
    body: 'Spent INR 760.00 Axis Bank Card no. XX6612 25-11-26 19:42:10 BLUE TOKAI Avl Limit: INR 1,42,000.',
  },
  {
    label: 'Kotak UPI',
    source: 'sms',
    sender: 'AX-KOTAKB',
    body: 'Sent Rs.649.00 from Kotak Bank AC X3490 to blinkit@kotak via UPI. Ref 432133445566.',
  },
  {
    label: 'GPay Notif',
    source: 'notification',
    sender: 'Google Pay',
    packageName: 'com.google.android.apps.nbu.paisa.user',
    body: 'Paid ₹340.00 to Metro Rail',
  },
  {
    label: 'OTP',
    source: 'sms',
    sender: 'AX-HDFCBK',
    body: '482910 is your OTP for transaction of INR 1,499.00 on HDFC Bank Card XX8821 at Amazon. Do not share OTP.',
  },
  {
    label: 'CC Bill',
    source: 'sms',
    sender: 'AX-HDFCBK',
    body: 'HDFC Bank Credit Card XX8821 Statement generated. Total Due: Rs.14,250.00, Min Due: Rs.715.00, Due Date: 05 Dec 2026.',
  },
  {
    label: 'Promo Spam',
    source: 'sms',
    sender: 'AD-LOANS',
    body: 'Congratulations! Pre-approved Instant Loan of Rs.5,00,000 at zero processing fee. Apply now bit.ly/loan',
  },
];

export default function ParserLabScreen() {
  const { theme } = useTheme();
  const bumpDataVersion = useAppStore((s) => s.bumpDataVersion);

  const [source, setSource] = useState<MessageSource>('sms');
  const [sender, setSender] = useState(LAB_SAMPLES[0].sender);
  const [packageName, setPackageName] = useState<string | undefined>(undefined);
  const [body, setBody] = useState(LAB_SAMPLES[0].body);
  const [ingestNotice, setIngestNotice] = useState<string | null>(null);

  const result = useMemo(
    () =>
      parseMessage({
        source,
        sender,
        body,
        receivedAt: Date.now(),
        packageName,
      }),
    [source, sender, body, packageName]
  );

  const bucketTone =
    result.bucket === 'transaction'
      ? 'positive'
      : result.bucket === 'otp'
        ? 'accent'
        : result.bucket === 'bill'
          ? 'warning'
          : 'neutral';

  const handleSaveIntoDb = async () => {
    const res = await ingestMessage({
      source,
      sender: sender.trim() || 'LAB-TEST',
      body: body.trim(),
      receivedAt: Date.now(),
      packageName,
    });
    bumpDataVersion();
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setIngestNotice(`Ingest status: ${res.status}`);
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View style={[styles.header, { borderBottomColor: theme.colors.border }]}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={styles.iconBtn}>
          <ArrowLeft size={20} color={theme.colors.text} />
        </Pressable>
        <View style={styles.titleRow}>
          <FlaskConical size={18} color={theme.colors.primary} />
          <AppText variant="subtitle">Parser Lab</AppText>
        </View>
        <Badge label="Live Regex" tone="accent" />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scrollContent}>
        <AppText variant="caption" colorRole="secondary">
          Paste any Indian bank SMS or UPI notification to inspect real-time classification and
          extracted fields from <AppText variant="mono">src/parser/</AppText>.
        </AppText>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.sampleRow}>
          {LAB_SAMPLES.map((s) => (
            <Pressable
              key={s.label}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setSource(s.source);
                setSender(s.sender);
                setPackageName(s.packageName);
                setBody(s.body);
                setIngestNotice(null);
              }}
              style={[
                styles.sampleChip,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                },
              ]}>
              <AppText variant="caption" weight="600">
                {s.label}
              </AppText>
            </Pressable>
          ))}
        </ScrollView>

        <Card padding="md" style={{ gap: 12 }}>
          <View style={styles.sourceRow}>
            {(['sms', 'notification'] as const).map((s) => {
              const active = source === s;
              return (
                <Pressable
                  key={s}
                  onPress={() => setSource(s)}
                  style={[
                    styles.sourceTab,
                    {
                      backgroundColor: active
                        ? theme.colors.primaryMuted
                        : theme.colors.surfaceElevated,
                      borderColor: active ? theme.colors.primary : theme.colors.border,
                    },
                  ]}>
                  <AppText
                    variant="caption"
                    weight="600"
                    style={{
                      color: active ? theme.colors.primary : theme.colors.textSecondary,
                    }}>
                    {s.toUpperCase()}
                  </AppText>
                </Pressable>
              );
            })}
          </View>

          <TextInput
            value={sender}
            onChangeText={setSender}
            placeholder="Sender ID (e.g. AX-HDFCBK)"
            placeholderTextColor={theme.colors.textMuted}
            style={[
              styles.input,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
                color: theme.colors.text,
              },
            ]}
          />

          <TextInput
            value={body}
            onChangeText={setBody}
            multiline
            placeholder="Paste raw bank SMS or notification text..."
            placeholderTextColor={theme.colors.textMuted}
            style={[
              styles.input,
              styles.textArea,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
                color: theme.colors.text,
              },
            ]}
          />
        </Card>

        <Card padding="md" style={{ marginTop: 14, gap: 10 }}>
          <View style={styles.resultHeader}>
            <AppText variant="label" colorRole="secondary">
              EXTRACTED OUTPUT
            </AppText>
            <Badge label={result.bucket.toUpperCase()} tone={bucketTone} />
          </View>

          <AppText variant="caption" colorRole="secondary">
            {result.reason}
          </AppText>

          <View
            style={[
              styles.jsonBox,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
              },
            ]}>
            <AppText variant="mono" selectable>
              {JSON.stringify(result, null, 2)}
            </AppText>
          </View>

          {ingestNotice ? <Badge label={ingestNotice} tone="accent" /> : null}

          <Button
            label="Ingest into Local SQLite DB"
            variant="secondary"
            icon={<Play size={14} color={theme.colors.text} />}
            onPress={handleSaveIntoDb}
            fullWidth
          />
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  iconBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 36,
  },
  sampleRow: {
    gap: 8,
    paddingVertical: 14,
  },
  sampleChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  sourceRow: {
    flexDirection: 'row',
    gap: 8,
  },
  sourceTab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  textArea: {
    minHeight: 94,
    textAlignVertical: 'top',
  },
  resultHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  jsonBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
});
