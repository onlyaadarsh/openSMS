import * as Haptics from 'expo-haptics';
import React, { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { ingestMessage } from '@/db/queries';
import type { MessageSource } from '@/parser';
import { useAppStore } from '@/store';
import { useTheme } from '@/theme';

import { AppText, Badge, Button, Sheet } from './ui';

interface ManualMessageSheetProps {
  visible: boolean;
  onClose: () => void;
}

const PRESETS: Array<{
  label: string;
  source: MessageSource;
  sender: string;
  packageName?: string;
  body: string;
}> = [
  {
    label: 'HDFC UPI Debit',
    source: 'sms',
    sender: 'AX-HDFCBK',
    body: 'Rs.680.00 debited from a/c **1234 on 27-11-26 to VPA zomato@okaxis (UPI Ref No 432799881122). Avl Bal: INR 1,09,740.50.',
  },
  {
    label: 'GPay Duplicate (same ₹680)',
    source: 'notification',
    sender: 'Google Pay',
    packageName: 'com.google.android.apps.nbu.paisa.user',
    body: 'Paid ₹680.00 to Zomato via Google Pay',
  },
  {
    label: 'OTP Alert',
    source: 'sms',
    sender: 'VM-ICICIB',
    body: '614209 is your OTP for transaction of INR 2,499.00 on ICICI Bank Card XX9012 at Amazon. Do not share OTP.',
  },
  {
    label: 'Credit Card Bill',
    source: 'sms',
    sender: 'AX-AXISBK',
    body: 'Axis Bank Credit Card XX6612 Statement generated. Total Due: Rs.9,840.00, Min Due: Rs.495.00, Due Date: 08 Dec 2026.',
  },
];

export function ManualMessageSheet({ visible, onClose }: ManualMessageSheetProps) {
  const { theme } = useTheme();
  const bumpDataVersion = useAppStore((s) => s.bumpDataVersion);

  const [source, setSource] = useState<MessageSource>('sms');
  const [sender, setSender] = useState('AX-HDFCBK');
  const [packageName, setPackageName] = useState<string | undefined>(undefined);
  const [body, setBody] = useState(PRESETS[0].body);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  const handleIngest = async () => {
    if (!body.trim()) return;
    setRunning(true);
    try {
      const outcome = await ingestMessage({
        source,
        sender: sender.trim() || 'BANK-SMS',
        body: body.trim(),
        receivedAt: Date.now(),
        packageName,
      });
      bumpDataVersion();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

      if (outcome.status === 'inserted') {
        setFeedback(
          `Inserted ${outcome.parseResult.transaction?.type} of ₹${outcome.parseResult.transaction?.amount} (${outcome.parseResult.transaction?.merchant})`
        );
      } else if (outcome.status === 'deduplicated') {
        setFeedback(
          `Deduplicated! Matched existing transaction #${outcome.transactionId} within ±120s window.`
        );
      } else if (outcome.status === 'skipped_existing') {
        setFeedback('Identical message fingerprint already stored.');
      } else {
        setFeedback(`Triaged into "${outcome.parseResult.bucket.toUpperCase()}" inbox.`);
      }
    } finally {
      setRunning(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Simulate Incoming Alert"
      subtitle="Test local SMS & UPI notification parsing, triage, and deduplication">
      <View style={styles.rowGap}>
        <AppText variant="label" colorRole="secondary">
          QUICK PRESETS
        </AppText>
        <View style={styles.presetRow}>
          {PRESETS.map((p) => (
            <Pressable
              key={p.label}
              onPress={() => {
                setSource(p.source);
                setSender(p.sender);
                setPackageName(p.packageName);
                setBody(p.body);
                setFeedback(null);
              }}
              style={[
                styles.presetChip,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: theme.colors.border,
                },
              ]}>
              <AppText variant="caption" weight="500">
                {p.label}
              </AppText>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.rowGap}>
        <AppText variant="label" colorRole="secondary">
          SOURCE
        </AppText>
        <View style={styles.sourceRow}>
          {(['sms', 'notification'] as const).map((s) => {
            const active = source === s;
            return (
              <Pressable
                key={s}
                onPress={() => setSource(s)}
                style={[
                  styles.sourcePill,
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
                  style={{ color: active ? theme.colors.primary : theme.colors.textSecondary }}>
                  {s === 'sms' ? 'SMS' : 'App Notification'}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.rowGap}>
        <AppText variant="label" colorRole="secondary">
          SENDER / APP
        </AppText>
        <TextInput
          value={sender}
          onChangeText={setSender}
          placeholder="e.g. AX-HDFCBK or Google Pay"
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
      </View>

      <View style={styles.rowGap}>
        <AppText variant="label" colorRole="secondary">
          MESSAGE PAYLOAD
        </AppText>
        <TextInput
          value={body}
          onChangeText={setBody}
          multiline
          placeholder="Paste bank SMS or notification text..."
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
      </View>

      {feedback ? (
        <View style={{ marginTop: 12 }}>
          <Badge label={feedback} tone="accent" />
        </View>
      ) : null}

      <View style={{ marginTop: 18 }}>
        <Button label="Process On-Device" onPress={handleIngest} loading={running} fullWidth />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  rowGap: {
    marginBottom: 14,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },
  presetChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  sourceRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  sourcePill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  input: {
    marginTop: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  textArea: {
    minHeight: 88,
    textAlignVertical: 'top',
  },
});
