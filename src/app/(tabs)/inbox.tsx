import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import {
  Archive,
  Calendar,
  Check,
  Copy,
  KeyRound,
  Plus,
  ReceiptText,
  ShieldOff,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Badge, Button, Card, ManualMessageSheet } from '@/components';
import {
  getInboxMessages,
  type InboxData,
  type RawMessageRow,
  setRawMessageArchived,
} from '@/db';
import { extractBill, extractOtp } from '@/parser';
import { useAppStore } from '@/store';
import { useTheme } from '@/theme';
import { formatCurrency } from '@/utils/currency';
import { formatRelativeDate } from '@/utils/date';

type InboxBucket = 'otp' | 'bill' | 'transaction' | 'promo';

const BUCKETS: Array<{ id: InboxBucket; label: string }> = [
  { id: 'otp', label: 'OTPs' },
  { id: 'bill', label: 'Bills' },
  { id: 'transaction', label: 'Txns' },
  { id: 'promo', label: 'Muted' },
];

export default function SmartTriageInboxScreen() {
  const { theme } = useTheme();
  const dataVersion = useAppStore((s) => s.dataVersion);
  const bumpDataVersion = useAppStore((s) => s.bumpDataVersion);

  const [activeBucket, setActiveBucket] = useState<InboxBucket>('otp');
  const [data, setData] = useState<InboxData>({
    messages: [],
    counts: { transaction: 0, otp: 0, bill: 0, promo: 0 },
  });
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [showArchivedOtps, setShowArchivedOtps] = useState(false);
  const [showSimulate, setShowSimulate] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const load = useCallback(async () => {
    const now = Date.now();
    setNowMs(now);
    const res = await getInboxMessages(activeBucket, now);
    setData(res);
  }, [activeBucket]);

  useEffect(() => {
    load().catch(() => {});
  }, [load, dataVersion]);

  // Refresh OTP expiry countdowns every 30s
  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => clearInterval(timer);
  }, []);

  const handleCopyOtp = async (msg: RawMessageRow, code: string) => {
    await Clipboard.setStringAsync(code);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setCopiedId(msg.id);
    setTimeout(() => {
      setCopiedId((curr) => (curr === msg.id ? null : curr));
    }, 2500);
  };

  const handleArchiveToggle = async (id: number, archived: boolean) => {
    await setRawMessageArchived(id, archived);
    bumpDataVersion();
    Haptics.selectionAsync().catch(() => {});
  };

  const { activeOtps, archivedOtps } = useMemo(() => {
    if (activeBucket !== 'otp') {
      return { activeOtps: [] as RawMessageRow[], archivedOtps: [] as RawMessageRow[] };
    }
    const active: RawMessageRow[] = [];
    const archived: RawMessageRow[] = [];
    for (const m of data.messages) {
      const expired = m.isArchived || nowMs - m.receivedAt >= 15 * 60_000;
      if (expired) archived.push(m);
      else active.push(m);
    }
    return { activeOtps: active, archivedOtps: archived };
  }, [activeBucket, data.messages, nowMs]);

  const renderOtpCard = (msg: RawMessageRow, isArchivedCard: boolean) => {
    const parsedOtp = extractOtp({
      source: msg.source,
      sender: msg.sender,
      body: msg.body,
      receivedAt: msg.receivedAt,
    });
    const code = msg.otpCode || parsedOtp?.code || '------';
    const remainingMin = Math.max(
      0,
      Math.ceil((msg.receivedAt + 15 * 60_000 - nowMs) / 60_000)
    );
    const isCopied = copiedId === msg.id;

    return (
      <Card
        key={msg.id}
        padding="md"
        style={[styles.cardGap, isArchivedCard && { opacity: 0.72 }]}>
        <View style={styles.rowBetween}>
          <View style={styles.senderRow}>
            <KeyRound size={15} color={theme.colors.primary} />
            <AppText variant="body" weight="600">
              {msg.sender}
            </AppText>
            {parsedOtp?.purpose ? (
              <Badge label={parsedOtp.purpose} tone="neutral" />
            ) : null}
          </View>
          <Badge
            label={isArchivedCard ? 'Auto-archived' : `${remainingMin}m left`}
            tone={isArchivedCard ? 'neutral' : 'accent'}
          />
        </View>

        <View
          style={[
            styles.otpHeroBox,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.border,
            },
          ]}>
          <AppText variant="hero" tabular style={styles.otpCodeText}>
            {code}
          </AppText>
          <Button
            label={isCopied ? 'Copied' : '1-Tap Copy'}
            size="sm"
            variant={isCopied ? 'secondary' : 'primary'}
            icon={
              isCopied ? (
                <Check size={14} color={theme.colors.positive} />
              ) : (
                <Copy size={14} color={theme.colors.onPrimary} />
              )
            }
            onPress={() => handleCopyOtp(msg, code)}
          />
        </View>

        <AppText variant="caption" colorRole="secondary">
          {msg.body}
        </AppText>
        <AppText variant="caption" colorRole="muted">
          {formatRelativeDate(msg.receivedAt, nowMs)}
        </AppText>
      </Card>
    );
  };

  const renderGenericCard = (msg: RawMessageRow) => {
    const billInfo =
      msg.bucket === 'bill'
        ? extractBill({
            source: msg.source,
            sender: msg.sender,
            body: msg.body,
            receivedAt: msg.receivedAt,
          })
        : null;

    return (
      <Card key={msg.id} padding="md" style={styles.cardGap}>
        <View style={styles.rowBetween}>
          <View style={styles.senderRow}>
            {msg.bucket === 'bill' ? (
              <Calendar size={15} color={theme.colors.warning} />
            ) : msg.bucket === 'promo' ? (
              <ShieldOff size={15} color={theme.colors.textMuted} />
            ) : (
              <ReceiptText size={15} color={theme.colors.positive} />
            )}
            <AppText variant="body" weight="600">
              {msg.sender}
            </AppText>
          </View>
          <View style={styles.badgeCluster}>
            <Badge label={msg.source.toUpperCase()} tone="neutral" />
            {msg.bucket === 'bill' && (msg.billDueDate || billInfo?.dueDate) ? (
              <Badge
                label={`Due ${msg.billDueDate || billInfo?.dueDate}`}
                tone="warning"
              />
            ) : null}
          </View>
        </View>

        {msg.bucket === 'bill' && (msg.billAmount || billInfo?.amount) ? (
          <View style={styles.billAmountRow}>
            <AppText variant="title" tabular>
              {formatCurrency(msg.billAmount ?? billInfo?.amount ?? 0)}
            </AppText>
            {billInfo?.minDue ? (
              <AppText variant="caption" colorRole="secondary" tabular>
                Min due {formatCurrency(billInfo.minDue)}
              </AppText>
            ) : null}
          </View>
        ) : null}

        <AppText variant="body" colorRole="secondary" style={{ lineHeight: 20 }}>
          {msg.body}
        </AppText>

        <View style={styles.rowBetween}>
          <AppText variant="caption" colorRole="muted">
            {formatRelativeDate(msg.receivedAt, nowMs)}
          </AppText>
          {msg.bucket === 'bill' ? (
            <Pressable
              onPress={() => handleArchiveToggle(msg.id, !msg.isArchived)}
              style={styles.archiveBtn}>
              <Archive size={13} color={theme.colors.textSecondary} />
              <AppText variant="caption" colorRole="secondary">
                {msg.isArchived ? 'Marked Paid' : 'Mark Paid'}
              </AppText>
            </Pressable>
          ) : null}
        </View>
      </Card>
    );
  };

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View style={styles.header}>
        <View>
          <AppText variant="title" weight="700">
            Smart Triage Inbox
          </AppText>
          <AppText variant="caption" colorRole="muted">
            OTPs auto-archive after 15m · Promos muted locally
          </AppText>
        </View>

        <Pressable
          onPress={() => {
            Haptics.selectionAsync().catch(() => {});
            setShowSimulate(true);
          }}
          style={[
            styles.addBtn,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
            },
          ]}>
          <Plus size={16} color={theme.colors.primary} />
        </Pressable>
      </View>

      <View style={styles.bucketRow}>
        {BUCKETS.map((b) => {
          const active = activeBucket === b.id;
          const count = data.counts[b.id];
          return (
            <Pressable
              key={b.id}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setActiveBucket(b.id);
              }}
              style={[
                styles.bucketPill,
                {
                  backgroundColor: active
                    ? theme.colors.primaryMuted
                    : theme.colors.surface,
                  borderColor: active ? theme.colors.primary : theme.colors.border,
                },
              ]}>
              <AppText
                variant="caption"
                weight="600"
                style={{
                  color: active ? theme.colors.primary : theme.colors.textSecondary,
                }}>
                {b.label}
              </AppText>
              <AppText
                variant="caption"
                weight="700"
                tabular
                style={{
                  color: active ? theme.colors.primary : theme.colors.textMuted,
                  fontSize: 11,
                }}>
                {count}
              </AppText>
            </Pressable>
          );
        })}
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={theme.colors.primary}
          />
        }
        contentContainerStyle={styles.scrollContent}>
        {activeBucket === 'otp' ? (
          <>
            {activeOtps.length > 0 ? (
              activeOtps.map((m) => renderOtpCard(m, false))
            ) : (
              <Card padding="lg" style={{ alignItems: 'center', gap: 6 }}>
                <AppText variant="subtitle">No active OTPs</AppText>
                <AppText variant="caption" colorRole="secondary" style={{ textAlign: 'center' }}>
                  Verification codes appear here with 1-Tap Copy and auto-archive after 15 minutes.
                </AppText>
              </Card>
            )}

            {archivedOtps.length > 0 ? (
              <View style={{ marginTop: 8 }}>
                <Pressable
                  onPress={() => setShowArchivedOtps((v) => !v)}
                  style={styles.archiveToggle}>
                  <AppText variant="label" colorRole="secondary">
                    AUTO-ARCHIVED (&gt;15M) · {archivedOtps.length}
                  </AppText>
                  <AppText variant="caption" colorRole="accent">
                    {showArchivedOtps ? 'Hide' : 'Show'}
                  </AppText>
                </Pressable>
                {showArchivedOtps ? archivedOtps.map((m) => renderOtpCard(m, true)) : null}
              </View>
            ) : null}
          </>
        ) : data.messages.length > 0 ? (
          data.messages.map(renderGenericCard)
        ) : (
          <Card padding="lg" style={{ alignItems: 'center', gap: 6 }}>
            <AppText variant="subtitle">Inbox bucket is clear</AppText>
            <AppText variant="caption" colorRole="secondary" style={{ textAlign: 'center' }}>
              Incoming messages matching this category are triaged here automatically.
            </AppText>
          </Card>
        )}
      </ScrollView>

      <ManualMessageSheet
        visible={showSimulate}
        onClose={() => setShowSimulate(false)}
      />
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
    paddingTop: 10,
    paddingBottom: 10,
  },
  addBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bucketRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 8,
  },
  bucketPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 28,
    gap: 12,
  },
  cardGap: {
    gap: 10,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  senderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
    flexWrap: 'wrap',
  },
  badgeCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  otpHeroBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  otpCodeText: {
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: 3,
  },
  billAmountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  archiveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  archiveToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
});
